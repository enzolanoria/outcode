# Phase 07 Closure Report — Competitive Match Engine & Code Rush (`v0.7.0`)

- **Date:** 2026-12-25
- **Branch:** `feat/competitive-match-engine` (branched from stable `main` at `7f2eeeb` / `v0.6.0`)
- **Scope:** Phases 07A (Match Foundation), 07B (Competitive Scoring & Immutable Results), 07C (Match Arena & Gameplay Experience), and 07D (Competitive Problem Expansion, Live Reliability Verification, Gameplay Polish, Competitive Integrity Review & Release Readiness).

---

## 1. Executive Summary

Phase 07 delivers end-to-end competitive **Code Rush** multiplayer gameplay inside Outcode's existing private room, durable PostgreSQL queue, standalone Socket.IO realtime, and isolated local Piston sandbox architecture while preserving Outcode's personal learning and portfolio project scope:

- **Zero new external services or recurring costs:** Built strictly on PostgreSQL 18, Prisma 7, Better Auth, Next.js 16, `@outcode/realtime`, `@outcode/worker`, and the opt-in local Multipass Piston sandbox (`WORKER_MAX_CONCURRENCY=1`).
- **Fail-closed execution defaults preserved:** `EXECUTION_ENGINE=disabled` and `EXECUTION_PUBLIC_ENABLED=false` remain repository defaults; public execution stays strictly blocked pending a separate production-host security review.
- **Competitive catalog expanded:** Added **14** original tri-language Hard problems across 7 competitive categories (`105 -> 119` unique problems, `768 -> 880` active test cases, tri-language Hard pool `1 -> 15`) while preserving all **73** BatStateU CC101 CodeChum problems, existing problem revisions, drafts, and historical submissions untouched.
- **Genuine sandbox & live multiplayer verification:** Verified every new Hard problem (`42 / 42` reference solutions across `336 / 336` active test cases and `42 / 42` starters), simultaneous 2-, 4-, and 8-player Code Rush matches, worker outage and mid-flight crash lease reclamation, realtime outage HTTP fallback polling and automatic reconnection, and 5-viewport (`320px`–`1440px`) dark/light browser audits on `outcode_test`.

---

## 2. Phase 07 Subphase Milestones

| Subphase | Summary                                                                                                                                                                                          | Commit             | Key Migrations / Artifacts                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ | ---------------------------------------------------------------------------------- |
| **07A**  | Competitive match domain, configurable server-owned Code Rush rules, state machine, post-lock `clock_timestamp()` deadlines, anti-abuse cancellation & forfeiture rules, pinned revisions        | `4fdec14`          | `20261225100000_phase_07a_match_foundation`                                        |
| **07B**  | Shared deterministic `@outcode/realtime-contracts/scoring` engine, early `all_solved` completion, trigger-enforced immutable `Match.finalStandings`, `/api/matches/[id]/standings`               | `c9d542e`          | `20261225140000_phase_07b_match_scoring`                                           |
| **07C**  | Lobby Start Match wiring, synchronized 5s locked countdown, fullscreen 3-pane Match Arena, live standings, realtime/HTTP fallback controller, immutable results view, 10/10 two-browser live E2E | `a9c8aa5`          | `components/matches/`, `styles/arena.css`, `lib/matches/realtime-client.ts`        |
| **07D**  | 14 original tri-language Hard problems (`105 -> 119`), 2P/4P/8P + fault-recovery live Piston verification, 5-viewport polish fixes, competitive integrity review, docs & release readiness       | _Pending approval_ | `competitive-hard.ts`, `phase-07-closure-report.md` (no schema migration required) |

---

## 3. Competitive Problem Expansion (105 -> 119 Problems, 1 -> 15 Hard)

Fourteen original tri-language (`python`, `cpp`, `javascript`) Hard problems (8 test cases each: 2 public, 6 hidden = 112 new test cases) were added in `apps/web/src/lib/execution/problems-data/competitive-hard.ts` with an additive `"backtracking"` topic (`orderIndex: 46`) in `curriculum.ts`:

