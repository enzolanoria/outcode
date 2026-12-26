import { writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const { CC101_PROBLEMS, CC101_CURRICULUM_MAPPINGS, CC101_SOLVERS } =
  await import("../../apps/web/src/lib/execution/problems-data/cc101.ts");

const moduleBySlug = new Map(
  CC101_CURRICULUM_MAPPINGS.map((m) => [m.slug, m.placements[0]?.moduleSlug ?? "unknown"]),
);

const publicProblems = CC101_PROBLEMS.map((p) => {
  const publicTests = p.testCases
    .filter((tc) => tc.isHidden === false)
    .map((tc, idx) => ({
      index: idx,
      input: tc.input,
      expectedOutput: tc.expectedOutput,
    }));

  if (publicTests.length === 0) {
    throw new Error(`Problem ${p.slug} has zero public test cases.`);
  }

  return {
    slug: p.slug,
    title: p.title,
    lesson: moduleBySlug.get(p.slug) ?? "unknown",
    starterCpp: p.starterCode.cpp,
    publicTests,
  };
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
writeFileSync(
  path.join(__dirname, "cc101-public.json"),
  JSON.stringify(publicProblems, null, 2) + "\n",
);

const totalPublic = publicProblems.reduce((sum, p) => sum + p.publicTests.length, 0);
console.log(
  `Exported ${publicProblems.length} CC101 problems (${totalPublic} public test cases; 0 hidden test cases).`,
);

for (const p of publicProblems) {
  const solverSrc = CC101_SOLVERS[p.slug]?.toString() ?? "";
  console.log(`\n=== ${p.lesson} | ${p.slug} ===`);
  console.log(solverSrc);
}
