import { z } from "zod";
import {
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_DEFAULT_MAX_PLAYERS,
  ROOM_MODE_LIMITS,
  ROOM_MODES,
  ROOM_NAME_MAX_LENGTH,
} from "../../config/rooms";

export const roomModeSchema = z.enum(ROOM_MODES, { error: "Choose a valid game mode." });

export const roomCodeSchema = z
  .string({ error: "Enter a room code." })
  .transform(normalizeRoomCode)
  .refine(isValidRoomCode, "Enter a valid 6-character room code.");

const optionalRoomNameSchema = z
  .string()
  .trim()
  .max(ROOM_NAME_MAX_LENGTH, `Use at most ${ROOM_NAME_MAX_LENGTH} characters.`)
  .transform((value) => (value.length > 0 ? value : undefined))
  .optional();

const requiredRoomNameSchema = z
  .string({ error: "Enter a room name." })
  .trim()
  .min(1, "Enter a room name.")
  .max(ROOM_NAME_MAX_LENGTH, `Use at most ${ROOM_NAME_MAX_LENGTH} characters.`);

function modeCapacityError(mode: (typeof ROOM_MODES)[number], maxPlayers: number): string | null {
  const limits = ROOM_MODE_LIMITS[mode];
  if (maxPlayers < limits.minPlayers || maxPlayers > limits.maxPlayers) {
    return `Choose between ${limits.minPlayers} and ${limits.maxPlayers} players.`;
  }
  return null;
}

export const createRoomSchema = z
  .strictObject({
    name: optionalRoomNameSchema,
    mode: roomModeSchema.default("rush"),
    maxPlayers: z
      .number()
      .int("Enter a whole number of players.")
      .default(ROOM_DEFAULT_MAX_PLAYERS),
  })
  .superRefine((value, ctx) => {
    const message = modeCapacityError(value.mode, value.maxPlayers);
    if (message) ctx.addIssue({ code: "custom", path: ["maxPlayers"], message });
  });

export const joinRoomSchema = z.strictObject({
  code: roomCodeSchema,
});

export const roomCodeInputSchema = z.strictObject({
  code: roomCodeSchema,
});

export const updateRoomSettingsSchema = z
  .strictObject({
    code: roomCodeSchema,
    name: requiredRoomNameSchema,
    mode: roomModeSchema,
    maxPlayers: z.number().int("Enter a whole number of players."),
  })
  .superRefine((value, ctx) => {
    const message = modeCapacityError(value.mode, value.maxPlayers);
    if (message) ctx.addIssue({ code: "custom", path: ["maxPlayers"], message });
  });

export const toggleReadySchema = z.strictObject({
  code: roomCodeSchema,
  isReady: z.boolean(),
});

export const memberTargetSchema = z.strictObject({
  code: roomCodeSchema,
  targetUserId: z.string().trim().min(1, "Select a player.").max(128),
});