| Category                  | Slug                       | Track Placement                 | Prerequisites                              | Piston Validation (`py` / `cpp` / `js`) |
| ------------------------- | -------------------------- | ------------------------------- | ------------------------------------------ | --------------------------------------- |
| Graph traversal           | `bipartite-shift-split`    | CC103 (`cc103-graphs`)          | `relay-grid`                               | PASS (`24/24` cases + `3/3` starters)   |
| Graph traversal           | `critical-relay-bridges`   | CC103 (`cc103-graphs`)          | `relay-grid`                               | PASS (`24/24` cases + `3/3` starters)   |
| Shortest paths            | `weighted-fiber-route`     | CC103 (`cc103-graphs`)          | `relay-grid`, `priority-dispatch-heap`     | PASS (`24/24` cases + `3/3` starters)   |
| Shortest paths            | `zero-one-toll-grid`       | Explore (`explore-competitive`) | `relay-grid`, `sliding-window-max`         | PASS (`24/24` cases + `3/3` starters)   |
| Dynamic programming       | `knapsack-budget-load`     | Explore (`explore-dp`)          | `staircase-ways`                           | PASS (`24/24` cases + `3/3` starters)   |
| Dynamic programming       | `strict-rising-chain`      | Explore (`explore-dp`)          | `staircase-ways`, `lower-bound-locator`    | PASS (`24/24` cases + `3/3` starters)   |
| Greedy algorithms         | `deadline-profit-slots`    | Explore (`explore-greedy`)      | `deploy-windows`                           | PASS (`24/24` cases + `3/3` starters)   |
| Greedy algorithms         | `fuel-stop-minimizer`      | Explore (`explore-greedy`)      | `priority-dispatch-heap`, `deploy-windows` | PASS (`24/24` cases + `3/3` starters)   |
| Trees & heaps             | `tree-diameter-span`       | CC103 (`cc103-trees`)           | `bst-height-and-lookup`                    | PASS (`24/24` cases + `3/3` starters)   |
| Trees & heaps             | `running-median-stream`    | CC103 (`cc103-trees`)           | `priority-dispatch-heap`                   | PASS (`24/24` cases + `3/3` starters)   |
| Backtracking              | `blocked-queens-placement` | Explore (`explore-competitive`) | `power-set-subset-count`                   | PASS (`24/24` cases + `3/3` starters)   |
| Backtracking              | `target-sum-combos`        | Explore (`explore-competitive`) | `power-set-subset-count`                   | PASS (`24/24` cases + `3/3` starters)   |
| Advanced arrays & strings | `exact-pattern-positions`  | CC103 (`cc103-search-window`)   | `longest-unique-span`                      | PASS (`24/24` cases + `3/3` starters)   |
| Advanced arrays & strings | `min-cover-window`         | CC103 (`cc103-search-window`)   | `longest-unique-span`, `pair-signal`       | PASS (`24/24` cases + `3/3` starters)   |

### Genuine Piston Validation Metrics (`outcode_test`, `g++ 13.3.0`, `python3 3.12.3`, `Node.js 24.24.0`)

- **Reference solutions:** `42 / 42` pairs PASS (`336 / 336` active test-case executions, `0` failures, total duration `107.2 s`):
  - **Python 3.12.3:** `14 / 14` pairs (`112 / 112` cases), total `5,226 ms`, max single case `52 ms`
  - **C++ (`g++ 13.3.0`):** `14 / 14` pairs (`112 / 112` cases), total `84,354 ms` (incl. compilation), max single case `16 ms`
  - **JavaScript (`Node.js 24.24.0`):** `14 / 14` pairs (`112 / 112` cases), total `8,266 ms`, max single case `79 ms`
