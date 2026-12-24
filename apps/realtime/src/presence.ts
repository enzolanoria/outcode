import { PRESENCE_RECONNECT_GRACE_MS, type PresenceStatus } from "@outcode/realtime-contracts";

type PresenceTimerId = ReturnType<typeof setTimeout>;

type RoomPresenceState = {
  presenceSeq: number;
  knownMembers: Set<string>;
  socketsByUser: Map<string, Set<string>>;
  graceTimers: Map<string, PresenceTimerId>;
};

export type PresenceSnapshot = {
  presenceSeq: number;
  members: Record<string, PresenceStatus>;
};

export type PresenceTrackerOptions = {
  graceMs?: number;
  setTimeoutImpl?: typeof setTimeout;
  clearTimeoutImpl?: typeof clearTimeout;
  onPresenceChange?: (roomCode: string, snapshot: PresenceSnapshot) => void;
};

/**
 * Multi-tab room presence tracker sequenced independently of Room.version via presenceSeq.
 * Closing one tab while another tab remains connected keeps the player "online".
 * Closing the last tab transitions to "reconnecting" for graceMs, then "offline".
 */
export function createPresenceTracker(options: PresenceTrackerOptions = {}) {
  const graceMs = options.graceMs ?? PRESENCE_RECONNECT_GRACE_MS;
  const setTimeoutImpl = options.setTimeoutImpl ?? globalThis.setTimeout.bind(globalThis);
  const clearTimeoutImpl = options.clearTimeoutImpl ?? globalThis.clearTimeout.bind(globalThis);
  const rooms = new Map<string, RoomPresenceState>();

  function getOrCreateRoom(roomCode: string): RoomPresenceState {
    let state = rooms.get(roomCode);
    if (!state) {
      state = {
        presenceSeq: 0,
        knownMembers: new Set(),
        socketsByUser: new Map(),
        graceTimers: new Map(),
      };
      rooms.set(roomCode, state);
    }
    return state;
  }

  function statusForUser(state: RoomPresenceState, userId: string): PresenceStatus {
    const sockets = state.socketsByUser.get(userId);
    if (sockets && sockets.size > 0) return "online";
    if (state.graceTimers.has(userId)) return "reconnecting";
    return "offline";
  }

  function buildMembersMap(state: RoomPresenceState): Record<string, PresenceStatus> {
    const members: Record<string, PresenceStatus> = {};
    for (const userId of state.knownMembers) {
      members[userId] = statusForUser(state, userId);
    }
    return members;
  }

  function emitChange(roomCode: string, state: RoomPresenceState) {
    state.presenceSeq += 1;
    options.onPresenceChange?.(roomCode, {
      presenceSeq: state.presenceSeq,
      members: buildMembersMap(state),
    });
  }

  function cancelGraceTimer(state: RoomPresenceState, userId: string): boolean {
    const timer = state.graceTimers.get(userId);
    if (!timer) return false;
    clearTimeoutImpl(timer);
    state.graceTimers.delete(userId);
    return true;
  }

  return {
    syncActiveMembers(roomCode: string, activeMemberIds: readonly string[]): PresenceSnapshot {
      const state = getOrCreateRoom(roomCode);
      const nextKnown = new Set(activeMemberIds);

      for (const existing of [...state.knownMembers]) {
        if (!nextKnown.has(existing)) {
          const activeSockets = state.socketsByUser.get(existing);
          if (!activeSockets || activeSockets.size === 0) {
            cancelGraceTimer(state, existing);
            state.knownMembers.delete(existing);
          }
        }
      }

      for (const memberId of activeMemberIds) {
        state.knownMembers.add(memberId);
      }

      return {
        presenceSeq: state.presenceSeq,
        members: buildMembersMap(state),
      };
    },

    connect(roomCode: string, userId: string, socketId: string): PresenceSnapshot {
      const state = getOrCreateRoom(roomCode);
      const wasMember = state.knownMembers.has(userId);
      const previousStatus = wasMember ? statusForUser(state, userId) : null;

      state.knownMembers.add(userId);
      cancelGraceTimer(state, userId);

      let sockets = state.socketsByUser.get(userId);
      if (!sockets) {
        sockets = new Set();
        state.socketsByUser.set(userId, sockets);
      }
      sockets.add(socketId);

      if (previousStatus !== "online") {
        emitChange(roomCode, state);
      }

      return {
        presenceSeq: state.presenceSeq,
        members: buildMembersMap(state),
      };
    },

    disconnect(roomCode: string, userId: string, socketId: string) {
      const state = rooms.get(roomCode);
      if (!state) return;

      const sockets = state.socketsByUser.get(userId);
      if (!sockets || !sockets.delete(socketId)) return;

      // Another tab is still connected: keep the player online without spurious transitions.
      if (sockets.size > 0) return;

      state.socketsByUser.delete(userId);

      if (!state.knownMembers.has(userId)) return;

      // Last tab closed: transition to reconnecting for the grace window, then offline.
      cancelGraceTimer(state, userId);
      const timer = setTimeoutImpl(() => {
        const currentRoom = rooms.get(roomCode);
        if (!currentRoom) return;
        currentRoom.graceTimers.delete(userId);
        if (!currentRoom.knownMembers.has(userId)) return;
        const currentSockets = currentRoom.socketsByUser.get(userId);
        if (currentSockets && currentSockets.size > 0) return;
        emitChange(roomCode, currentRoom);
      }, graceMs);
      state.graceTimers.set(userId, timer);

      emitChange(roomCode, state);
    },

    addMember(roomCode: string, userId: string) {
      const state = rooms.get(roomCode);
      if (!state || state.knownMembers.has(userId)) return;
      state.knownMembers.add(userId);
      emitChange(roomCode, state);
    },

    removeMember(roomCode: string, userId: string) {
      const state = rooms.get(roomCode);
      if (!state) return;
      const existed = state.knownMembers.delete(userId);
      state.socketsByUser.delete(userId);
      cancelGraceTimer(state, userId);
      if (existed) {
        emitChange(roomCode, state);
      }
    },

    clearRoom(roomCode: string) {
      const state = rooms.get(roomCode);
      if (!state) return;
      for (const timer of state.graceTimers.values()) {
        clearTimeoutImpl(timer);
      }
      state.graceTimers.clear();
      state.socketsByUser.clear();
      state.knownMembers.clear();
      rooms.delete(roomCode);
    },

    getSnapshot(roomCode: string): PresenceSnapshot {
      const state = rooms.get(roomCode);
      if (!state) {
        return { presenceSeq: 0, members: {} };
      }
      return {
        presenceSeq: state.presenceSeq,
        members: buildMembersMap(state),
      };
    },

    clearAll() {
      for (const roomCode of [...rooms.keys()]) {
        this.clearRoom(roomCode);
      }
    },

    activeRoomCount(): number {
      return rooms.size;
    },
  };
}
