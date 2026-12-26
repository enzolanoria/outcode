# Outcode Hybrid Playable Beta Deployment Blueprint (Strict ₱0 Budget)

**Status** — Phases 3A, 1, 2 and 3B verified locally. [Phase 4 manual checklist](phase-4.md) awaits approval at 4A. No live acceptance is claimed.\
**Architecture Model:** **Hybrid Cloud Online Practice (Vercel Hobby)** + **Local LAN Competitive Multiplayer (Your PC + Multipass Piston VM)** backed by a **Shared Supabase Free Database & Private Storage**\
**Recurring Cost:** **₱0.00/month** — zero credit cards, zero Oracle Cloud, zero Render, zero paid services, zero temporary trials, and zero public exposure of your personal computer.

---

## 1. Architectural Overview & Revised Implementation Order

Following the revised de-risking order, **Phase 3A (Browser C++17 Execution POC)** was executed first in an isolated, reversible directory (`experiments/phase-3a-browser-cpp-poc/`) against **all 73 CC101 problems** using **only public test cases** (`163` cases, `0` hidden tests). All 73 problems passed in real Google Chrome with a **CONDITIONAL GO** verdict (§2).

### Implementation Order (Revised)

1. **Phase 3A — Browser C++17 Execution POC & GO/NO-GO Gate:** **COMPLETED (CONDITIONAL GO)** — retained in `experiments/phase-3a-browser-cpp-poc/` with generated artifacts/dependencies excluded via `.gitignore` (§2).
2. **Phase 1 — Shared Supabase Foundation, Private Avatar Storage, Least-Privilege Roles & DB Integrity Constraints:** **IMPLEMENTED & VERIFIED LOCALLY** — see `infra/supabase/roles.sql`, `infra/supabase/README.md`, `apps/web/src/lib/avatar-storage.ts`, `apps/web/src/lib/db.ts`, `apps/web/src/lib/execution/browser-practice.ts`, and migration `20261226120000_phase_1_hybrid_supabase_foundation` (§4, §5).
3. **Phase 2 — Deployment Modes, Secure Zero-Password-HTTP LAN Auth & LAN Multiplayer Readiness:** `OUTCODE_DEPLOYMENT_MODE`, HTTPS-only password auth on Vercel + 60-second single-use LAN handoff code on LAN, dynamic runtime `REALTIME_PUBLIC_URL`, HTTP clipboard fallback, and `scripts/start-lan.ps1`.
4. **Phase 3B — Production Browser Practice Integration (C++, Python, JavaScript):** Host-cached `ArrayBuffer` transfer into a `connect-src 'none'` null-origin iframe for `@live-codes/clang-wasm` (C++), Pyodide (Python), and `fs`-shim Web Worker (JS), plus honest `Browser Checked (Public Tests)` UI badges.
5. **Phase 4 — Cloud Bootstrap, Security Gate & Acceptance Verification:** Supabase + Vercel Hobby setup, 12-probe Multipass VM verification, and Online Practice + 2–8 Player LAN acceptance tests.

### System Topology & Trust Boundaries