- **Starter templates:** `42 / 42` compile cleanly and never leak or pass sample answers.
- **Seed idempotency:** Re-running `seedCuratedProblems` twice on `outcode_test` produced `problemsCreated: 0, revisionsCreated: 0, testCasesCreated: 0` on the second run (`119` problems, `15` Hard, `73` CC101 preserved untouched, `0` circular prerequisites).

---

## 4. Competitive Reliability & Fault-Recovery Verification (Live Piston on `outcode_test`)

All live scenarios ran against the production build (`@outcode/web`, `@outcode/realtime`, `@outcode/worker` with `WORKER_MAX_CONCURRENCY=1`) connected to the local Multipass `outcode-sandbox` VM (`2 vCPU`, `2 GB RAM`, `12 GB disk`) targeting `outcode_test`.

| Scenario                                                                             | Result   | Observed Evidence                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Simultaneous 8P + 4P + 2P match initialization + duplicate concurrent start guard    | **PASS** | All 3 rooms started and unlocked concurrently; duplicate concurrent `POST /api/matches` returned `[201, 409]`; live matches drew 4 distinct Hard problems (`critical-relay-bridges`, `knapsack-budget-load`, `strict-rising-chain`, `fuel-stop-minimizer`); 30 selection draws yielded `13` distinct Hard problems.                                                                                                |
| Cross-match authorization & draft isolation                                          | **PASS** | Non-participant snapshot (`GET /api/matches/[id]`), standings (`GET /api/matches/[id]/standings`), draft write (`PUT /api/drafts`), and submission (`POST /api/submissions`) all rejected with HTTP `403`.                                                                                                                                                                                                         |
| 10-submission simultaneous burst (8P + 4P), queue fairness, shared ties & forfeiture | **PASS** | All 10 genuine Piston jobs (`python`/`cpp`/`javascript`) graded accurately (`9 accepted`, `1 wrong_answer`, `isSimulated: false`, `executionMode: "piston"`); forfeited 100-pt player ranked `#8` below active 0-pt player `#7`; tied 0-pt players in 4P shared rank `#3`.                                                                                                                                         |
| Repeated matches in the same room + cross-match draft isolation + `all_solved`       | **PASS** | Match 1 completed via genuine `all_solved` with identical immutable standings for both players; host returned room to lobby and started Match 2 cleanly; Match 2 started with zero drafts from Match 1 while Match 1 immutable standings remained unchanged.                                                                                                                                                       |
| Worker outage -> durable queued-job recovery                                         | **PASS** | Submission sent while `@outcode/worker` was stopped stayed durably `queued`; after worker restart it claimed and graded `accepted` on genuine Piston in `1,285 ms`.                                                                                                                                                                                                                                                |
| Mid-flight worker crash -> expired lease reclamation                                 | **PASS** | C++ Piston job intercepted mid-flight while `running` and worker killed with `SIGKILL`; restarted worker reclaimed the expired lease (`attemptCount = 2`), graded `accepted` on Piston in `9,177 ms`, and produced exact `300 pts` (`100 + 200`) with zero duplicate scoring.                                                                                                                                      |
| Realtime outage -> HTTP fallback polling -> automatic reconnection                   | **PASS** | `createMatchRealtimeController` detected `@outcode/realtime` `SIGKILL` in `113 ms` (`state="reconnecting"`), automatically received a genuine Piston standings update (`totalScore: 100`) via HTTP fallback polling while realtime was offline, fetched a fresh single-use ticket and returned to `"live"` in `1,722 ms` after restart, and received the next live Socket.IO standings update (`totalScore: 300`). |

### Observed Performance & Resource Measurements (`WORKER_MAX_CONCURRENCY=1`)

