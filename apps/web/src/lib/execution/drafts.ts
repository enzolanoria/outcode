import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  buildDraftScopeKey,
  EXECUTION_LANGUAGES,
  type CodeDraftSnapshot,
  type ExecutionLanguage,
} from "@/config/execution";
import type { DeleteDraftInput, GetDraftsQueryInput, SaveDraftInput } from "./validation";

function toDraftSnapshot(
  row: {
    id: string;
    problemId: string;
    matchId: string | null;
    scopeKey: string;
    language: string;
    sourceCode: string;
    revision: number;
    updatedAt: Date;
  },
  problemSlug: string,
): CodeDraftSnapshot {
  return {
    id: row.id,
    problemId: row.problemId,
    problemSlug,
    matchId: row.matchId,
    scopeKey: row.scopeKey,
    language: row.language as ExecutionLanguage,
    sourceCode: row.sourceCode,
    revision: row.revision,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Practice drafts (`matchId === null`) are always authorized for authenticated players.
 * Competitive match drafts require active participation, post-countdown timing, an assigned
 * match problem, and (for writes/deletes) `now < endsAt`. Staged Phase 04C room fallback is
 * only permitted when `matchId` is not a competitive `Match` and the room has no non-terminal match.
 */
async function authorizeDraftScope(
  tx: Prisma.TransactionClient | PrismaClient,
  userId: string,
  matchId: string | null,
  problemSlug: string | undefined,
  access: "read" | "write",
): Promise<
  | { allowed: true; scopeKey: string; matchAllowedLanguages: ExecutionLanguage[] | null }
  | { allowed: false }
> {
  if (matchId === null) {
    return {
      allowed: true,
      scopeKey: buildDraftScopeKey(null),
      matchAllowedLanguages: null,
    };
  }

  const clockRows = await tx.$queryRaw<
    Array<{ nowMs: number }>
  >`SELECT (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::double precision AS "nowMs"`;
  const rawNowMs = clockRows[0]?.nowMs;
  const now =
    typeof rawNowMs === "number" && Number.isFinite(rawNowMs)
      ? new Date(Math.trunc(rawNowMs))
      : new Date();

  // If `matchId` references a Phase 07A competitive Match, enforce strict match scope rules
  // and NEVER fall through to the Phase 04C staged-room fallback.
  const competitiveMatch = await tx.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      status: true,
      countdownEndsAt: true,
      endsAt: true,
      finalizationGraceEndsAt: true,
      rulesSnapshot: true,
    },
  });

  if (competitiveMatch) {
    // Strict countdown confidentiality: never reveal or allow match drafts before countdownEndsAt.
    if (now.getTime() < competitiveMatch.countdownEndsAt.getTime()) {
      return { allowed: false };
    }

    const allowedStatuses =
      access === "write" ? ["countdown", "active"] : ["countdown", "active", "finalizing"];
    if (!allowedStatuses.includes(competitiveMatch.status)) {
      return { allowed: false };
    }

    if (access === "write" && now.getTime() >= competitiveMatch.endsAt.getTime()) {
      return { allowed: false };
    }
    if (access === "read" && now.getTime() >= competitiveMatch.finalizationGraceEndsAt.getTime()) {
      return { allowed: false };
    }

    const participant = await tx.matchParticipant.findUnique({
      where: { matchId_userId: { matchId: competitiveMatch.id, userId } },
      select: { status: true },
    });
    if (!participant || participant.status !== "active") {
      return { allowed: false };
    }

    if (problemSlug) {
      const assigned = await tx.matchProblem.findFirst({
        where: {
          matchId: competitiveMatch.id,
          problem: { slug: problemSlug },
        },
        select: { id: true },
      });
      if (!assigned) {
        return { allowed: false };
      }
    }

    let matchAllowedLanguages: ExecutionLanguage[] | null = null;
    if (
      competitiveMatch.rulesSnapshot &&
      typeof competitiveMatch.rulesSnapshot === "object" &&
      !Array.isArray(competitiveMatch.rulesSnapshot)
    ) {
      const rawAllowed = (competitiveMatch.rulesSnapshot as Record<string, unknown>)
        .allowedLanguages;
      if (Array.isArray(rawAllowed)) {
        const filtered = rawAllowed.filter((lang): lang is ExecutionLanguage =>
          (EXECUTION_LANGUAGES as readonly string[]).includes(String(lang)),
        );
        if (filtered.length > 0) {
          matchAllowedLanguages = filtered;
        }
      }
    }

    return {
      allowed: true,
      scopeKey: buildDraftScopeKey(matchId),
      matchAllowedLanguages,
    };
  }

  // Fallback for Phase 04C staged rooms ONLY when the room has no non-terminal competitive match.
  // Prevents bypassing competitive match problem/countdown restrictions via `matchId = room.id`.
  const membership = await tx.roomMember.findFirst({
    where: {
      roomId: matchId,
      userId,
      status: "active",
      room: {
        status: "in_progress",
        expiresAt: { gt: now },
        matches: {
          none: {
            status: { in: ["countdown", "active", "finalizing"] },
          },
        },
      },
    },
    select: { id: true },
  });

  if (!membership) {
    return { allowed: false };
  }

  return {
    allowed: true,
    scopeKey: buildDraftScopeKey(matchId),
    matchAllowedLanguages: null,
  };
}