```mermaid
flowchart TB
    subgraph HomeUsers["Players at Home (Any Internet Connection)"]
        HomeBrowser["Browser on https://outcode.vercel.app<br/>Fetches & caches /clang/* (0 B on warm reload)"]
        ZeroNetFrame["Null-Origin Iframe (sandbox='allow-scripts', CSP connect-src 'none')<br/>+ Web Worker (transferred ArrayBuffers)<br/>C++17 (@live-codes/clang-wasm) · Python (Pyodide) · JS (fs shim)<br/>Public tests & custom input ONLY · Zero cookies/storage/network"]
        HomeBrowser -- "postMessage (ArrayBuffer transfer + code + public stdin)" --> ZeroNetFrame
    end

    subgraph Vercel["Vercel Hobby (Singapore sin1) · ₱0 · No Card"]
        WebOnline["@outcode/web (OUTCODE_DEPLOYMENT_MODE=online_practice)<br/>HTTPS-Only Password Auth · LAN Handoff Code Generator (/lan-connect)<br/>Profiles · Avatars · Drafts · Practice Library · First Commit<br/>POST /api/submissions & POST /api/matches FAIL CLOSED (503)"]
    end

    subgraph Supabase["Supabase Free (Singapore ap-southeast-1) · ₱0 · No Card"]
        SupaTx["Supavisor Transaction Pooler (:6543)"]
        SupaSess["Supavisor Session Pooler (:5432, IPv4 · LISTEN/NOTIFY)"]
        PG[("PostgreSQL (500 MB)<br/>user · account · session · lan_auth_handoff · player_profile · code_draft<br/>browser_practice_check (ISOLATED — zero FKs to competitive tables)<br/>submission · execution_job · match (SQL CHECK enforces server-only)")]
        Bucket[("Supabase Storage (1 GB)<br/>Private 'avatars' Bucket")]
        SupaTx --> PG
        SupaSess --> PG
    end

    subgraph LAN["Trusted Private Wi-Fi / Hotspot LAN (Zero Public Exposure)"]
        LanPlayers["2–8 LAN Players (Laptops / Phones)<br/>1. Generate 60s code on https://outcode.vercel.app/lan-connect<br/>2. Redeem code at https://LAN-HOST:3443/lan-login"]

        subgraph HostPC["Your Windows PC (Windows Firewall: Private/LocalSubnet TCP 3443 ONLY)"]
            WebLan["@outcode/web (OUTCODE_DEPLOYMENT_MODE=lan_multiplayer)<br/>127.0.0.1:3000 · Loads apps/web/.env.lan · Password login DISABLED"]
            RTLan["@outcode/realtime (Socket.IO 4)<br/>127.0.0.1:4001 · LISTEN bridge"]
            WorkerLan["@outcode/worker (concurrency=1)<br/>Zero listening ports · LISTEN outcode_execution_jobs"]
            Tunnel["SSH Loopback Tunnel<br/>127.0.0.1:2359 → VM 127.0.0.1:2001"]
        end

        subgraph MultipassVM["Multipass Ubuntu 24.04 VM (outcode-sandbox, Zero LAN Access)"]
            Proxy["auth-proxy (127.0.0.1:2001 · UID 10050 · read_only · Bearer SHA-256)"]
            Piston["piston + ioi/isolate v2.7 (Docker internal:true · zero internet)<br/>Zero DB/Auth/Realtime/Supabase secrets"]
            Proxy --> Piston
        end

        LanPlayers -- "HTTPS + WSS :3443" --> Caddy["Caddy TLS (DNS-01)"]
        Caddy -- "HTTP loopback :3000" --> WebLan
        Caddy -- "Socket.IO loopback :4001" --> RTLan
        WorkerLan -- "127.0.0.1:2359" --> Tunnel --> Proxy
    end

    HomeBrowser -- "HTTPS (TLS)" --> WebOnline
    WebOnline -- "PrismaPg (max=2)" --> SupaTx
    WebOnline -- "Service Role REST" --> Bucket

    WebLan -- "PrismaPg (max=6)" --> SupaTx
    WebLan -- "Service Role REST" --> Bucket
    RTLan -- "LISTEN + authz (max=4)" --> SupaSess
    WorkerLan -- "LISTEN + SKIP LOCKED (max=3)" --> SupaSess
```

---

## 2. Phase 3A Browser C++17 POC — Measured Results & GO/NO-GO Decision

**Toolchain Evaluated:** `@live-codes/clang-wasm@0.3.0` (Clang 22 + LLD + `memfs` + `wasi-libc` / full `libc++` sysroot + `@bjorn3/browser_wasi_shim`)\
**Test Environment:** Real headless Google Chrome (`chrome.exe --headless=new` via CDP), Windows 11 x64, 11th Gen Intel Core i5-1135G7 (8 logical cores), 15.79 GB RAM, Node v26.14.0.\
**Isolated POC Location:** `experiments/phase-3a-browser-cpp-poc/` (zero changes to `apps/*`, `packages/*`, root `package.json`, or `pnpm-lock.yaml`; completely removable with one directory delete).

### 2.1 CC101 Public Validation Results (Zero Hidden Tests Exposed)

| Metric                            | Measured Value                                                                                                                   | Target / Assessment                                                                                                      |
| :-------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------- |
| **CC101 Problems Passed**         | **`73 / 73` (`100%`)** across all 8 lessons (`8/8, 9/9, 6/6, 5/5, 9/9, 12/12, 12/12, 12/12`)                                     | **PASS** — full coverage of `<iostream>`, `<iomanip>`, `<cmath>`, `<cctype>`, `<string>`, `getline`, loops, 1D/2D arrays |
| **Public Test Cases Passed**      | **`163 / 163` (`100%`)** (`0` hidden test cases loaded or exposed)                                                               | **PASS**                                                                                                                 |
| **C++17 STL & `<bits/stdc++.h>`** | `<vector>`, `<algorithm>`, `<map>`, `<queue>` **PASSED** (`1,972 ms` compile); `#include <bits/stdc++.h>` **SUPPORTED (`true`)** | **PASS** — exceeds CC101 needs and supports CC102/CC103 practice                                                         |
| **Compiler Error Diagnostics**    | Clean Clang line/column output (`main.cpp:2:26: error: ...`), zero ANSI codes                                                    | **PASS** — matches Outcode's existing Monaco squiggly marker parser                                                      |
| **First Compile (Cold JIT)**      | **`4,902 – 5,985 ms`** (~5–6 s)                                                                                                  | Acceptable one-time warmup per session                                                                                   |
| **Warm Compiles (72 problems)**   | **min `1,228 ms` · median `1,544 ms` · p95 `2,416 ms` · max `3,039 ms`**                                                         | Good interactive solo practice latency                                                                                   |
| **Execution Time (163 cases)**    | **min `1 ms` · median `5 ms` · p95 `11 ms` · max `15 ms`**                                                                       | Near-instant execution                                                                                                   |

### 2.2 Download Size, Caching & Chrome Process Memory

