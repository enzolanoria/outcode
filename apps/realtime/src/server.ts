import http from "node:http";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { Server, type Socket } from "socket.io";
import {
  clockSyncRequestSchema,
  type ClientToServerEvents,
  type PgRoomNotification,
  type PgSessionNotification,
  type ServerToClientEvents,
} from "@outcode/realtime-contracts";
import { createTicketReplayGuard, verifyRealtimeTicket } from "@outcode/realtime-contracts/tickets";
import { getActiveRoomMemberIds, verifyActiveSessionAndMembership } from "./authz.ts";
import type { RealtimeServerConfig } from "./config.ts";
import { createPgNotificationBridge } from "./pg-bridge.ts";
import { createPresenceTracker } from "./presence.ts";
import { createFixedWindowLimiter } from "./rate-limit.ts";

type SocketData = {
  userId: string;
  sessionId: string;
  roomCode: string;
  clientIp: string;
  clockLimiter: ReturnType<typeof createFixedWindowLimiter>;
  releasePending?: () => void;
};

type TypedSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

function socketRoomKey(roomCode: string): string {
  return `room:${roomCode}`;
}

function resolveClientIp(req: http.IncomingMessage): string {
  return req.socket.remoteAddress || "unknown";
}

export function createRealtimeServer(config: RealtimeServerConfig) {
  const allowedOriginSet = new Set(config.allowedOrigins);
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: 10,
  });
  const replayGuard = createTicketReplayGuard(config.replayGuardMaxEntries);
  const handshakeLimiter = createFixedWindowLimiter({
    windowMs: config.handshakeRateWindowMs,
    max: config.handshakeRateMaxPerIp,
  });

  const socketsByUser = new Map<string, Set<string>>();
  const socketsByIp = new Map<string, Set<string>>();
  const pendingSocketsByUser = new Map<string, number>();
  const pendingSocketsByIp = new Map<string, number>();
  const connectedRooms = new Set<string>();

  function incrementPending(map: Map<string, number>, key: string) {
    map.set(key, (map.get(key) ?? 0) + 1);
  }

  function decrementPending(map: Map<string, number>, key: string) {
    const next = (map.get(key) ?? 0) - 1;
    if (next <= 0) map.delete(key);
    else map.set(key, next);
  }

  function activeAndPendingCount(
    activeMap: Map<string, Set<string>>,
    pendingMap: Map<string, number>,
    key: string,
  ): number {
    return (activeMap.get(key)?.size ?? 0) + (pendingMap.get(key) ?? 0);
  }

  let revalidateTimer: ReturnType<typeof setInterval> | null = null;
  let revalidating = false;
  let started = false;

  const httpServer = http.createServer((req, res) => {
    const urlPath = (req.url ?? "/").split("?")[0];
    if (req.method === "GET" && urlPath === "/health") {
      const payload = JSON.stringify({
        ok: true,
        bridgeHealthy: pgBridge.isHealthy(),
        connectedSockets: io.engine.clientsCount,
        activeRooms: connectedRooms.size,
        serverTimeMs: Date.now(),
      });
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(payload);
      return;
    }

    res.writeHead(404, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(JSON.stringify({ status: "not_found" }));
  });

  const io = new Server<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    SocketData
  >(httpServer, {
    serveClient: false,
    allowEIO3: false,
    maxHttpBufferSize: 16 * 1024,
    cors: {
      origin(origin, callback) {
        if (origin && allowedOriginSet.has(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error("Origin not allowed"), false);
      },
      methods: ["GET", "POST"],
    },
    allowRequest(req, callback) {
      const origin = req.headers.origin;
      if (!origin || !allowedOriginSet.has(origin)) {
        callback("Origin not allowed", false);
        return;
      }

      const ip = resolveClientIp(req);
      if (activeAndPendingCount(socketsByIp, pendingSocketsByIp, ip) >= config.maxSocketsPerIp) {
        callback("Too many active connections", false);
        return;
      }

      const limit = handshakeLimiter.consume(ip);
      if (!limit.allowed) {
        callback("Rate limit exceeded", false);
        return;
      }

      callback(null, true);
    },
  });

  const presence = createPresenceTracker({
    graceMs: config.reconnectGraceMs,
    onPresenceChange(roomCode, snapshot) {
      io.to(socketRoomKey(roomCode)).emit("room:presence", {
        roomCode,
        presenceSeq: snapshot.presenceSeq,
        members: snapshot.members,
      });
    },
  });

  function trackSocket(socket: TypedSocket) {
    const { userId, clientIp, roomCode } = socket.data;
    let userSet = socketsByUser.get(userId);
    if (!userSet) {
      userSet = new Set();
      socketsByUser.set(userId, userSet);
    }
    userSet.add(socket.id);

    let ipSet = socketsByIp.get(clientIp);
    if (!ipSet) {
      ipSet = new Set();
      socketsByIp.set(clientIp, ipSet);
    }
    ipSet.add(socket.id);

    connectedRooms.add(roomCode);
  }

  function untrackSocket(socket: TypedSocket) {
    const { userId, clientIp, roomCode } = socket.data;
    const userSet = socketsByUser.get(userId);
    if (userSet) {
      userSet.delete(socket.id);
      if (userSet.size === 0) socketsByUser.delete(userId);
    }

    const ipSet = socketsByIp.get(clientIp);
    if (ipSet) {
      ipSet.delete(socket.id);
      if (ipSet.size === 0) socketsByIp.delete(clientIp);
    }

    const roomAdapter = io.sockets.adapter.rooms.get(socketRoomKey(roomCode));
    if (!roomAdapter || roomAdapter.size === 0) {
      connectedRooms.delete(roomCode);
    }
  }

  function getRoomSockets(roomCode: string): TypedSocket[] {
    const ids = io.sockets.adapter.rooms.get(socketRoomKey(roomCode));
    if (!ids) return [];
    const list: TypedSocket[] = [];
    for (const id of ids) {
      const sock = io.sockets.sockets.get(id);
      if (sock) list.push(sock);
    }
    return list;
  }

  function handleRoomNotification(notif: PgRoomNotification) {
    const roomChannel = socketRoomKey(notif.roomCode);

    if (notif.type === "room_closed" || notif.type === "room_expired") {
      io.to(roomChannel).emit("room:closed", {
        roomCode: notif.roomCode,
        version: notif.version,
        reason: notif.type === "room_expired" ? "expired" : "closed",
      });
      const roomSockets = getRoomSockets(notif.roomCode);
      // Clear presence before disconnecting so synchronous disconnect handlers do not emit
      // spurious "reconnecting" states or allocate grace timers for a closed room.
      presence.clearRoom(notif.roomCode);
      connectedRooms.delete(notif.roomCode);
      for (const sock of roomSockets) {
        sock.disconnect(true);
      }
      return;
    }

    if (notif.type === "member_kicked" && notif.targetUserId) {
      const targetSockets = getRoomSockets(notif.roomCode).filter(
        (sock) => sock.data.userId === notif.targetUserId,
      );
      for (const sock of targetSockets) {
        sock.emit("room:kicked", {
          roomCode: notif.roomCode,
          version: notif.version,
        });
      }
      // Remove member from presence before disconnecting to prevent a brief "reconnecting" flash.
      presence.removeMember(notif.roomCode, notif.targetUserId);
      for (const sock of targetSockets) {
        sock.disconnect(true);
      }
      io.to(roomChannel).emit("room:changed", {
        roomCode: notif.roomCode,
        version: notif.version,
        type: notif.type,
      });
      return;
    }

    if (notif.type === "member_left" && notif.actorUserId) {
      const leavingSockets = getRoomSockets(notif.roomCode).filter(
        (sock) => sock.data.userId === notif.actorUserId,
      );
      presence.removeMember(notif.roomCode, notif.actorUserId);
      for (const sock of leavingSockets) {
        sock.disconnect(true);
      }
      io.to(roomChannel).emit("room:changed", {
        roomCode: notif.roomCode,
        version: notif.version,
        type: notif.type,
      });
      return;
    }

    if (notif.type === "member_joined" && notif.actorUserId) {
      presence.addMember(notif.roomCode, notif.actorUserId);
    }

    io.to(roomChannel).emit("room:changed", {
      roomCode: notif.roomCode,
      version: notif.version,
      type: notif.type,
    });
  }

  function handleSessionNotification(notif: PgSessionNotification) {
    if (notif.type !== "session_revoked") return;
    for (const sock of io.sockets.sockets.values()) {
      if (sock.data.sessionId === notif.sessionId) {
        sock.disconnect(true);
      }
    }
  }

  const pgBridge = createPgNotificationBridge({
    databaseUrl: config.databaseUrl,
    onRoomNotification: handleRoomNotification,
    onSessionNotification: handleSessionNotification,
    onHealthChange(healthy) {
      io.emit("room:bridge_status", { healthy });
      if (healthy) {
        for (const roomCode of connectedRooms) {
          const snapshot = presence.getSnapshot(roomCode);
          io.to(socketRoomKey(roomCode)).emit("room:presence", {
            roomCode,
            presenceSeq: snapshot.presenceSeq,
            members: snapshot.members,
          });
          io.to(socketRoomKey(roomCode)).emit("room:resync", { roomCode });
        }
      }
    },
  });

  // Handshake middleware: verify single-use HMAC ticket, active session, room membership, and caps.
  io.use(async (socket, next) => {
    let releasePending: (() => void) | null = null;
    try {
      const token =
        typeof socket.handshake.auth?.token === "string" ? socket.handshake.auth.token : null;
      const verified = verifyRealtimeTicket(token, config.realtimeTokenSecret);
      if (!verified.ok) {
        next(new Error("unauthorized"));
        return;
      }

      const { jti, exp, sub: userId, sid: sessionId, roomCode } = verified.payload;
      if (!replayGuard.consume(jti, exp)) {
        next(new Error("ticket_replayed"));
        return;
      }

      const clientIp = resolveClientIp(socket.request);
      // Reserve per-IP and per-user capacity atomically before awaiting DB authorization
      // so concurrent handshakes cannot bypass connection limits.
      if (
        activeAndPendingCount(socketsByIp, pendingSocketsByIp, clientIp) >= config.maxSocketsPerIp
      ) {
        next(new Error("too_many_connections"));
        return;
      }
      if (
        activeAndPendingCount(socketsByUser, pendingSocketsByUser, userId) >=
        config.maxSocketsPerUser
      ) {
        next(new Error("too_many_connections"));
        return;
      }

      incrementPending(pendingSocketsByIp, clientIp);
      incrementPending(pendingSocketsByUser, userId);

      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        decrementPending(pendingSocketsByIp, clientIp);
        decrementPending(pendingSocketsByUser, userId);
      };
      releasePending = release;
      socket.conn.once("close", release);

      const authz = await verifyActiveSessionAndMembership(pool, {
        userId,
        sessionId,
        roomCode,
      });
      if (!authz.ok) {
        release();
        next(new Error(authz.reason));
        return;
      }

      if (socket.conn.readyState === "closed") {
        release();
        next(new Error("disconnected"));
        return;
      }

      presence.syncActiveMembers(roomCode, authz.activeMemberIds);

      socket.data = {
        userId,
        sessionId,
        roomCode,
        clientIp,
        clockLimiter: createFixedWindowLimiter({ windowMs: 10_000, max: 10, maxKeys: 4 }),
        releasePending: release,
      };

      next();
    } catch {
      releasePending?.();
      next(new Error("auth_error"));
    }
  });

  io.on("connection", (socket) => {
    const { userId, roomCode } = socket.data;
    trackSocket(socket);
    socket.data.releasePending?.();
    socket.data.releasePending = undefined;
    void socket.join(socketRoomKey(roomCode));
    presence.connect(roomCode, userId, socket.id);

    socket.on("room:subscribe", async (ack) => {
      if (typeof ack !== "function") return;
      try {
        const activeIds = await getActiveRoomMemberIds(pool, roomCode);
        if (!activeIds.includes(userId)) {
          // Remove from presence before disconnecting so rejected races never leave ghost status.
          presence.removeMember(roomCode, userId);
          ack({ ok: false, reason: "not_member" });
          socket.disconnect(true);
          return;
        }
        const snapshot = presence.syncActiveMembers(roomCode, activeIds);
        ack({
          ok: true,
          data: {
            roomCode,
            presenceSeq: snapshot.presenceSeq,
            members: snapshot.members,
            bridgeHealthy: pgBridge.isHealthy(),
            serverTimeMs: Date.now(),
          },
        });
      } catch {
        ack({ ok: false, reason: "subscribe_failed" });
      }
    });

    socket.on("clock:sync", (request, ack) => {
      const serverReceivedAtMs = Date.now();
      if (typeof ack !== "function") return;
      if (!socket.data.clockLimiter.consume("sync", serverReceivedAtMs).allowed) {
        ack({ ok: false, reason: "rate_limited" });
        return;
      }
      const parsed = clockSyncRequestSchema.safeParse(request);
      if (!parsed.success) {
        ack({ ok: false, reason: "invalid_request" });
        return;
      }
      const serverSentAtMs = Date.now();
      ack({
        ok: true,
        data: {
          clientSentAtMs: parsed.data.clientSentAtMs,
          serverReceivedAtMs,
          serverSentAtMs,
        },
      });
    });

    socket.on("disconnect", () => {
      presence.disconnect(roomCode, userId, socket.id);
      untrackSocket(socket);
    });
  });

  async function revalidateConnectedSockets() {
    if (revalidating || io.sockets.sockets.size === 0) return;
    revalidating = true;
    try {
      // Deduplicate checks by (sessionId, userId, roomCode) so multi-tab users incur one DB lookup.
      const groups = new Map<
        string,
        { sessionId: string; userId: string; roomCode: string; sockets: TypedSocket[] }
      >();

      for (const sock of io.sockets.sockets.values()) {
        const key = `${sock.data.sessionId}:${sock.data.userId}:${sock.data.roomCode}`;
        let group = groups.get(key);
        if (!group) {
          group = {
            sessionId: sock.data.sessionId,
            userId: sock.data.userId,
            roomCode: sock.data.roomCode,
            sockets: [],
          };
          groups.set(key, group);
        }
        group.sockets.push(sock);
      }

      for (const group of groups.values()) {
        try {
          const authz = await verifyActiveSessionAndMembership(pool, {
            userId: group.userId,
            sessionId: group.sessionId,
            roomCode: group.roomCode,
          });
          if (!authz.ok) {
            for (const sock of group.sockets) {
              if (authz.reason === "kicked" && authz.version) {
                sock.emit("room:kicked", { roomCode: group.roomCode, version: authz.version });
              } else if (
                (authz.reason === "room_closed" || authz.reason === "room_expired") &&
                authz.version
              ) {
                sock.emit("room:closed", {
                  roomCode: group.roomCode,
                  version: authz.version,
                  reason: authz.reason === "room_expired" ? "expired" : "closed",
                });
              }
            }
            if (authz.reason === "room_closed" || authz.reason === "room_expired") {
              presence.clearRoom(group.roomCode);
              connectedRooms.delete(group.roomCode);
            } else if (authz.reason === "kicked" || authz.reason === "not_member") {
              presence.removeMember(group.roomCode, group.userId);
            }
            for (const sock of group.sockets) {
              sock.disconnect(true);
            }
          }
        } catch {
          // Transient DB error during periodic revalidation: preserve socket until next sweep.
        }
      }
    } finally {
      revalidating = false;
    }
  }

  return {
    io,
    httpServer,
    pgBridge,
    presence,
    revalidateConnectedSockets,
    getPort(): number {
      const addr = httpServer.address() as AddressInfo | null;
      return addr ? addr.port : config.port;
    },
    async start(): Promise<{ host: string; port: number }> {
      if (started) {
        return { host: config.host, port: this.getPort() };
      }
      started = true;
      await pgBridge.start();
      await new Promise<void>((resolve, reject) => {
        httpServer.once("error", reject);
        httpServer.listen(config.port, config.host, () => {
          httpServer.off("error", reject);
          resolve();
        });
      });

      revalidateTimer = setInterval(() => {
        void revalidateConnectedSockets();
      }, config.idleRevalidateMs);
      revalidateTimer.unref();

      return { host: config.host, port: this.getPort() };
    },
    async stop(): Promise<void> {
      started = false;
      if (revalidateTimer !== null) {
        clearInterval(revalidateTimer);
        revalidateTimer = null;
      }
      await pgBridge.stop();
      presence.clearAll();
      await new Promise<void>((resolve) => {
        io.close(() => resolve());
      });
      await pool.end().catch(() => {});
      socketsByUser.clear();
      socketsByIp.clear();
      pendingSocketsByUser.clear();
      pendingSocketsByIp.clear();
      connectedRooms.clear();
    },
  };
}
