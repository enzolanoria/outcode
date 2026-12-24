import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export{}", shortCircuit: true };
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  defaultRoomName,
  evaluateRoomStart,
  formatRoomCode,
  isRoomExpired,
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_CODE_PATTERN,
  ROOM_MAX_PLAYERS,
  ROOM_MIN_PLAYERS,
  ROOM_MODE_LIMITS,
  ROOM_MODES,
  STAGED_ROOM_TTL_MS,
  WAITING_ROOM_TTL_MS,
} = await import("../src/config/rooms.ts");
const { generateRoomCode } = await import("../src/lib/rooms/codes.ts");
const { createRateLimiter } = await import("../src/lib/rooms/rate-limit.ts");

test("room code alphabet, formatting, normalization, and SQL constraint stay aligned", async () => {
  assert.equal(new Set(ROOM_CODE_ALPHABET).size, ROOM_CODE_ALPHABET.length);
  for (const ambiguous of ["0", "O", "1", "I", "L"]) {
    assert.ok(!ROOM_CODE_ALPHABET.includes(ambiguous));
  }
  assert.equal(normalizeRoomCode(" k7m - 9p2 "), "K7M9P2");
  assert.equal(formatRoomCode("k7m9p2"), "K7M-9P2");
  assert.equal(isValidRoomCode("k7m-9p2"), true);
  assert.equal(isValidRoomCode("O0I1L2"), false);
  assert.equal(isValidRoomCode("K7M9P"), false);
  assert.equal(isValidRoomCode("K7M9P2X"), false);

  const migrationSql = await readFile(
    new URL("../prisma/migrations/20261224120000_multiplayer_rooms/migration.sql", import.meta.url),
    "utf8",
  );
  assert.ok(
    migrationSql.includes(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`),
    "Migration CHECK constraint must match canonical ROOM_CODE_ALPHABET and ROOM_CODE_LENGTH.",
  );
});

test("generateRoomCode emits valid codes strictly from the canonical alphabet", () => {
  const seen = new Set();
  for (let i = 0; i < 250; i++) {
    const code = generateRoomCode();
    assert.equal(code.length, ROOM_CODE_LENGTH);
    assert.match(code, ROOM_CODE_PATTERN);
    seen.add(code);
  }
  assert.ok(seen.size > 240);
});

test("room mode catalog matches content.ts mode identifiers and bounds", async () => {
  const contentSource = await readFile(
    new URL("../src/config/content.ts", import.meta.url),
    "utf8",
  );
  const contentModeIds = [...contentSource.matchAll(/id:\s*"([a-z]+)"/g)].map((match) => match[1]);
  assert.deepEqual([...ROOM_MODES], contentModeIds);

  for (const mode of ROOM_MODES) {
    const limits = ROOM_MODE_LIMITS[mode];
    assert.ok(limits.minPlayers >= ROOM_MIN_PLAYERS);
    assert.ok(limits.maxPlayers <= ROOM_MAX_PLAYERS);
    assert.ok(limits.minPlayers <= limits.maxPlayers);
  }
});

test("defaultRoomName trims and bounds generated room titles", () => {
  assert.equal(defaultRoomName("  Ada  "), "Ada's room");
  assert.equal(defaultRoomName("   "), "Outcode room");
  const longName = defaultRoomName("A".repeat(60));
  assert.ok(longName.length <= 40);
  assert.ok(longName.endsWith("'s room"));
});

test("room expiry and start eligibility follow lifecycle and readiness rules", () => {
  const base = new Date("2026-12-24T12:00:00.000Z");
  const waitingExpiry = new Date(base.getTime() + WAITING_ROOM_TTL_MS);
  const stagedExpiry = new Date(base.getTime() + STAGED_ROOM_TTL_MS);

  assert.equal(isRoomExpired({ status: "waiting", expiresAt: waitingExpiry }, base), false);
  assert.equal(isRoomExpired({ status: "waiting", expiresAt: waitingExpiry }, waitingExpiry), true);
  assert.equal(
    isRoomExpired({ status: "in_progress", expiresAt: stagedExpiry }, stagedExpiry),
    true,
  );
  assert.equal(
    isRoomExpired({ status: "closed", expiresAt: new Date(base.getTime() - 1000) }, base),
    false,
  );

  assert.deepEqual(
    evaluateRoomStart(
      { status: "waiting", mode: "rush", hostUserId: "host" },
      [{ userId: "host", isReady: false }],
    ),
    { canStart: false, startBlocker: "not_enough_players", minPlayers: 2 },
  );

  assert.deepEqual(
    evaluateRoomStart({ status: "waiting", mode: "relay", hostUserId: "host" }, [
      { userId: "host", isReady: false },
      { userId: "guest", isReady: false },
    ]),
    { canStart: false, startBlocker: "players_not_ready", minPlayers: 2 },
  );

  assert.deepEqual(
    evaluateRoomStart({ status: "waiting", mode: "relay", hostUserId: "host" }, [
      { userId: "host", isReady: false },
      { userId: "guest", isReady: true },
    ]),
    { canStart: true, startBlocker: null, minPlayers: 2 },
  );

  assert.deepEqual(
    evaluateRoomStart({ status: "in_progress", mode: "rush", hostUserId: "host" }, [
      { userId: "host", isReady: false },
      { userId: "guest", isReady: true },
    ]),
    { canStart: false, startBlocker: "room_not_waiting", minPlayers: 2 },
  );
});

test("in-memory room rate limiter enforces fixed windows per action and subject", () => {
  const limiter = createRateLimiter({
    create: { windowMs: 1000, max: 2 },
    join: { windowMs: 1000, max: 3 },
    lookup: { windowMs: 1000, max: 4 },
  });

  assert.equal(limiter.consume("create", "alice", 100).allowed, true);
  assert.equal(limiter.consume("create", "alice", 200).allowed, true);
  const blocked = limiter.consume("create", "alice", 300);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterMs, 800);

  // Separate subject and separate action are unaffected.
  assert.equal(limiter.consume("create", "bob", 300).allowed, true);
  assert.equal(limiter.consume("join", "alice", 300).allowed, true);

  // Window expiration allows requests again.
  assert.equal(limiter.consume("create", "alice", 1100).allowed, true);
});

const {
  createRoomSchema,
  joinRoomSchema,
  memberTargetSchema,
  toggleReadySchema,
  updateRoomSettingsSchema,
} = await import("../src/lib/rooms/validation.ts");

test("strict Zod schemas accept valid inputs and reject forged or out-of-range fields", () => {
  const created = createRoomSchema.parse({ name: "  Friday Night  ", mode: "rush", maxPlayers: 4 });
  assert.deepEqual(created, { name: "Friday Night", mode: "rush", maxPlayers: 4 });

  const defaulted = createRoomSchema.parse({});
  assert.deepEqual(defaulted, { mode: "rush", maxPlayers: 4 });
  assert.equal(createRoomSchema.parse({ name: "   " }).name, undefined);

  assert.deepEqual(joinRoomSchema.parse({ code: "k7m-9p2" }), { code: "K7M9P2" });
  assert.deepEqual(toggleReadySchema.parse({ code: "k7m9p2", isReady: true }), {
    code: "K7M9P2",
    isReady: true,
  });
  assert.deepEqual(
    updateRoomSettingsSchema.parse({
      code: "K7M-9P2",
      name: "Code Relay Squad",
      mode: "relay",
      maxPlayers: 6,
    }),
    { code: "K7M9P2", name: "Code Relay Squad", mode: "relay", maxPlayers: 6 },
  );
  assert.deepEqual(memberTargetSchema.parse({ code: "K7M-9P2", targetUserId: "bob" }), {
    code: "K7M9P2",
    targetUserId: "bob",
  });

  for (const invalid of [
    () => createRoomSchema.safeParse({ mode: "rush", maxPlayers: 1 }),
    () => createRoomSchema.safeParse({ mode: "rush", maxPlayers: 9 }),
    () => createRoomSchema.safeParse({ mode: "rush", maxPlayers: 2.5 }),
    () => createRoomSchema.safeParse({ mode: "boss", maxPlayers: 4 }),
    () => createRoomSchema.safeParse({ mode: "rush", hostUserId: "forged" }),
    () => createRoomSchema.safeParse({ mode: "rush", status: "in_progress" }),
    () => joinRoomSchema.safeParse({ code: "O0I1L2" }),
    () => joinRoomSchema.safeParse({ code: "K7M9P2", userId: "forged" }),
    () => toggleReadySchema.safeParse({ code: "K7M9P2", isReady: true, isHost: true }),
    () =>
      updateRoomSettingsSchema.safeParse({
        code: "K7M9P2",
        name: "   ",
        mode: "rush",
        maxPlayers: 4,
      }),
    () => memberTargetSchema.safeParse({ code: "K7M9P2", targetUserId: "" }),
  ]) {
    assert.equal(invalid().success, false);
  }
});