| Metric                              | Measured Value                                                                                                                                                                                                              | Key Engineering Finding                                                                                                                                           |
| :---------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cold Download Size (Wire)**       | **`27.73 MiB` (`29,073,561 B`)** across 6 files (`clang.wasm.gz` 14.99 MiB, `lld.wasm.gz` 7.47 MiB, `sysroot.tar.gz` 5.15 MiB, `clang-wasm-toolchain.global.js` 71.6 KiB gzipped, `memfs.wasm.gz` 37.8 KiB, manifest 376 B) | Lazy-load strictly on first C++ Run/Check — never on `/`, `/dashboard`, `/rooms`, or `/matches`                                                                   |
| **Caching (Iframe-Direct Fetch)**   | **FAILED (`27.73 MiB` re-downloaded on reload)**                                                                                                                                                                            | **Important catch:** Chrome HTTP cache partitioning isolates opaque `null`-origin iframes across reloads                                                          |
| **Caching (Host-Fetch + Transfer)** | **PASSED — `0.00 MiB` (`0` HTTP requests) on warm reload** (`102 ms` disk cache read + `819 ms` WASM init = `1,030 ms` total)                                                                                               | **Mandatory architecture:** Host page fetches `/clang/*` with `cache: "force-cache"` and transfers `ArrayBuffer`s via `postMessage` into the `null`-origin iframe |
| **Chrome Total Working Set RAM**    | Empty tab: `499.1 MB` → After Clang init: **`969.4 MB`** (`+470 MB`) → After first compile: **`1,233.9 MB`** (`+735 MB` WS / `+646 MB` private; max single renderer/worker process **`514.1 MB`**)                          | Comfortable on **8 GB+ student laptops**; **too heavy for 4 GB devices / iOS Safari** without lazy loading + 5-min idle disposal + device warning                 |

### 2.3 Real-Chrome Sandbox Security & Resource Probes

| Probe                                           | Result         | Observed Evidence                                                                                                                                                 |
| :---------------------------------------------- | :------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Null-origin iframe isolation**                | **PASS**       | `window.origin === "null"` inside `<iframe sandbox="allow-scripts">`                                                                                              |
| **Cookie / Storage / Parent DOM isolation**     | **PASS**       | `document.cookie`, `localStorage`, `sessionStorage`, and `window.parent.document` all blocked (`SecurityError` / canary not readable)                             |
| **Zero-network CSP (`connect-src 'none'`)**     | **PASS**       | With host-transferred `ArrayBuffer`s, `connect-src 'none'` blocked **both** same-origin `/api/secret-probe` (`0` server hits) **and** external `https://1.1.1.1/` |
| **C++ WASI host filesystem isolation**          | **PASS**       | `std::ifstream("/etc/passwd")` and `C:\Windows\win.ini` both failed cleanly (`0 0`) inside virtual `memfs`                                                        |
| **Infinite loop timeout & recovery**            | **PASS**       | `while (true) {}` killed via `worker.terminate()` at **`3,006 ms`**; host UI stayed responsive; respawned worker compiled & ran next program (`42`) cleanly       |
| **Stack overflow recursion & recovery**         | **PASS**       | Infinite recursion terminated cleanly on timeout; worker recovered (`RECOVERED`)                                                                                  |
| **Stdout flood cap (`64 KiB`)**                 | **PASS**       | `5,000 × 64 B` output flood halted immediately at `64 KiB` (`outputOverflow: true`) without freezing tab                                                          |
| **Safe `postMessage` validation**               | **PASS**       | Unsolicited / wrong-`requestId` / non-object messages rejected (`rejectedSpoofCount: 2`)                                                                          |
| **Memory-allocation cap (`512 MiB` / `2 GiB`)** | **LIMITATION** | Default WASI memory allows allocations up to browser WASM ceiling (`ALLOC_OK` on lazy-paged `malloc`); **exact server-grade MLE cannot be enforced in browser**   |
| **C++ `try`/`catch` exceptions**                | **LIMITATION** | `@live-codes/clang-wasm` compiles with `-fno-exceptions` by default (standard WASI); none of Outcode's 73 CC101 or 119 catalog problems use C++ exceptions        |

### 2.4 Phase 3A Verdict: **CONDITIONAL GO**

- **GO** for browser-based **Online Practice** (C++17 via `@live-codes/clang-wasm`, Python via Pyodide, JavaScript via isolated `fs`-shim Web Worker) subject to four mandatory engineering conditions:
  1. Always use **host-side fetch (`cache: "force-cache"`) + `ArrayBuffer` transfer into a `connect-src 'none'` null-origin iframe** (guaranteeing `0 B` warm reloads and zero network inside the sandbox).
  2. Lazy-load Clang only on explicit C++ Run/Check, auto-dispose the worker after 5 minutes idle or route exit, and show a desktop/8 GB RAM recommendation notice when `navigator.deviceMemory <= 4`.
  3. Label browser results explicitly as **`Browser Evaluated · Public Tests Only`** (noting that hidden tests, exact MLE limits, and C++ exceptions require server-verified execution).
  4. Never allow browser execution results to write `Submission` or touch competitive match tables.

---

## 3. HTTPS-only LAN authentication

