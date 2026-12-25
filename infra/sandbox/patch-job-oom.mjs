#!/usr/bin/env node
/**
 * Minimal, fail-loud patch for upstream Piston api/src/job.js (commit de2b365a).
 *
 * Why this exists:
 * `ioi/isolate` writes `cg-oom-killed:1` directly from the Linux kernel cgroup v2
 * `memory.events` (`oom_kill`) counter into the isolate `--meta` file, but upstream
 * Piston's `safe_call` metadata parser ignores `cg-oom-killed`. Forwarding it as
 * `oom_killed: boolean` gives Outcode kernel-authoritative OOM evidence without relying
 * on memory-proximity heuristics or spoofable user-controlled stderr text.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const DECL_ANCHOR = "        let wall_time_stat = null;";
const SWITCH_ANCHOR = "                switch (key) {";
const RETURN_ANCHOR = "            wall_time: wall_time_stat,";

export function patchJobSource(source) {
  if (source.includes("cg-oom-killed")) {
    return { changed: false, source };
  }

  for (const anchor of [DECL_ANCHOR, SWITCH_ANCHOR, RETURN_ANCHOR]) {
    const matches = source.split(anchor).length - 1;
    if (matches !== 1) {
      throw new Error(
        `[patch-job-oom] Expected exactly 1 match for anchor "${anchor}", found ${matches}.`,
      );
    }
  }

  let next = source.replace(DECL_ANCHOR, `${DECL_ANCHOR}\n        let oom_killed = false;`);
  next = next.replace(
    SWITCH_ANCHOR,
    `${SWITCH_ANCHOR}\n                    case 'cg-oom-killed':\n                        oom_killed = value === '1';\n                        break;`,
  );
  next = next.replace(RETURN_ANCHOR, `${RETURN_ANCHOR}\n            oom_killed,`);

  return { changed: true, source: next };
}

const isCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const targetPath = process.argv[2] ?? "/piston_api/src/job.js";
  const current = readFileSync(targetPath, "utf8");
  const result = patchJobSource(current);
  if (!result.changed) {
    console.log("[patch-job-oom] Patch already present.");
    process.exit(0);
  }
  writeFileSync(targetPath, result.source, "utf8");
  console.log(`[patch-job-oom] Successfully patched ${targetPath} to expose kernel oom_killed.`);
}