- **Queue wait latency (10-submission simultaneous burst across 8P + 4P):** min `34 ms`, median `1,685 ms`, p95 `8,488 ms`, max `8,736 ms`.
- **Genuine Piston grading latency (8 test cases per submission, mixed py/cpp/js):** min `259 ms`, median `357 ms`, p95 `2,902 ms`, max `3,190 ms`.
- **Socket.IO standings propagation latency (`pg_notify` -> `match:changed`):** min `5 ms`, median `8 ms`, p95 `9 ms`, max `12 ms`.
- **Sandbox VM memory (`outcode-sandbox`, 1.9 GiB allocation):** `451.7 MiB` before -> `490.3 MiB` after (`< 26%` utilization).
- **Concurrency conclusion:** `WORKER_MAX_CONCURRENCY=1` handled a 10-player simultaneous burst with `< 9 s` worst-case queue wait and `< 26%` VM RAM usage. Increasing worker concurrency is unnecessary for Outcode's personal-project MVP scope.

---

## 5. Gameplay Polish & Multi-Viewport Browser Verification

Live Match Arena browser audits were executed at **`1440x900`**, **`1024x768`**, **`768x1024`**, **`375x812`**, and **`320x640`** in both Cherry Protocol dark and light themes (`0` console errors, `0` failed HTTP `>= 400` requests).

### Confirmed Defects Found & Fixed

1. **Global `header` / `nav` CSS leakage into Match Arena (`apps/web/src/styles/arena.css`):** `globals.css` applied `header { height: var(--nav-height); }` (`80px` desktop / `64px` mobile) and `nav { gap: clamp(24px, 3vw, 48px); }` to `.arena-header` and `.arena-mobile-tabs`, causing header overlap at `320px`/`375px` and clipping `"Standings"` horizontally at `320px`. Fixed by overriding `height: auto; min-height: 46px; position: relative; flex-wrap: wrap;` on `.arena-header`, replacing `<nav>` with `<div role="tablist">` (`gap: 0`), and tightening mobile button padding.
2. **Missing ARIA tab semantics on mobile arena switcher (`apps/web/src/components/matches/match-arena.tsx`):** Added `role="tablist"`, `role="tab"`, and `aria-selected` across all 4 mobile arena tabs (`Problem`, `Code`, `Results`, `Standings`).
3. **Desktop output-collapse button exposed on mobile Results tab (`apps/web/src/components/matches/match-problem-editor.tsx`):** Added `arena-desktop-only` to the collapse button and kept `.arena-output-body` visible on `< 1024px` Results view so mobile users cannot collapse the pane into blank space.
4. **Narrow-viewport Settings popover alignment (`apps/web/src/styles/arena.css`):** Anchored `.arena-settings-popover` to `left: 0; right: auto; max-width: calc(100vw - 16px)` at `<= 640px`, keeping it cleanly within `[8px, 238px]` on both `320px` and `375px`.
5. **1024px Live Standings card readability (`apps/web/src/styles/arena.css`):** Enforced `minmax(244px, var(--arena-right-pct, 22%))` on the right pane, allowed `.arena-standing-meta` to wrap cleanly, shrunk `.arena-standing-top .avatar` to `28px`, and hid `.avatar` at `1024px–1200px` so usernames and `00:00` / `0/600` render cleanly with zero horizontal scrollbar.
6. **Safe `**bold**` inline markdown rendering (`apps/web/src/lib/execution/workbench-state.ts`, `problem-statement.tsx`):** Added safe `{ type: "strong" }` tokenization outside backtick code spans (zero `dangerouslySetInnerHTML`) so bold emphasis in problem statements renders cleanly without raw `**` asterisks.

---

## 6. Focused Competitive Integrity Review