1. The player signs in online and creates a code at `/lan-connect`. The online host stores a keyed HMAC-SHA256 digest. The ten-character code expires after 60 seconds.
2. The player opens `https://<lan-host>:3443/lan-login` on trusted private Wi-Fi. Caddy terminates TLS and proxies only to loopback. Password login and registration are disabled in LAN mode.
3. The LAN server consumes a valid code atomically and issues a secure four-hour session with its own signing secret. A replay returns 401. Both hosts share the handoff pepper.
4. Keep all upstream services on loopback. If certificate validation fails, stop the test and correct DNS or TLS. Never fall back to a plain HTTP LAN login.

## 4. Database-Level Separation Between Browser Practice & Authoritative Competitive Records

Application checks alone are insufficient to protect competitive integrity. Separation is enforced **at the PostgreSQL schema and constraint level** in shared Supabase:

1. **Physically Separate Table (`browser_practice_check`):**
   - Columns: `id`, `userId` (`FK -> player_profile(userId) ON DELETE CASCADE`), `problemId` (`FK -> problem(id) ON DELETE RESTRICT`), `language` (`ExecutionLanguage`), `publicPassed` (`INT CHECK >= 0`), `publicTotal` (`INT CHECK > 0 AND publicPassed <= publicTotal`), `allPublicPassed` (`BOOLEAN`), `updatedAt` (`TIMESTAMP`), `UNIQUE(userId, problemId, language)`.
   - **Zero foreign keys or references** to `submission`, `execution_job`, `match`, or `match_participant`.
   - Competitive scoring ([scoring.ts](../../packages/realtime-contracts/src/scoring.ts)) never queries `browser_practice_check`.
2. **PostgreSQL `CHECK` Constraints on `submission`:**
   - Add an explicit SQL `CHECK` constraint enforcing that any competitive submission (`"matchId" IS NOT NULL`) MUST satisfy:
     - `COALESCE("evaluationConfig"->>'isSimulated', 'false') <> 'true'`
     - `COALESCE("evaluationConfig"->>'engineMode', '') IN ('piston', 'judge0')`
   - Plus a global `submission_engine_not_browser_check` rejecting `engineMode = 'browser'` on all `submission` rows. Any bug or tampered write attempting to store `engineMode = 'browser'` or `engineMode = 'mock'` on a competitive `Submission` is **rejected by PostgreSQL itself** (while legitimate match-arena `kind = 'run'` and `kind = 'submit'` Piston evaluations remain permitted and `scoring.ts` continues to score only `kind = 'submit'`).
3. **Immutable Standings Preserved:** Existing `match_completed_final_standings_check` and `match_final_standings_immutable_trigger` remain untouched.
4. **Separate Least-Privilege PostgreSQL Roles (`infra/supabase/roles.sql`, reversible via `infra/supabase/revoke-roles.sql`):**
   - **`outcode_online_practice`** (Vercel Hobby `DATABASE_URL` via Supavisor `:6543`): non-superuser, zero DDL, read/write **only** on auth (`user`, `session`, `account`, `verification`, `rate_limit`), profiles/placement (`player_profile`, `first_commit_attempt`), practice-only `code_draft` rows (enforced by PostgreSQL RLS `"matchId" IS NULL AND "scopeKey" = 'practice'`), `browser_practice_check`, and `visitor_*`; **read-only (`SELECT`)** on catalog tables and `submission` history with public case results. **Zero privileges** on rooms, matches, `execution_job` and `integrity_event`. PostgreSQL itself denies (`42501`) any attempt by Online Practice credentials to modify competitive submissions, matches, scores, standings, rooms, or match drafts.
   - **`outcode_lan_host`** (LAN Multiplayer Host `@outcode/web`, `@outcode/realtime`, `@outcode/worker`): non-superuser, zero DDL (cannot drop `match_final_standings_immutable_trigger` or `CHECK` constraints), full DML on runtime/competitive tables, and read-only (`SELECT`) on catalog tables and `browser_practice_check`.
   - Setup instructions, Supavisor `<role>.<project-ref>` connection string templates, and environment variables are documented in [`infra/supabase/README.md`](../../infra/supabase/README.md).
5. **Honest Progress Precedence in UI (`/practice`):**
   - `solved` (**Server Verified**) is derived strictly from `submission` (`kind = 'submit'`, `verdict = 'accepted'`, `isSimulated = false`).
   - `browser_checked` (**Browser Checked · Public Tests**) is derived strictly from `browser_practice_check` (`allPublicPassed = true`) and displayed separately (`X verified · Y browser-checked`) — never promoted to `Solved`.
6. **Local Development DB Completely Separate:** `apps/web/.env` remains pointed at local Docker Compose (`127.0.0.1:5432/outcode`), completely untouched by Supabase migrations or LAN sessions (`apps/web/.env.lan` is gitignored and loaded only by `scripts/start-lan.ps1`).

---

## 5. Provider Eligibility, Licensing & Sustainable ₱0 Hosting Limits

### 5.1 Hosting Providers (Verified 2026 Official Docs — Zero Credit Cards Required)

