import { randomInt } from "node:crypto";
import type { ExecutionLanguage, ProblemDifficulty } from "../../config/execution";
import { matchSlotLabel, type MatchRulesConfig } from "../../config/matches";

export type EligibleMatchProblemCandidate = {
  id: string;
  slug: string;
  difficulty: ProblemDifficulty;
  activeRevisionId: string;
  supportedLanguages: readonly ExecutionLanguage[];
};

export type SelectedMatchProblemSlot = {
  slotIndex: number;
  label: string;
  difficulty: ProblemDifficulty;
  problemId: string;
  problemRevisionId: string;
  slug: string;
};

export type ProblemSelectionResult =
  | {
      ok: true;
      selected: SelectedMatchProblemSlot[];
    }
  | {
      ok: false;
      missingSlotIndex: number;
      missingDifficulty: ProblemDifficulty;
      requiredCountForDifficulty: number;
      availableCountForDifficulty: number;
    };

export type RandomIndexFn = (exclusiveMax: number) => number;

function defaultRandomIndex(exclusiveMax: number): number {
  return randomInt(0, exclusiveMax);
}

/**
 * Checks whether a published problem with an active revision is compatible with
 * the match's language requirements so every participant can compete fairly.
 */
export function isProblemLanguageCompatible(
  problemSupportedLanguages: readonly ExecutionLanguage[],
  rules: Pick<MatchRulesConfig, "allowedLanguages" | "requiredProblemLanguages">,
): boolean {
  if (problemSupportedLanguages.length === 0) return false;
  if (rules.requiredProblemLanguages.length > 0) {
    return rules.requiredProblemLanguages.every((lang) => problemSupportedLanguages.includes(lang));
  }
  return rules.allowedLanguages.some((lang) => problemSupportedLanguages.includes(lang));
}

/**
 * Fair, duplicate-free problem selection across configured difficulty slots.
 * - Filters strictly to published problems with compatible language support.
 * - Picks uniformly without replacement per difficulty slot using cryptographic randomness
 *   (or an injected RNG for deterministic testing).
 * - Fails gracefully with structured slot details if any slot lacks an eligible problem.
 */
export function selectProblemsForMatch(
  candidates: readonly EligibleMatchProblemCandidate[],
  rules: Pick<MatchRulesConfig, "problemSlots" | "allowedLanguages" | "requiredProblemLanguages">,
  randomIndex: RandomIndexFn = defaultRandomIndex,
): ProblemSelectionResult {
  const byDifficulty = new Map<ProblemDifficulty, EligibleMatchProblemCandidate[]>();
  const seenIds = new Set<string>();

  for (const candidate of candidates) {
    if (!candidate.activeRevisionId) continue;
    if (seenIds.has(candidate.id)) continue;
    if (!isProblemLanguageCompatible(candidate.supportedLanguages, rules)) continue;
    seenIds.add(candidate.id);

    const bucket = byDifficulty.get(candidate.difficulty) ?? [];
    bucket.push(candidate);
    byDifficulty.set(candidate.difficulty, bucket);
  }

  // Sort buckets canonically by slug before sampling so deterministic RNG produces reproducible results.
  for (const bucket of byDifficulty.values()) {
    bucket.sort((a, b) => a.slug.localeCompare(b.slug));
  }

  const requiredPerDifficulty = new Map<ProblemDifficulty, number>();
  for (const diff of rules.problemSlots) {
    requiredPerDifficulty.set(diff, (requiredPerDifficulty.get(diff) ?? 0) + 1);
  }

  // Validate availability across all slots before selecting so failures report exact slot needs.
  const remainingPools = new Map<ProblemDifficulty, EligibleMatchProblemCandidate[]>();
  for (const [diff, bucket] of byDifficulty.entries()) {
    remainingPools.set(diff, [...bucket]);
  }

  const selected: SelectedMatchProblemSlot[] = [];

  for (let slotIndex = 0; slotIndex < rules.problemSlots.length; slotIndex++) {
    const difficulty = rules.problemSlots[slotIndex];
    const pool = remainingPools.get(difficulty) ?? [];

    if (pool.length === 0) {
      return {
        ok: false,
        missingSlotIndex: slotIndex,
        missingDifficulty: difficulty,
        requiredCountForDifficulty: requiredPerDifficulty.get(difficulty) ?? 1,
        availableCountForDifficulty: (byDifficulty.get(difficulty) ?? []).length,
      };
    }

    const pickIdx =
      pool.length === 1 ? 0 : Math.abs(Math.trunc(randomIndex(pool.length))) % pool.length;
    const [picked] = pool.splice(pickIdx, 1);

    selected.push({
      slotIndex,
      label: matchSlotLabel(slotIndex),
      difficulty,
      problemId: picked.id,
      problemRevisionId: picked.activeRevisionId,
      slug: picked.slug,
    });
  }

  return { ok: true, selected };
}