| Integrity Area                           | Status       | Verification Basis                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server-authoritative deadlines & scoring | **VERIFIED** | `resolveAuthoritativeTxNow` queries PostgreSQL `clock_timestamp()` after row locks (`FOR NO KEY UPDATE`) so lock-delayed transactions cannot backdate past `endsAt`; pure `@outcode/realtime-contracts/scoring` computes all ranks/penalties strictly server-side from `Submission.createdAt`.                                                                                                    |
| Duplicate & unauthorized submissions     | **VERIFIED** | `POST /api/submissions` enforces allowed `Origin`, authenticated session + profile, per-user rate limits, `clientRequestId` idempotency (`409` on payload mismatch), atomic per-user concurrency (`1` active submit / `1` active run), global queue advisory lock, and active participant authorization (`403` for non-participants/forfeited players).                                           |
| Pinned problem revisions                 | **VERIFIED** | `MatchProblem` pins `problemRevisionId` with composite FK `(problemRevisionId, problemId) -> problem_revision(id, problemId) ON DELETE RESTRICT`; competitive submissions pin to `MatchProblem.problemRevisionId` regardless of later catalog edits.                                                                                                                                              |
| Hidden-test confidentiality              | **VERIFIED** | SQL-level `where: { isHidden: false }` filtering on problem reads and submission detail reads; `SubmissionCaseResult` SQL `CHECK` forbids storing hidden `stdout`/`stderr`; `sanitizeSubmissionMetrics` suppresses hidden-derived `runtimeMs`/`memoryKb` on all `submit` rows (including `accepted`); countdown snapshots strip problem slugs/titles/statements/starters.                         |
| Match & room isolation                   | **VERIFIED** | Non-participants receive `403` on match snapshots, standings, match drafts, and competitive submissions; Socket.IO room events emit strictly to `room:<code>` and submission events strictly to `user:<userId>`; cross-match drafts are isolated by `scopeKey = "match:<matchId>"`.                                                                                                               |
| Immutable final standings                | **VERIFIED** | PostgreSQL `CHECK` constraint requires non-null `finalStandings` for `completed` matches; PostgreSQL trigger `match_final_standings_immutable_trigger` blocks any post-completion `UPDATE` to `finalStandings`; late worker completions after `finalization_grace_expired` or `all_solved` never alter results.                                                                                   |
| Infrastructure failure penalty fairness  | **VERIFIED** | `computeCodeRushStandings` excludes `kind !== "submit"`, `verdict === "internal_error"`, non-completed/failed/cancelled jobs, and simulated/mock results from both scores and penalties.                                                                                                                                                                                                          |
| Sandbox & execution safeguards           | **VERIFIED** | `EXECUTION_ENGINE=disabled` and `EXECUTION_PUBLIC_ENABLED=false` remain defaults; competitive starts fail closed on `disabled`, `mock`, or `EXECUTION_PUBLIC_ENABLED=true`; local VM Piston stays isolated (`internal: true` network, `ioi/isolate v2.7`, `128 MiB` auth proxy, concurrency `1`). Outcode does not include invasive anti-cheat surveillance and does not claim to be cheat-proof. |

---

## 7. Teardown, Environment & Quality Gate Summary

- **Automated regression suite (`outcode_test`, `node --test --test-concurrency=1`, 34 files):** **`149 / 149` PASS**, `0` FAIL (`2` opt-in live sandbox probes skipped when `outcode-sandbox` is stopped).
- **Static & build gates:** `pnpm format:check` PASS, `pnpm lint` (`--max-warnings 0` across `@outcode/web`, `@outcode/realtime`, `@outcode/worker`) PASS, `prisma validate` PASS, `pnpm typecheck` (all 4 packages) PASS, production builds (`@outcode/realtime-contracts`, `@outcode/realtime`, `@outcode/worker`, `@outcode/web`) PASS, `git diff --check` PASS.
- **5-viewport × 2-theme browser audit (`1440px`, `1024px`, `768px`, `375px`, `320px`, dark & light):** **`5 / 5` PASS** after fixes (`0` console errors, `0` failed HTTP `>= 400` requests, zero overflow/clipping).
- **Disposable data & temporary credentials:** All disposable `outcode_test` accounts, rooms, matches, drafts, submissions, and jobs removed; temporary SSH key `# outcode-p07c-temp` revoked from `outcode-sandbox`; local scratch keys deleted; temporary services stopped; `outcode-sandbox` Multipass VM stopped (`State: Stopped`).
- **Development database verified & seeded:** `127.0.0.1:5432/outcode` applied all `9` migrations and ran `pnpm db:seed` twice idempotently (`105 -> 119` problems, `1 -> 15` Hard, `768 -> 880` active test cases, `73` CC101 untouched, `117 -> 131` revisions, `2` users, `11` rooms, `1` draft, `0` submissions preserved; second seed created `0` records).
- **Execution defaults verified:** `EXECUTION_ENGINE` unset (`disabled`), `EXECUTION_PUBLIC_ENABLED` unset (`false`).

