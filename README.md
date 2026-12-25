# outcode

**Code together. Compete better.**

outcode is a multiplayer programming arena in development for students, friends and programming clubs.

## Phase 01 — Foundation and landing page

Phase 01 includes a responsive landing page with the Cherry Protocol identity, dark and light themes, an 18-second scripted Code Rush match, six mode previews, FAQs and room preview dialogs.

Room settings and code formatting run locally. The match preview uses fictional players. The site starts in dark mode and saves the selected theme in browser storage.

## Phase 02 — Authentication and player profiles

Choose Create Account in the landing page header or hero to register with an email and password, then choose a unique username, display name, avatar, and preferred programming language to access a private dashboard. Profiles are editable and persisted in PostgreSQL. The auth session persists across reloads and ends when you sign out or it expires.

Choose Cherry Bot, Pixel Fox, initials, or a custom JPEG, PNG or WebP image up to 5 MB. Custom images are previewed before saving and re-encoded as 256 × 256 WebP images with centered cropping and metadata removed. Animated images and images over 8,192 pixels per side or 32 megapixels are rejected. Skill classification starts at Unranked and is assigned by the server. Existing self-reported experience values migrate to Unranked. First Commit is an optional placement assessment that assigns a provisional skill classification.

Authentication is restricted to loopback development until email verification and password recovery are implemented. Multiplayer and game execution remain previews.

New passwords must be 15–128 characters, match their confirmation, avoid account information available during registration, and pass local guessability and breached-password checks. The strength meter uses zxcvbn-ts. Better Auth checks Have I Been Pwned using a five-character hash prefix, so registration requires an internet connection and fails safely if the service is unavailable. Successful registration directs players to sign in separately. Private loopback development shows an inline error for duplicate email addresses. Production builds retain Better Auth's enumeration-resistant signup responses. Existing passwords continue to work at login. Usernames are chosen later during onboarding; password changes and recovery are still unavailable.

## Phase 03A — Player dashboard

The private dashboard shows your saved avatar, display name, username, preferred language and skill classification, with access to profile editing, theme switching and sign-out. First Commit links to its assessment interface. The six game modes are labeled Coming Soon. Statistics and recent activity remain empty until gameplay and verified results are available.

## Phase 03B — First Commit

The optional assessment is available from the dashboard. Work through 10 questions sampled from a 20-question bank and review your answers. See [First Commit](docs/first-commit.md) for educational references, bank design, validation and limitations.

## Phase 03C — First Commit scoring and database integration

Complete and submit all 10 answers once. The server checks the authorized attempt, calculates weighted scores and saves the result together with your provisional classification. The dashboard shows the saved classification and links to your results. Start incomplete assessments again with the same question set; unfinished answers are held in the browser for the current visit. Competitive ranking remains a future feature.