| Provider                                       | Eligibility & Terms                                                                                                        | Sustainable Free Limits                                                                                                                                                                      | Bandwidth / Capacity Math for Outcode                                                                                                                                                                                        | Billing & Inactivity Rules                                                                                                                                                |
| :--------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Vercel Hobby** (`sin1` Singapore)            | Strictly **personal, educational, non-commercial** projects (fits Outcode portfolio/learning beta; monetization forbidden) | 1M invocations/mo, 4 hrs Active CPU/mo, 360 GB-hrs memory/mo, **100 GB/mo Fast Data Transfer**, 10 GB Origin Transfer, 250 MB serverless bundle limit                                        | Static `/clang/*` assets (`27.73 MiB`, served from `public/clang/` outside serverless bundles!) allow **~3,600 cold first-time C++ downloads/month** within 100 GB Fast Data Transfer, and **`0 B`** on every cached reload! | **₱0 · No card.** Hard pause on limit (zero overages).                                                                                                                    |
| **Supabase Free** (`ap-southeast-1` Singapore) | General / Philippines eligible                                                                                             | **500 MB** Postgres storage, **1 GB** Private File Storage (`avatars`), **5 GB/mo egress**, ~60 Session Pooler (`:5432`, IPv4 + `LISTEN/NOTIFY`) & ~200 Transaction Pooler (`:6543`) clients | Seeded 119-problem DB ≈ `15 MB` (< 5% of 500 MB); 1,000 WebP avatars ≈ `20 MB` (< 3% of 1 GB); active 8-player LAN match uses **9 / 60** Session Pooler connections (`0` when idle)                                          | **₱0 · No card · Zero overages.** Pauses after **7 days** of zero DB activity (1-click dashboard restore; data kept 1 yr). No automatic backups → run periodic `pg_dump`. |
| **Host PC + Multipass VM** (LAN Only)          | Existing personal Windows PC on private Wi-Fi                                                                              | `2 vCPU / 2 GB RAM / 12 GB disk` on-demand Ubuntu 24.04 VM (`outcode-sandbox`), `concurrency = 1`                                                                                            | Verified in Phase 07D for 2/4/8-player Code Rush (peak VM RAM `490.3 MiB`; median Piston grading `357 ms`)                                                                                                                   | **₱0.** Keep VM stopped (`multipass stop outcode-sandbox`) when not hosting LAN matches.                                                                                  |

### 5.2 Open-Source Toolchain Licensing Audit

| Component                                                    | License                            | Commercial / Copyleft Impact                                                                                                                     | Attribution Requirement                        |
| :----------------------------------------------------------- | :--------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------- |
| **`@live-codes/clang-wasm`** (wrapper)                       | **MIT**                            | Permissive — zero copyleft                                                                                                                       | Keep license notice / `THIRD-PARTY-NOTICES.md` |
| **LLVM / Clang 22 / LLD / `memfs` / `wasi-libc` / `libc++`** | **Apache-2.0 with LLVM Exception** | Permissive — compiled user programs and host app are unencumbered                                                                                | Preserve notice header in bundle               |
| **`@bjorn3/browser_wasi_shim`**                              | **MIT / Apache-2.0**               | Permissive                                                                                                                                       | Preserve license notice                        |
| **Pyodide** (Phase 3B Python)                                | **MPL-2.0**                        | File-level weak copyleft only if modifying Pyodide's own source files; using unmodified Pyodide runtime in an app imposes no copyleft on Outcode | Preserve MPL-2.0 notice                        |
| **Piston API** (LAN VM)                                      | **MIT**                            | Permissive                                                                                                                                       | Existing Phase 06E setup                       |
| **`ioi/isolate v2.7`** (LAN VM)                              | **GPL-2.0**                        | Runs as an independent OS binary inside the separate Multipass VM container — does not link into or copyleft Outcode's web/worker code           | Existing Phase 06E setup                       |

---

## 6. Environment & Secret Segregation