---

## 8. Remaining Limitations & Known Scope Boundaries

1. **Local-only opt-in execution:** Real execution remains disabled by default and requires manually starting the local Multipass VM sandbox (`infra/sandbox/`). Public execution (`EXECUTION_PUBLIC_ENABLED=true`) remains blocked until a dedicated remote production sandbox host passes an independent production security review.
2. **Single-mode competitive scope:** Only **Code Rush** (`rush`) is playable in `v0.7.0`. Bug Hunt, Code Relay, Blind Code, Output Oracle, Pixel Perfect, match history/replays, and persistent ELO/rankings remain planned for Phases 08–12.
3. **Process-local rate limiting & presence:** Rate limiters, ticket replay guards, and Socket.IO presence state remain in-memory for single-instance personal/portfolio deployment.
4. **No invasive anti-cheat:** Outcode enforces server-authoritative deadlines, grading, isolation, and immutable standings, without browser surveillance or proctoring; it does not claim to prevent external collaboration or off-platform assistance.

---

## 9. Draft Release Notes — Outcode `v0.7.0`

### Outcode `v0.7.0` — Competitive Match Engine & Code Rush

#### Highlights

- **Playable Code Rush Competitive Matches:** Launch 2–8 player free-for-all Code Rush matches directly from private multiplayer rooms with a synchronized 5-second locked countdown, 15-minute server-authoritative match clock, 3 shared problems (Easy `100` / Medium `200` / Hard `300`, max `600` pts), `+60s` wrong-submission penalty time, early `all_solved` completion, and PostgreSQL trigger-enforced immutable final standings.
- **Fullscreen Responsive Match Arena (`/matches/[id]`):** Resizable 3-pane desktop arena (`Problem` | `Monaco Editor` + `Run`/`Submit`/`Results`/`History` | `Live Standings` with collapsible scoring rules) and 4-tab responsive mobile layout (`320px`–`1440px`) in Cherry Protocol dark and light themes, reusing independent per-match/problem/language durable drafts and visual diagnostics/output diffs.
- **Expanded 119-Problem Competitive Catalog:** Added 14 original tri-language (`C++`, `Python 3`, `JavaScript`) Hard problems across 7 competitive categories (Graph traversal, Shortest paths, Dynamic programming, Greedy algorithms, Trees & heaps, Backtracking, and Advanced arrays & strings), expanding the Code Rush Hard pool from `1` to `15` (`880` active test cases total) while keeping all 73 BatStateU CC101 problems untouched.
- **Hardened Realtime & Worker Reliability:** Verified post-lock PostgreSQL `clock_timestamp()` deadline enforcement, anti-abuse countdown-only host cancellation, disconnect vs. explicit forfeiture separation, simultaneous 2P/4P/8P matches, worker crash/lease-reclamation recovery, and automatic HTTP fallback polling + reconnection during realtime outages.

#### Upgrade Notes (Local Development)

1. Apply the two additive Phase 07 migrations: `pnpm db:migrate`
2. Regenerate Prisma Client: `pnpm db:generate`
3. Seed the 14 new tri-language Hard problems non-destructively: `pnpm db:seed`
4. Real code execution remains **disabled by default** (`EXECUTION_ENGINE=disabled`, `EXECUTION_PUBLIC_ENABLED=false`). To run live Code Rush matches locally, start the opt-in local VM sandbox (`infra/sandbox/README.md`) and run `@outcode/worker` alongside `@outcode/web` and `@outcode/realtime`.
