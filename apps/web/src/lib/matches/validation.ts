import { z } from "zod";
import { isValidRoomCode, normalizeRoomCode } from "../../config/rooms";

// Strict input schema for starting a competitive match:
// Accepts ONLY roomCode — rejects any client-supplied timers, durations, problem IDs, or roster overrides.
export const startMatchSchema = z.strictObject({
  roomCode: z
    .string()
    .trim()
    .transform((value) => normalizeRoomCode(value))
    .refine((value) => isValidRoomCode(value), "Enter a valid 6-character room code."),
});
export type StartMatchInput = z.infer<typeof startMatchSchema>;

export const matchIdSchema = z.string().uuid("Invalid match identifier.");

export const cancelMatchSchema = z
  .strictObject({
    reason: z.enum(["host_cancelled"]).optional(),
  })
  .optional()
  .default({});
export type CancelMatchInput = z.infer<typeof cancelMatchSchema>;
