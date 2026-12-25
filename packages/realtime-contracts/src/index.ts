import { z } from "zod";

export const REALTIME_PG_CHANNEL = "outcode_room_events";
export const REALTIME_SESSION_PG_CHANNEL = "outcode_session_events";
export const REALTIME_SUBMISSION_PG_CHANNEL = "outcode_submission_events";
export const REALTIME_MATCH_PG_CHANNEL = "outcode_match_events";
export const EXECUTION_JOBS_PG_CHANNEL = "outcode_execution_jobs";
export const REALTIME_TICKET_VERSION = 1 as const;
export const REALTIME_TICKET_TTL_MS = 30_000;
export const REALTIME_TICKET_MIN_SECRET_LENGTH = 32;
export const REALTIME_IDLE_REVALIDATE_MS = 60_000;
export const PRESENCE_RECONNECT_GRACE_MS = 10_000;

export const PRESENCE_STATUSES = ["online", "reconnecting", "offline", "unknown"] as const;
export type PresenceStatus = (typeof PRESENCE_STATUSES)[number];

export const ROOM_EVENT_TYPES = [
  "room_created",
  "member_joined",
  "member_left",
  "ready_changed",
  "settings_updated",
  "member_kicked",
  "host_transferred",
  "match_started",
  "returned_to_lobby",
  "room_closed",
  "room_expired",
] as const;
export type RoomEventType = (typeof ROOM_EVENT_TYPES)[number];