export type ListDraftsResult =
  | { status: "ok"; drafts: CodeDraftSnapshot[] }
  | { status: "not_found" }
  | { status: "forbidden_scope" };

export async function listAuthorizedDrafts(
  prisma: PrismaClient,
  userId: string,
  query: GetDraftsQueryInput,
  knownProblem?: { id: string; slug: string },
): Promise<ListDraftsResult> {
  const matchId = query.matchId ?? null;
  const scope = await authorizeDraftScope(prisma, userId, matchId, query.problemSlug, "read");
  if (!scope.allowed) {
    return { status: "forbidden_scope" };
  }

  const problem =
    knownProblem && knownProblem.slug === query.problemSlug
      ? knownProblem
      : await prisma.problem.findFirst({
          where: {
            slug: query.problemSlug,
            isPublished: true,
            activeRevisionId: { not: null },
          },
          select: { id: true, slug: true },
        });
  if (!problem) {
    return { status: "not_found" };
  }

  const rows = await prisma.codeDraft.findMany({
    where: {
      userId,
      problemId: problem.id,
      scopeKey: scope.scopeKey,
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      problemId: true,
      matchId: true,
      scopeKey: true,
      language: true,
      sourceCode: true,
      revision: true,
      updatedAt: true,
    },
  });

  return {
    status: "ok",
    drafts: rows
      .filter((row) => (EXECUTION_LANGUAGES as readonly string[]).includes(row.language))
      .map((row) => toDraftSnapshot(row, problem.slug)),
  };
}

export type SaveDraftResult =
  | { status: "saved"; draft: CodeDraftSnapshot }
  | { status: "conflict"; serverDraft: CodeDraftSnapshot | null }
  | { status: "not_found" }
  | { status: "forbidden_scope" }
  | { status: "unsupported_language"; supportedLanguages: ExecutionLanguage[] };