| Environment                                       | Database Target                                    | Auth & Execution Mode                                                                                                  | Secrets Present                                                                                                                                                                                                            | Secrets Explicitly Excluded                                                               |
| :------------------------------------------------ | :------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------- |
| **`apps/web/.env`** _(Local Dev — Preserved)_     | Local Docker `127.0.0.1:5432/outcode`              | `local_dev`, `EXECUTION_ENGINE=disabled`, `AVATAR_STORAGE_DRIVER=local`                                                | Local dev secrets only                                                                                                                                                                                                     | All Supabase, Vercel, and LAN secrets                                                     |
| **Vercel Production Env** _(Online Practice)_     | Supabase `:6543` (`PG_POOL_MAX=2`)                 | `online_practice`, HTTPS-only password auth, browser execution enabled client-side, server `EXECUTION_ENGINE=disabled` | `DATABASE_URL` (`:6543`), `BETTER_AUTH_SECRET` (#1), `LAN_HANDOFF_PEPPER`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OUTCODE_OWNER_USER_ID`, `VISITOR_ANALYTICS_SALT`                                                  | `PISTON_URL`, `PISTON_AUTH_TOKEN`, `REALTIME_TOKEN_SECRET`, LAN `BETTER_AUTH_SECRET` (#2) |
| **`apps/web/.env.lan`** _(Gitignored on Host PC)_ | Supabase `:6543` (Web) + `:5432` (Realtime/Worker) | `lan_multiplayer`, password login disabled (handoff code only), `EXECUTION_ENGINE=piston` (LAN gate)                   | `DATABASE_URL`, `LAN_SESSION_DATABASE_URL`, `BETTER_AUTH_SECRET` (#2), `LAN_HANDOFF_PEPPER`, `REALTIME_TOKEN_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PISTON_URL=http://127.0.0.1:2359`, `PISTON_AUTH_TOKEN` | Vercel `BETTER_AUTH_SECRET` (#1)                                                          |
| **Multipass VM `/opt/outcode-sandbox/.env`**      | None                                               | Isolated Piston + `ioi/isolate v2.7`                                                                                   | `PISTON_AUTH_TOKEN` **only** (`0600`)                                                                                                                                                                                      | Every DB, Auth, Realtime, Handoff, and Storage secret                                     |

---

## 7. Detailed Implementation Scope (Phases 1 → 4)

### Phase 1 — Shared Supabase Foundation, Private Storage, Least-Privilege Roles & DB Constraints _(Completed Locally)_

- Updated `apps/web/src/lib/db.ts` (`resolvePgPoolMax`: `2` on Vercel, `10` locally, `PG_POOL_MAX` clamped `1..20`) and `apps/web/prisma7.config.ts` (`DIRECT_URL || DATABASE_URL`).
- Updated `apps/web/src/lib/avatar-storage.ts` to support `AVATAR_STORAGE_DRIVER=local|supabase` using native `fetch` against Supabase Private Storage (`avatars` bucket, `redirect: "error"`, 512 KiB / WebP validation, failing closed on Vercel production if local disk is selected), keeping existing Sharp 256×256 WebP encoding and server-authorized streaming routes unchanged.
- Added additive reversible migration `20261226120000_phase_1_hybrid_supabase_foundation` creating `browser_practice_check` (zero FKs to competitive tables + count/language `CHECK` constraints), Better Auth `rate_limit` table, and `submission` SQL `CHECK` constraints rejecting `engineMode = 'browser'` everywhere and rejecting non-authoritative or simulated evaluations on `matchId IS NOT NULL`.
- Added `apps/web/src/lib/execution/browser-practice.ts` (server-side validation deriving `publicTotal` authoritatively from PostgreSQL `isHidden = false`) and least-privilege role scripts `infra/supabase/roles.sql`, `infra/supabase/revoke-roles.sql`, and `infra/supabase/README.md`. _(Phase 2 adds `lan_auth_handoff` alongside deployment modes.)_

### Phase 2 — Deployment Modes, Secure HTTPS LAN Handoff Auth & LAN Readiness _(Completed Locally)_

- **Fail-closed deployment modes (`apps/web/src/config/deployment.ts`):** Explicit `OUTCODE_DEPLOYMENT_MODE` (`local_dev` | `online_practice` | `lan_multiplayer`) with fail-closed validation on invalid values, missing Vercel mode, or plain-HTTP non-local origins.
- **Zero-cost browser-trusted LAN HTTPS (`infra/lan/Caddyfile.example`, `scripts/start-lan.ps1`):**
  - `lan_multiplayer` **fails closed** unless `BETTER_AUTH_URL` and `REALTIME_PUBLIC_URL` use `https://` (`useSecureCookies: true`, `__Secure-outcode.session_token`). Plain HTTP LAN handoff codes and session cookies are explicitly rejected rather than weakened.
  - Recommended ₱0 TLS workflow: free **DuckDNS (`*.duckdns.org`)** or **deSEC (`*.dedyn.io`)** subdomain whose `A` record points strictly to the host PC's **private RFC 1918 LAN IP (`192.168.x.x`)**, combined with **Let's Encrypt DNS-01** inside a local **Caddy** reverse proxy terminating TLS 1.3 on one LAN port (e.g., `:3443`) and proxying `/*` → `127.0.0.1:3000` and `/socket.io/*` → `127.0.0.1:4001` (zero public exposure, zero inbound router ports, zero custom root CA installs on player devices).
  - **Known LAN network caveat (DNS Rebinding Protection):** Some strict campus or enterprise Wi-Fi routers block public DNS `A` records returning RFC 1918 private IPs. `scripts/start-lan.ps1` tests DNS resolution at startup and warns immediately; if a campus router strips private `A` records, host on a personal mobile hotspot, personal Wi-Fi router, or use standard DNS (`1.1.1.1`/`8.8.8.8`) on client devices. (Tailscale Free `*.ts.net` HTTPS is an optional fallback for up to 6 players.)
- **Shared Supabase auth & single-use LAN handoff (`20261226160000_phase_2_lan_handoff_and_rls_isolation`, `apps/web/src/lib/auth-lan-handoff.ts`):**
  - `online_practice` enables HTTPS-only password auth, DB-backed rate limits (`rate_limit`), `/lan-connect`, and `POST /api/auth/lan-handoff/create` (60 s TTL, 50-bit unambiguous code stored as 64-char HMAC-SHA256 `LAN_HANDOFF_PEPPER` digest), while gating `/rooms`, `/matches`, `POST /api/submissions`, and `POST /api/realtime/token` to fail closed (`503` / LAN notice).
  - `lan_multiplayer` disables password sign-in and sign-up (`403 LAN_HANDOFF_REQUIRED`), serves `/lan-login` + `POST /api/auth/lan-handoff/redeem` with atomic PostgreSQL `UPDATE ... WHERE "consumedAt" IS NULL AND "expiresAt" > UTC NOW` replay protection, mints a 4-hour native Better Auth `__Secure-outcode.session_token` signed with a distinct LAN `BETTER_AUTH_SECRET`, and preserves `sign-out` + `pg_notify('outcode_session_events')` socket eviction.
- **Tightened PostgreSQL hidden-test & multiplayer isolation (`infra/supabase/roles.sql`, `apps/web/src/lib/execution/problems.ts`):**
  - Enabled PostgreSQL RLS on `problem_test_case` and `submission_case_result` (`outcode_online_practice` receives `0` hidden rows), added read-only owner view `problem_revision_hidden_counts` (integer count only), revoked all privileges on `room`, `room_member`, `match`, `match_participant`, `match_problem`, `execution_job`, and `integrity_event` from `outcode_online_practice`, and split `lan_auth_handoff` grants (`INSERT/SELECT/DELETE` online vs `SELECT/UPDATE` LAN).
- **Dynamic realtime URL, LAN execution gating, clipboard fallback & startup workflow:**
  - `POST /api/realtime/token` reads runtime `REALTIME_PUBLIC_URL` (falling back to `BETTER_AUTH_URL` in single-port Caddy LAN mode) so Wi-Fi IP changes never require rebuilding Next.js.
  - `@outcode/realtime` adds `PORT` fallback, `REALTIME_PG_POOL_MAX`, HTTPS origin validation in `lan_multiplayer`, and loopback-restricted rightmost-hop `REALTIME_TRUST_PROXY_HOPS`.
  - `apps/web/src/lib/execution/engine.ts` and `apps/worker/src/config.ts` allow loopback Piston in `lan_multiplayer` (requiring `https://` `BETTER_AUTH_URL`, loopback `PISTON_URL`, `>= 32`-char `PISTON_AUTH_TOKEN`, `EXECUTION_PUBLIC_ENABLED=false`) while banning `mock` and keeping `online_practice` disabled.
  - Added `apps/web/src/lib/clipboard.ts` (`copyTextWithFallback`) across room codes, invite links, LAN handoff codes, and submission snapshots; added `apps/web/vercel.json` (`"regions": ["sin1"]`), `apps/web/.env.lan.example`, and `scripts/start-lan.ps1` (read-only firewall guidance; never modifies OS security settings).
  - Retained `experiments/phase-3a-browser-cpp-poc/pnpm-lock.yaml` in Git for Phase 3A reproducibility.

### Phase 3B — Online browser practice

Use the existing HTTPS `online_practice` configuration with `EXECUTION_ENGINE=disabled` and `EXECUTION_PUBLIC_ENABLED=false`. A disabled engine in other deployment modes stays disabled. No migration, queue, realtime connection or separate execution service is required for this phase.

The web dev, typecheck and build scripts run `scripts/browser-assets.mjs`. Install pinned dev dependencies at build time. The script copies the Clang 0.3.0 and Pyodide 0.29.3 assets into versioned directories in `apps/web/public`, generates the size and integrity manifest and embeds the two trusted sandbox scripts. Use `pnpm --filter @outcode/web browser:assets` after editing the sandbox scripts during development. Keep these generated files out of source control. Versioned runtime URLs have one-year immutable caching and explicit trace exclusions. The host uses Cache Storage for large files that may exceed HTTP cache entry limits and falls back to `fetch` with `force-cache` on misses. Each buffer is size-checked and SHA-256 verified before transfer. Storage eviction, a private session or a cleared cache may require another download. See [third-party notices](../../THIRD-PARTY-NOTICES.md).

**Run** executes a selected sample or custom stdin. **Check** evaluates the public suite and saves the reported count in `browser_practice_check` via `POST /api/practice/browser-check` (20 requests per user per minute). Custom input stays local. Practice drafts still autosave. The library counts **Browser Checked (Public Tests)** separately. Only an accepted, completed, explicitly non-simulated Piston or Judge0 submission of kind `submit` earns **Solved (Server Verified)**.

| Runtime    | Browser limitations                                                                                                                                         |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C++17      | Clang/WASI with exceptions disabled. Budget over 500 MB of available memory on first use. No reliable hard MLE. The worker expires after five minutes idle. |
| Python 3   | Fresh Pyodide interpreter per case with `io.StringIO` stdin. Standard library as bundled, no package downloads, shared memory or COOP/COEP requirement.     |
| JavaScript | Worker with console output and a minimal `require("fs").readFileSync(0, "utf8")` shim. Other Node.js modules are unavailable.                               |

All three runtimes share a 16 KiB combined stdout/stderr cap and external per-case wall timers. The sandbox has a separate 60 s initialization and compilation deadline. Browser suspension can delay timer delivery. Browser checks are self-reported, may be replaced by later checks in the same language, and cannot certify hidden cases or server resource limits.

For local acceptance, set `OUTCODE_TEST_DATABASE_URL` to the seeded, isolated `127.0.0.1:5432/outcode_test` owner URL. Use the same URL for `DATABASE_URL` and `DIRECT_URL` in the test process. Run `pnpm build`, then set `OUTCODE_BROWSER_TESTS=1` and run `node --test --test-concurrency=1 apps/web/tests/phase-3b-browser.test.mjs`. The test needs Chrome and OpenSSL on the test host. It uses a temporary loopback TLS proxy, disposable browser profile and the Phase 2 role fixtures. Run sequentially with the other database tests on a cluster reserved for these role fixtures.

#### Phase 3B local verification

- The generated production frame and worker ran the retained Phase 3A C++17 reference solutions against the active public CC101 rows from `outcode_test`. All 163 public cases passed across 73 problems. The query selected zero hidden cases.
- A production Next.js build behind a loopback HTTPS proxy ran Chrome with the restricted online role on `outcode_test`. All three languages passed Pair Signal's three public samples and correctly handled wrong answers, compile or syntax errors, infinite loops and output floods. Each passed again after worker termination. Checks persisted in three language rows, with zero submissions, zero match participation and zero verified solves for the test account.
- Chrome reported 29,075,861 bytes (27.73 MiB) for Clang and 5,555,560 bytes (5.30 MiB) for Pyodide on cold loads. Both warm reloads transferred **0 bytes** with no additional runtime requests at the proxy. The frame blocked cookie, local storage, parent document and same-origin and external fetch probes. The JavaScript worker reported an opaque origin and no document, window or local storage.
- All 36 local Next.js file traces excluded both runtime directories and their packages. The browser-check route traced 9.14 MiB and the largest trace was 11.26 MiB. These are local file measurements. Vercel packaging and hosted acceptance remain untested.
- The sequential regression run covered 43 test files with 171 passed, 0 failed and 2 opt-in live Piston tests skipped. Lint, typecheck, formatting and all four package builds passed.

### Phase 4 — Cloud Bootstrap, Security Gate & Acceptance Verification

Follow the [manual runbook](phase-4.md). Pause after each confirmation gate. Production credentials stay out of the repository.

---

## 8. Acceptance Criteria

Record AC-01 through AC-05 in the [live acceptance checklist](phase-4.md#4e-live-acceptance). Local results do not establish live acceptance.

---

## 9. Potential Blockers & Mitigations

| Blocker / Limitation                                                   | Impact                                                                                                                | Mitigation                                                                                                                                                                                                                                                            |
| :--------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Browser C++ RAM (~514 MB worker process / ~646 MB private RAM)**  | Low-end 4 GB laptops or iOS Safari tabs may reload/crash if Clang WASM stays resident                                 | Lazy-load strictly on first C++ Run/Check; auto-dispose worker after 5 min idle or route exit; show desktop/8 GB RAM recommendation when `navigator.deviceMemory <= 4`.                                                                                               |
| **2. No exact browser MLE & `-fno-exceptions` in browser C++**         | Browser practice cannot enforce exact `memory_limit_exceeded` verdicts or compile `try`/`catch`                       | Acceptable for solo public-test practice; clearly disclosed in UI; authoritative MLE and full GCC 13.3 parity remain 100% enforced on the LAN Piston `ioi/isolate` sandbox.                                                                                           |
| **3. Campus Wi-Fi AP/Client Isolation or Blocked Outbound TCP `5432`** | Some university SSIDs block peer-to-peer LAN traffic or outbound Postgres ports                                       | Verify target Wi-Fi before events; use a dedicated private router or personal mobile hotspot (supports 8–10 devices cleanly at ₱0).                                                                                                                                   |
| **4. Supabase Free 7-Day Inactivity Pause & No Automated Backups**     | DB pauses after 7 zero-traffic days                                                                                   | 1-click restore (~1 min, data kept 1 year) + periodic local `pg_dump`.                                                                                                                                                                                                |
| **5. Vercel Hobby 100 GB/mo Fast Data Transfer Ceiling**               | Heavy cold C++ downloads (`27.73 MiB` each) could approach 100 GB if > 3,600 fresh uncached users/mo click Run in C++ | Host-side `cache: "force-cache"` + `immutable` headers verified at `0 B` on repeat visits; `public/clang/` stays strictly outside Vercel's 250 MB serverless bundle; optionally offload `/clang/*` to jsDelivr CDN with pinned SHA-256 verification if traffic grows. |
| **6. DNS or TLS failure on private Wi-Fi**                             | Devices may reject private DNS answers or an untrusted certificate                                                    | Check the private A record and DNS-01 certificate on every client. Keep web and realtime bound to loopback.                                                                                                                                                           |
