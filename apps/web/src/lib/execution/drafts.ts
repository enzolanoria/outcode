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
 * Match-scoped drafts require active membership in an open, non-expired staged room matching
 * `matchId` so players cannot read or write drafts in matches they do not belong to.
 */
async function authorizeDraftScope(
  tx: Prisma.TransactionClient | PrismaClient,
  userId: string,
  matchId: string | null,
): Promise<{ allowed: true; scopeKey: string } | { allowed: false }> {
  if (matchId === null) {
    return { allowed: true, scopeKey: buildDraftScopeKey(null) };
  }

  const now = new Date();
  const membership = await tx.roomMember.findFirst({
    where: {
      roomId: matchId,
      userId,
      status: "active",
      room: {
        status: "in_progress",
        expiresAt: { gt: now },
      },
    },
    select: { id: true },
  });

  if (!membership) {
    return { allowed: false };
  }

  return { allowed: true, scopeKey: buildDraftScopeKey(matchId) };
}

export type ListDraftsResult =
  | { status: "ok"; drafts: CodeDraftSnapshot[] }
  | { status: "not_found" }
  | { status: "forbidden_scope" };

export async function listAuthorizedDrafts(
  prisma: PrismaClient,
  userId: string,
  query: GetDraftsQueryInput,
): Promise<ListDraftsResult> {
  const matchId = query.matchId ?? null;
  const scope = await authorizeDraftScope(prisma, userId, matchId);
  if (!scope.allowed) {
    return { status: "forbidden_scope" };
  }

  const problem = await prisma.problem.findFirst({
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

    const scope = await authorizeDraftScope(tx, userId, matchId);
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
    const allowedLanguages = supported.length > 0 ? supported : [...EXECUTION_LANGUAGES];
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

    const scope = await authorizeDraftScope(tx, userId, matchId);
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