export async function saveAuthorizedDraft(
  prisma: PrismaClient,
  userId: string,
  input: SaveDraftInput,
): Promise<SaveDraftResult> {
  const matchId = input.matchId ?? null;
  const expectedRevision = input.expectedRevision ?? null;
  const forceOverwrite = input.forceOverwrite === true;

  return prisma.$transaction(async (tx) => {
    // Serialize concurrent saves per player to prevent insert/upsert races and lost updates.
    await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${userId} FOR NO KEY UPDATE`;

    const scope = await authorizeDraftScope(tx, userId, matchId, input.problemSlug, "write");
    if (!scope.allowed) {
      return { status: "forbidden_scope" as const };
    }

    const problem = await tx.problem.findFirst({
      where: {
        slug: input.problemSlug,
        isPublished: true,
        activeRevisionId: { not: null },
      },
      select: {
        id: true,
        slug: true,
        supportedLanguages: true,
      },
    });
    if (!problem) {
      return { status: "not_found" as const };
    }

    const supported = problem.supportedLanguages.filter((lang): lang is ExecutionLanguage =>
      (EXECUTION_LANGUAGES as readonly string[]).includes(lang),
    );
    const problemLanguages = supported.length > 0 ? supported : [...EXECUTION_LANGUAGES];
    const allowedLanguages = scope.matchAllowedLanguages
      ? problemLanguages.filter((lang) => scope.matchAllowedLanguages?.includes(lang))
      : problemLanguages;
    if (!allowedLanguages.includes(input.language)) {
      return { status: "unsupported_language" as const, supportedLanguages: allowedLanguages };
    }

    const existing = await tx.codeDraft.findUnique({
      where: {
        userId_problemId_scopeKey_language: {
          userId,
          problemId: problem.id,
          scopeKey: scope.scopeKey,
          language: input.language,
        },
      },
      select: {
        id: true,
        problemId: true,
        matchId: true,
        scopeKey: true,
        language: true,
        sourceCode: true,
        revision: true,
        updatedAt: true,
      },
    });

    if (!existing) {
      // If client expected an existing revision (> 0) that was reset/deleted elsewhere, surface conflict.
      if (!forceOverwrite && expectedRevision !== null && expectedRevision > 0) {
        return { status: "conflict" as const, serverDraft: null };
      }

      const created = await tx.codeDraft.create({
        data: {
          userId,
          problemId: problem.id,
          matchId,
          scopeKey: scope.scopeKey,
          language: input.language,
          sourceCode: input.sourceCode,
          revision: 1,
        },
        select: {
          id: true,
          problemId: true,
          matchId: true,
          scopeKey: true,
          language: true,
          sourceCode: true,
          revision: true,
          updatedAt: true,
        },
      });
      return { status: "saved" as const, draft: toDraftSnapshot(created, problem.slug) };
    }

    // Identical content: idempotent success without creating artificial revision churn.
    if (existing.sourceCode === input.sourceCode) {
      return { status: "saved" as const, draft: toDraftSnapshot(existing, problem.slug) };
    }

    // Optimistic concurrency guard: reject stale revisions unless user explicitly confirmed overwrite.
    if (!forceOverwrite && expectedRevision !== existing.revision) {
      return { status: "conflict" as const, serverDraft: toDraftSnapshot(existing, problem.slug) };
    }

    const updated = await tx.codeDraft.update({
      where: { id: existing.id },
      data: {
        sourceCode: input.sourceCode,
        revision: existing.revision + 1,
      },
      select: {
        id: true,
        problemId: true,
        matchId: true,
        scopeKey: true,
        language: true,
        sourceCode: true,
        revision: true,
        updatedAt: true,
      },
    });

    return { status: "saved" as const, draft: toDraftSnapshot(updated, problem.slug) };
  });
}

export type DeleteDraftResult =
  | { status: "deleted" }
  | { status: "conflict"; serverDraft: CodeDraftSnapshot }
  | { status: "not_found" }
  | { status: "forbidden_scope" };

export async function deleteAuthorizedDraft(
  prisma: PrismaClient,
  userId: string,
  input: DeleteDraftInput,
): Promise<DeleteDraftResult> {
  const matchId = input.matchId ?? null;
  const expectedRevision = input.expectedRevision ?? null;
  const force = input.force === true;

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${userId} FOR NO KEY UPDATE`;

    const scope = await authorizeDraftScope(tx, userId, matchId, input.problemSlug, "write");
    if (!scope.allowed) {
      return { status: "forbidden_scope" as const };
    }

    const problem = await tx.problem.findFirst({
      where: {
        slug: input.problemSlug,
        isPublished: true,
        activeRevisionId: { not: null },
      },
      select: { id: true, slug: true },
    });
    if (!problem) {
      return { status: "not_found" as const };
    }

    const existing = await tx.codeDraft.findUnique({
      where: {
        userId_problemId_scopeKey_language: {
          userId,
          problemId: problem.id,
          scopeKey: scope.scopeKey,
          language: input.language,
        },
      },
      select: {
        id: true,
        problemId: true,
        matchId: true,
        scopeKey: true,
        language: true,
        sourceCode: true,
        revision: true,
        updatedAt: true,
      },
    });

    if (!existing) {
      return { status: "deleted" as const };
    }

    if (!force && expectedRevision !== existing.revision) {
      return { status: "conflict" as const, serverDraft: toDraftSnapshot(existing, problem.slug) };
    }

    await tx.codeDraft.delete({ where: { id: existing.id } });
    return { status: "deleted" as const };
  });
}
