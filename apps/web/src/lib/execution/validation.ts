import { z } from "zod";
import { EXECUTION_LANGUAGES, EXECUTION_LIMITS } from "@/config/execution";

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const clientRequestIdRegex = /^[A-Za-z0-9._:-]+$/;
const matchIdRegex = /^[A-Za-z0-9_-]{1,64}$/;

export const getDraftsQuerySchema = z.strictObject({
  problemSlug: z
    .string()
    .trim()
    .min(1, "Choose a valid problem.")
    .max(80, "Problem identifier is too long.")
    .regex(slugRegex, "Invalid problem identifier."),
  matchId: z.string().trim().regex(matchIdRegex, "Invalid match identifier.").nullable().optional(),
});

export type GetDraftsQueryInput = z.infer<typeof getDraftsQuerySchema>;

export const saveDraftInputSchema = z.strictObject({
  problemSlug: z
    .string()
    .trim()
    .min(1, "Choose a valid problem.")
    .max(80, "Problem identifier is too long.")
    .regex(slugRegex, "Invalid problem identifier."),
  language: z.enum(EXECUTION_LANGUAGES),
  matchId: z.string().trim().regex(matchIdRegex, "Invalid match identifier.").nullable().optional(),
  sourceCode: z
    .string()
    .refine(
      (value) => Buffer.byteLength(value, "utf8") <= EXECUTION_LIMITS.MAX_SOURCE_CODE_BYTES,
      "Draft exceeds the 64 KiB limit.",
    ),
  expectedRevision: z.number().int().min(0).max(1_000_000).nullable().optional(),
  forceOverwrite: z.boolean().optional(),
});

export type SaveDraftInput = z.infer<typeof saveDraftInputSchema>;

export const deleteDraftInputSchema = z.strictObject({
  problemSlug: z
    .string()
    .trim()
    .min(1, "Choose a valid problem.")
    .max(80, "Problem identifier is too long.")
    .regex(slugRegex, "Invalid problem identifier."),
  language: z.enum(EXECUTION_LANGUAGES),
  matchId: z.string().trim().regex(matchIdRegex, "Invalid match identifier.").nullable().optional(),
  expectedRevision: z.number().int().min(0).max(1_000_000).nullable().optional(),
  force: z.boolean().optional(),
});

export type DeleteDraftInput = z.infer<typeof deleteDraftInputSchema>;

export const createSubmissionInputSchema = z
  .strictObject({
    problemSlug: z
      .string()
      .trim()
      .min(1, "Choose a valid problem.")
      .max(80, "Problem identifier is too long.")
      .regex(slugRegex, "Invalid problem identifier."),
    matchId: z.string().uuid("Invalid match identifier.").nullable().optional(),
    language: z.enum(EXECUTION_LANGUAGES),
    kind: z.enum(["run", "submit"]),
    sourceCode: z
      .string()
      .refine((value) => value.trim().length > 0, "Source code cannot be empty.")
      .refine(
        (value) => Buffer.byteLength(value, "utf8") <= EXECUTION_LIMITS.MAX_SOURCE_CODE_BYTES,
        "Source code exceeds the 64 KiB limit.",
      ),
    customInput: z
      .string()
      .refine(
        (value) => Buffer.byteLength(value, "utf8") <= EXECUTION_LIMITS.MAX_CUSTOM_INPUT_BYTES,
        "Custom input exceeds the 16 KiB limit.",
      )
      .nullable()
      .optional(),
    clientRequestId: z
      .string()
      .trim()
      .min(1, "Request ID cannot be empty.")
      .max(EXECUTION_LIMITS.MAX_CLIENT_REQUEST_ID_LENGTH, "Request ID is too long.")
      .regex(clientRequestIdRegex, "Invalid request ID format.")
      .nullable()
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.kind === "submit" && data.customInput != null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["customInput"],
        message: "Custom input is only allowed for Run Code requests.",
      });
    }
  });

export type CreateSubmissionInput = z.infer<typeof createSubmissionInputSchema>;

export const submissionIdParamSchema = z.string().uuid("Invalid submission identifier.");

export const listSubmissionsQuerySchema = z.strictObject({
  problemSlug: z.string().trim().min(1).max(80).regex(slugRegex).optional(),
  matchId: z.string().uuid("Invalid match identifier.").optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type BoundedJsonBodyResult =
  { ok: true; data: unknown } | { ok: false; status: 400 | 413; error: string };

/**
 * Reads a JSON request body while strictly bounding UTF-8 byte length before parsing
 * so oversized payloads are rejected with 413 without buffering arbitrary memory.
 */
export async function readBoundedJsonBody(
  request: Request,
  maxBytes: number = EXECUTION_LIMITS.MAX_REQUEST_BODY_BYTES,
): Promise<BoundedJsonBodyResult> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: "Request body exceeds the maximum allowed size.",
      };
    }
  }

  if (!request.body) {
    return { ok: false, status: 400, error: "Request body is required." };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          status: 413,
          error: "Request body exceeds the maximum allowed size.",
        };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "Could not read request body." };
  }

  const rawText = Buffer.concat(chunks).toString("utf8");
  try {
    return { ok: true, data: JSON.parse(rawText) };
  } catch {
    return { ok: false, status: 400, error: "Request body must be valid JSON." };
  }
}