For existing local databases, start PostgreSQL and run `pnpm db:migrate` then `pnpm db:generate`. The additive migration preserves accounts and profile data. See [First Commit testing](docs/first-commit.md#development-checks) for verification.

## Phase 04 — Private multiplayer rooms

Signed-in players with completed profiles can access the centralized `/rooms` hub from `/dashboard` or the account navigation to create private lobbies (optional room name, game mode, and 2–8 player capacity) or look up six-character invite codes (`XXX-XXX`) to preview room metadata before explicitly joining. Visiting `/rooms/[code]` shows a safe join confirmation card without exposing player rosters for non-members, and an interactive lobby for members with copyable room codes/invite links, non-host readiness toggles, host-only room settings, confirmed kick/transfer-host/close-room controls, room-scoped custom avatars, match start eligibility, a **Match staged** view with host **Return to lobby** support, and automatic ~2.5-second lobby synchronization that pauses in inactive tabs and preserves unsaved host edits.

## Phase 05 — Real-time multiplayer infrastructure

Phase 05 adds live Socket.IO synchronization, multi-tab player presence, server-clock alignment, and resilient HTTP polling fallback across three workspace packages:

- **`packages/realtime-contracts`** defines shared Zod-validated event, presence, bridge-health, clock-sync, session-revocation, and single-use HMAC ticket contracts.
- **`apps/realtime`** runs a lightweight standalone Socket.IO server (default loopback `http://127.0.0.1:4001`, health endpoint `GET /health`) with exact origin checks, single-use ticket and fail-closed replay protection, active PostgreSQL session and room-membership verification, bounded periodic authorization revalidation, per-user/per-IP connection limits, multi-tab presence with independent `presenceSeq` and reconnect grace periods, RTT-compensated `clock:sync`, and a dedicated PostgreSQL `LISTEN/NOTIFY` bridge (`outcode_room_events` and `outcode_session_events`).
- **`apps/web`** increments monotonic `Room.version` inside PostgreSQL transactions with transactional `pg_notify` delivery, mints short-lived (30-second) tickets at `POST /api/realtime/token`, emits `session_revoked` notifications on sign-out, and integrates `useRoomRealtime` into `/rooms/[code]` with subscribe-before-snapshot reconciliation, coalesced non-overlapping snapshot fetches, live connection and presence indicators (`Online`, `Reconnecting`, `Offline`, `Presence unknown`), a server-clock-aligned staged timer, a 30-second healthy reconciliation heartbeat, and automatic fallback to 2.5-second HTTP polling whenever either Socket.IO or the PostgreSQL notification bridge becomes unhealthy.

Live gameplay and code execution remain planned for Phase 06 and beyond.

## Phase 06A–06E — Problem domain, execution worker, Monaco workbench, durable drafts, visual debugging, and isolated local Piston sandbox

Phase 06A adds the strictly additive PostgreSQL schema for versioned coding problems, immutable revisions, public/hidden test cases, scoped drafts, idempotent submissions, lease-fenced execution jobs, and integrity events (`20261224203000_phase_06a_execution_domain`), along with curated starter problems, an idempotent `pnpm db:seed` command, and a server-only `ExecutionEngine` adapter interface.

Phase 06B adds the standalone lightweight `@outcode/worker` package (`apps/worker`, started via `pnpm dev:worker` / `pnpm start:worker`) implementing a PostgreSQL-backed durable execution queue (`FOR UPDATE SKIP LOCKED`, unique lease fencing, heartbeat renewal, bounded retries, dead-letter recovery, graceful shutdown, and bounded retention cleanup), authenticated submission APIs (`POST /api/submissions`, `GET /api/submissions`, `GET /api/submissions/[id]`) with atomic per-user concurrency, global queue backpressure, idempotency conflict detection, and SQL-level hidden-test redaction, plus authenticated user-scoped realtime submission notifications (`scope: "user"` tickets on `POST /api/realtime/token` and `user:<userId>` isolation in `@outcode/realtime`) with automatic HTTP fallback.

Phase 06C–06D.1 add the authenticated `/practice` curriculum library and dedicated fullscreen `/practice/[slug]` coding workspace. Backed by strictly additive PostgreSQL curriculum tables (`20261224230000_phase_06c_curriculum_library`), the library organizes **105** reference-solver-verified original problems (**768** active test cases) across five learning tracks — upcoming **CC100 Web Fundamentals** (Web Playground planned), **CC101 Programming Fundamentals** (**73** problems across the exact 8-lesson BatStateU CodeChum C++ sequence: `8/9/6/5/9/12/12/12`, defaulting to C++), **CC102 Advanced Computer Programming** (12 primary, supporting C++ and Python preparation), **CC103 Data Structures and Algorithms** (16, incorporating the 4 foundational problems), and **Explore** (4 primary plus cross-track placements) — with a compact contextual Lesson/Topic filter toolbar, collapsible curriculum overview and progress indicators, optional prerequisite recommendations without content locks, search/filtering, and honest distinction between genuine `Solved` and mock `Simulated pass` statuses. Selecting a problem opens a dedicated `100dvh` fullscreen coding workspace (omitting global site navigation, requesting native browser fullscreen on user click with automatic `100dvh` fallback and an `autoFullscreen` preference toggle) featuring a compact header, resizable 35%/65% split, collapsible Description and Results panels, a dedicated Objectives tab, consolidated Settings menu, separate Editor Focus Mode, and lazy-loaded selective Monaco Editor bundles (`cpp`, `python`, `javascript`) in Cherry Protocol dark/light themes. See [Curriculum Practice Library](docs/curriculum.md) for curriculum details and problem taxonomy.

Phase 06D adds durable local + PostgreSQL code drafts (`GET / PUT / DELETE /api/drafts` reusing the existing `CodeDraft` schema with zero new migrations), debounced autosaving, `Ctrl/Cmd+S` manual save, refresh and offline recovery, automatic reconnection sync, optimistic `revision` concurrency checks with non-destructive multi-tab conflict resolution, accessible save-state indicators, shared-browser local-draft privacy cleanup on account switch and sign-out, safe reset and match-scope authorization, Monaco inline diagnostic markers with clickable error jumps for GCC/C++, Python, and JavaScript, line-by-line expected-vs-actual output diffs with whitespace visualization for public test cases, and read-only immutable submitted code snapshots with copy and confirmed load-into-editor support.

Phase 06E adds an opt-in, zero-cost isolated local Linux VM execution sandbox (`infra/sandbox/`) built on pinned `ubuntu:24.04@sha256:541f4bc68...`, official `ioi/isolate v2.7` (cgroup v2 `cg-oom-killed:1`), locked Piston (`de2b365a`), security-maintained runtimes (`g++ 13.3.0`, `python3 3.12.3`, `Node.js 24.24.0` LTS), an `internal: true` Docker network, and a non-root `read_only: true` timing-safe Bearer auth proxy (`128 MiB` cap, concurrency `1`), integrated via `apps/worker/src/engines/piston.ts`. Local non-destructive security acceptance (`12 / 12` probes) and full curriculum execution (`311 / 311` problem-language pairs, `2,276 / 2,276` active test-case executions, `311 / 311` starter templates) passed on `outcode_test`. See [Sandbox README](infra/sandbox/README.md) and [Phase 06E Closure Report](docs/reports/phase-06e-closure-report.md).

## Phase 07 — Code Rush competitive gameplay (07A–07D)

Phase 07 delivers end-to-end competitive **Code Rush** matches through Outcode's existing private multiplayer rooms, durable PostgreSQL execution queue, standalone Socket.IO realtime server, and opt-in local Piston sandbox:

- **Match foundation & anti-abuse lifecycle (07A):** Additive PostgreSQL schema (`Match`, `MatchParticipant`, `MatchProblem`, `Submission.matchId`) with at most one non-terminal match per room, configurable server-owned Code Rush defaults (2–8 players, 15 minutes, 5-second synchronized countdown, 60-second post-deadline finalization grace window, Easy/Medium/Hard shared problems), post-lock PostgreSQL `clock_timestamp()` deadline enforcement, pinned problem revisions, countdown problem confidentiality, host cancellation restricted strictly to countdown, and clear separation between temporary socket disconnects and explicit forfeiture.
- **Deterministic scoring & immutable standings (07B):** Shared `@outcode/realtime-contracts/scoring` engine (`100` / `200` / `300` pts, max `600`, `+60s` penalty per failed graded attempt preceding first genuine accepted submission; Run Code, `internal_error`, cancelled jobs, and simulated results excluded), shared ranks on exact ties, forfeited players ranked below active players, early `all_solved` completion, and PostgreSQL trigger-enforced immutable `Match.finalStandings`.
- **Fullscreen competitive Match Arena (07C):** Host Start Match integration in `/rooms/[code]` with automatic participant transition to `/matches/[id]`, locked countdown overlay, resizable 3-pane desktop arena (`Problem` | `Monaco Editor` + `Run`/`Submit`/`Results`/`History` | `Live Standings` with collapsible rules popover) and 4-tab responsive mobile layout (`320px`–`1440px`, dark and light Cherry Protocol themes), independent match drafts, and official immutable post-match results with Return to lobby.
- **Competitive catalog expansion & release readiness (07D):** Expands the curated problem catalog from `105` to **119** problems (**880** active test cases) by adding **14** original tri-language Hard problems across 7 competitive categories (bringing the tri-language Hard pool from `1` to **15** while preserving all `73` CC101 problems and existing revisions untouched). Verified via genuine Piston execution across all `42 / 42` new problem-language reference solutions (`336 / 336` test cases) and `42 / 42` starters, simultaneous 2-, 4-, and 8-player live matches, worker crash/lease-reclamation recovery, realtime outage HTTP-fallback/reconnection, and multi-viewport browser audits. See [Phase 07 Closure Report](docs/reports/phase-07-closure-report.md).

Real code execution remains **disabled by default** (`EXECUTION_ENGINE=disabled`, `EXECUTION_PUBLIC_ENABLED=false`), and public execution stays strictly disabled until a dedicated remote production host passes a separate production security review.

## Local development

Use Node.js 22.13+ within the 22.x release line or Node.js 24+, pnpm 11.25.0 and Docker with Compose. From this directory, install the dependencies and copy the environment template.

```sh
pnpm install
cp apps/web/.env.example apps/web/.env
```

In PowerShell, `cp` is an alias for `Copy-Item`. Edit `apps/web/.env` and choose a local database password for `POSTGRES_PASSWORD` and the matching password in `DATABASE_URL`. Use a URL-safe password or percent-encode it in the URL. Generate two separate 64-character secrets (one for `BETTER_AUTH_SECRET` and one for `REALTIME_TOKEN_SECRET`) using the following command:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Optional realtime configuration in `apps/web/.env`:

- `NEXT_PUBLIC_REALTIME_URL` — browser realtime server URL (defaults to `http://127.0.0.1:4001`).
- `REALTIME_HOST` / `REALTIME_PORT` — bind host and port for `@outcode/realtime` (defaults to `127.0.0.1` and `4001`).
- `REALTIME_ALLOWED_ORIGINS` — optional comma-separated deployment origins allowed alongside loopback defaults derived from `BETTER_AUTH_URL`.

Start PostgreSQL, apply migrations, and launch both the web app and realtime server together:

```sh
docker compose --env-file apps/web/.env up -d --wait
pnpm db:migrate
pnpm dev
```

You can also run `pnpm dev:web` and `pnpm dev:realtime` in separate terminals, or run a production build with `pnpm build` followed by `pnpm start`. If `@outcode/realtime` is stopped or `REALTIME_TOKEN_SECRET` is omitted, rooms automatically continue synchronizing over 2.5-second HTTP polling with presence marked unknown.

Open [127.0.0.1:3000](http://127.0.0.1:3000) or [localhost:3000](http://localhost:3000). Authentication accepts loopback hostnames using the same protocol and port as `BETTER_AUTH_URL`. Stay on one address during a session, since each hostname has its own cookies. Never publish your `.env` or expose this phase on a public host. The database is bound to loopback and its named volume preserves profiles between restarts. Stop it with `docker compose --env-file apps/web/.env down`.

When updating an existing Phase 02 database, run `pnpm install` and `pnpm db:migrate` before restarting the app. The avatar directory `apps/web/storage/avatars` is created on first upload and ignored by Git. Set `OUTCODE_AVATAR_DIR` in `apps/web/.env` to use an alternate writable directory, preferably outside the repository. Back up that directory alongside PostgreSQL if you want to preserve uploaded avatars.

If pnpm is unavailable, use `npx pnpm@11.25.0` in its place. In Windows PowerShell, use `npx.cmd` if script execution is restricted.

| Root command          | Purpose                                                            |
| --------------------- | ------------------------------------------------------------------ |
| `pnpm dev`            | Build contracts and start Next.js + realtime server in parallel    |
| `pnpm dev:web`        | Start Next.js web app only in development                          |
| `pnpm dev:realtime`   | Start standalone Socket.IO realtime server only in development     |
| `pnpm dev:worker`     | Start standalone execution worker only in development              |
| `pnpm lint`           | Run ESLint with zero warnings allowed across web, realtime, worker |
| `pnpm typecheck`      | Run strict TypeScript checks across all workspace packages         |
| `pnpm format`         | Format source and documentation with Prettier                      |
| `pnpm format:check`   | Check formatting without writing files                             |
| `pnpm build`          | Build contracts, realtime server, worker, and Next.js bundle       |
| `pnpm start`          | Start both production Next.js and realtime servers in parallel     |
| `pnpm start:web`      | Serve the production Next.js web build only                        |
| `pnpm start:realtime` | Serve the compiled production realtime server only                 |
| `pnpm start:worker`   | Run the compiled production execution worker only                  |
| `pnpm db:generate`    | Generate the Prisma client                                         |
| `pnpm db:migrate`     | Apply checked-in database migrations                               |
| `pnpm db:seed`        | Idempotently seed curated Phase 06 starter problems                |

## Stack and structure

Next.js App Router, React, strict TypeScript, Tailwind CSS, Motion for React, Lucide React, Fontsource variable fonts, Better Auth 1.7, Prisma 7, PostgreSQL 18, Socket.IO 4 and Zod 4. The Prisma CLI and client use matching versions. The pnpm workspace contains `@outcode/web`, `@outcode/realtime`, and `@outcode/realtime-contracts`.

| Path                          | Responsibility                                                     |
| ----------------------------- | ------------------------------------------------------------------ |
| `packages/realtime-contracts` | Shared Zod schemas, event maps, clock sync, and HMAC ticket utils  |
| `apps/realtime`               | Standalone Socket.IO server, PG LISTEN/NOTIFY bridge, and presence |
| `apps/worker`                 | Standalone durable execution queue worker, evaluator, and cleanup  |
| `infra/sandbox`               | Opt-in dedicated Linux VM Piston + isolate v2.7 sandbox blueprint  |
| `apps/web/public/branding`    | PNG logo, SVG marks and favicon                                    |
| `apps/web/src/app`            | Page composition, layout, metadata, API routes, and Server Actions |
| `apps/web/src/components`     | Shared UI, layout, landing, account, and multiplayer room views    |
| `apps/web/src/config`         | Typed mode catalog, FAQ, steps, rooms, and navigation              |
| `apps/web/src/hooks`          | Match preview clock and realtime room sync hook                    |
| `apps/web/src/styles`         | Theme, responsive layout and interaction styles                    |
| `apps/web/src/lib`            | Database client, auth, sessions, room services, and realtime sync  |
| `apps/web/prisma`             | Database schema and SQL migrations                                 |
| `docs`                        | Architecture, design system and phase plan                         |

## Roadmap

Planned features include private rooms, real-time matches, code execution, rankings and clubs. Email verification, password recovery, OAuth and advanced account management are future authentication improvements.

See the [roadmap](docs/roadmap.md), [architecture](docs/architecture.md) and [design system](docs/design-system.md).