const canonicalRoomCodeSchema = z.string().regex(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
const entityIdSchema = z.string().min(1).max(128);

export const presenceStatusSchema = z.enum(PRESENCE_STATUSES);

// Strict notification envelope sent over PostgreSQL NOTIFY.
// Contains identifiers and metadata only — never credentials, session tokens, or private profile fields.
export const pgRoomNotificationSchema = z.strictObject({
  roomCode: canonicalRoomCodeSchema,
  version: z.number().int().positive(),
  type: z.enum(ROOM_EVENT_TYPES),
  actorUserId: entityIdSchema.optional(),
  targetUserId: entityIdSchema.optional(),
  emittedAtMs: z.number().int().nonnegative(),
});
export type PgRoomNotification = z.infer<typeof pgRoomNotificationSchema>;

export const REALTIME_TICKET_SCOPES = ["room", "user"] as const;
export type RealtimeTicketScope = (typeof REALTIME_TICKET_SCOPES)[number];

export const SUBMISSION_NOTIFICATION_KINDS = ["run", "submit"] as const;
export const SUBMISSION_NOTIFICATION_STATUSES = [
  "queued",
  "running",
  "completed",
  "failed",
] as const;
export const SUBMISSION_NOTIFICATION_VERDICTS = [
  "accepted",
  "wrong_answer",
  "compilation_error",
  "runtime_error",
  "time_limit_exceeded",
  "memory_limit_exceeded",
  "internal_error",
] as const;

export const MATCH_NOTIFICATION_STATUSES = [
  "countdown",
  "active",
  "finalizing",
  "completed",
  "cancelled",
  "failed",
] as const;
export type MatchNotificationStatus = (typeof MATCH_NOTIFICATION_STATUSES)[number];

export const MATCH_EVENT_TYPES = [
  "match_created",
  "match_activated",
  "match_finalizing",
  "match_completed",
  "match_cancelled",
  "match_failed",
  "participant_forfeited",
  "standings_updated",
] as const;
export type MatchEventType = (typeof MATCH_EVENT_TYPES)[number];

// Strict notification envelope sent over PostgreSQL NOTIFY when a user session is revoked (sign-out).
// Contains non-credential identifiers only — never session tokens or secrets.
export const pgSessionNotificationSchema = z.strictObject({
  type: z.literal("session_revoked"),
  sessionId: entityIdSchema,
  userId: entityIdSchema,
  emittedAtMs: z.number().int().nonnegative(),
});
export type PgSessionNotification = z.infer<typeof pgSessionNotificationSchema>;

// Strict notification envelope sent over PostgreSQL NOTIFY for submission lifecycle changes.
// Contains only identifiers and aggregate status metadata — never source code, outputs, or hidden test data.
export const pgSubmissionNotificationSchema = z.strictObject({
  submissionId: z.string().uuid(),
  userId: entityIdSchema,
  problemId: z.string().uuid(),
  kind: z.enum(SUBMISSION_NOTIFICATION_KINDS),
  status: z.enum(SUBMISSION_NOTIFICATION_STATUSES),
  verdict: z.enum(SUBMISSION_NOTIFICATION_VERDICTS).nullable(),
  statusSeq: z.number().int().positive(),
  isSimulated: z.boolean(),
  emittedAtMs: z.number().int().nonnegative(),
});
export type PgSubmissionNotification = z.infer<typeof pgSubmissionNotificationSchema>;

// Strict notification envelope sent over PostgreSQL NOTIFY for competitive match lifecycle changes.
// Contains identifiers and lifecycle metadata only — never problem statements, hidden tests, or source code.
export const pgMatchNotificationSchema = z.strictObject({
  matchId: z.string().uuid(),
  roomCode: canonicalRoomCodeSchema,
  version: z.number().int().positive(),
  status: z.enum(MATCH_NOTIFICATION_STATUSES),
  type: z.enum(MATCH_EVENT_TYPES),
  emittedAtMs: z.number().int().nonnegative(),
});
export type PgMatchNotification = z.infer<typeof pgMatchNotificationSchema>;

export const roomRealtimeTicketPayloadSchema = z.strictObject({
  v: z.literal(REALTIME_TICKET_VERSION),
  scope: z.literal("room").default("room"),
  jti: z.string().uuid(),
  sub: entityIdSchema,
  sid: entityIdSchema,
  roomCode: canonicalRoomCodeSchema,
  iat: z.number().int().nonnegative(),
  exp: z.number().int().positive(),
});
export type RoomRealtimeTicketPayload = z.infer<typeof roomRealtimeTicketPayloadSchema>;

export const userRealtimeTicketPayloadSchema = z.strictObject({
  v: z.literal(REALTIME_TICKET_VERSION),
  scope: z.literal("user"),
  jti: z.string().uuid(),
  sub: entityIdSchema,
  sid: entityIdSchema,
  iat: z.number().int().nonnegative(),
  exp: z.number().int().positive(),
});
export type UserRealtimeTicketPayload = z.infer<typeof userRealtimeTicketPayloadSchema>;

export const realtimeTicketPayloadSchema = z.union([
  roomRealtimeTicketPayloadSchema,
  userRealtimeTicketPayloadSchema,
]);
export type RealtimeTicketPayload = z.infer<typeof realtimeTicketPayloadSchema>;

export const submissionUpdatedEventSchema = z.strictObject({
  submissionId: z.string().uuid(),
  problemId: z.string().uuid(),
  kind: z.enum(SUBMISSION_NOTIFICATION_KINDS),
  status: z.enum(SUBMISSION_NOTIFICATION_STATUSES),
  verdict: z.enum(SUBMISSION_NOTIFICATION_VERDICTS).nullable(),
  statusSeq: z.number().int().positive(),
  isSimulated: z.boolean(),
  emittedAtMs: z.number().int().nonnegative(),
});
export type SubmissionUpdatedEvent = z.infer<typeof submissionUpdatedEventSchema>;

export const userSubscribedAckSchema = z.strictObject({
  userId: entityIdSchema,
  bridgeHealthy: z.boolean(),
  serverTimeMs: z.number().int().nonnegative(),
});
export type UserSubscribedAck = z.infer<typeof userSubscribedAckSchema>;

export const roomChangedEventSchema = z.strictObject({
  roomCode: canonicalRoomCodeSchema,
  version: z.number().int().positive(),
  type: z.enum(ROOM_EVENT_TYPES),
});
export type RoomChangedEvent = z.infer<typeof roomChangedEventSchema>;

export const matchChangedEventSchema = z.strictObject({
  matchId: z.string().uuid(),
  roomCode: canonicalRoomCodeSchema,
  version: z.number().int().positive(),
  status: z.enum(MATCH_NOTIFICATION_STATUSES),
  type: z.enum(MATCH_EVENT_TYPES),
  emittedAtMs: z.number().int().nonnegative(),
});
export type MatchChangedEvent = z.infer<typeof matchChangedEventSchema>;

export const roomKickedEventSchema = z.strictObject({
  roomCode: canonicalRoomCodeSchema,
  version: z.number().int().positive(),
});
export type RoomKickedEvent = z.infer<typeof roomKickedEventSchema>;

export const roomClosedEventSchema = z.strictObject({
  roomCode: canonicalRoomCodeSchema,
  version: z.number().int().positive(),
  reason: z.enum(["closed", "expired"]),
});
export type RoomClosedEvent = z.infer<typeof roomClosedEventSchema>;

// Presence is sequenced independently from Room.version via presenceSeq.
export const roomPresenceEventSchema = z.strictObject({
  roomCode: canonicalRoomCodeSchema,
  presenceSeq: z.number().int().nonnegative(),
  members: z.record(entityIdSchema, presenceStatusSchema),
});
export type RoomPresenceEvent = z.infer<typeof roomPresenceEventSchema>;

export const roomBridgeStatusEventSchema = z.strictObject({
  healthy: z.boolean(),
});
export type RoomBridgeStatusEvent = z.infer<typeof roomBridgeStatusEventSchema>;

export const roomSubscribedAckSchema = z.strictObject({
  roomCode: canonicalRoomCodeSchema,
  presenceSeq: z.number().int().nonnegative(),
  members: z.record(entityIdSchema, presenceStatusSchema),
  bridgeHealthy: z.boolean(),
  serverTimeMs: z.number().int().nonnegative(),
});
export type RoomSubscribedAck = z.infer<typeof roomSubscribedAckSchema>;

export const clockSyncRequestSchema = z.strictObject({
  clientSentAtMs: z.number().finite().nonnegative(),
});
export type ClockSyncRequest = z.infer<typeof clockSyncRequestSchema>;

export const clockSyncResponseSchema = z.strictObject({
  clientSentAtMs: z.number().finite().nonnegative(),
  serverReceivedAtMs: z.number().int().nonnegative(),
  serverSentAtMs: z.number().int().nonnegative(),
});
export type ClockSyncResponse = z.infer<typeof clockSyncResponseSchema>;

/**
 * Estimates clock offset (serverTime - clientTime) and round-trip latency using
 * NTP-style symmetric four-timestamp calculation so browser timers can align to server time.
 */
export function computeClockOffsetMs(
  clientSentAtMs: number,
  serverReceivedAtMs: number,
  serverSentAtMs: number,
  clientReceivedAtMs: number,
): { offsetMs: number; rttMs: number } {
  const rttMs = Math.max(
    0,
    clientReceivedAtMs - clientSentAtMs - (serverSentAtMs - serverReceivedAtMs),
  );
  const offsetMs = Math.round(
    (serverReceivedAtMs - clientSentAtMs + (serverSentAtMs - clientReceivedAtMs)) / 2,
  );
  return { offsetMs, rttMs };
}

export type ServerToClientEvents = {
  "room:changed": (event: RoomChangedEvent) => void;
  "room:kicked": (event: RoomKickedEvent) => void;
  "room:closed": (event: RoomClosedEvent) => void;
  "room:presence": (event: RoomPresenceEvent) => void;
  "room:bridge_status": (event: RoomBridgeStatusEvent) => void;
  "room:resync": (event: { roomCode: string }) => void;
  "match:changed": (event: MatchChangedEvent) => void;
  "submission:updated": (event: SubmissionUpdatedEvent) => void;
  "user:resync": (event: { userId: string }) => void;
};

export type ClientToServerEvents = {
  "room:subscribe": (
    ack: (response: { ok: true; data: RoomSubscribedAck } | { ok: false; reason: string }) => void,
  ) => void;
  "user:subscribe": (
    ack: (response: { ok: true; data: UserSubscribedAck } | { ok: false; reason: string }) => void,
  ) => void;
  "clock:sync": (
    request: ClockSyncRequest,
    ack: (response: { ok: true; data: ClockSyncResponse } | { ok: false; reason: string }) => void,
  ) => void;
};
