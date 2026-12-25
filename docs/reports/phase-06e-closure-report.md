# Phase 06E Final Closure Report — Isolated Piston Execution Sandbox & Curriculum Validation

- **Branch:** `feat/code-editor-execution` (built on `af0c2f4`, Phase 06A–06D.1 closed)
- **Scope:** Phase **06E.1–06E.6** — Hardware/runtime readiness, isolated local Ubuntu 24.04 Multipass VM sandbox provisioning (`infra/sandbox/`), `@outcode/worker` Piston engine integration, non-destructive security acceptance & live E2E verification, full 105-problem curriculum validation, and final closure audit.
- **Execution Default Status:** `EXECUTION_ENGINE=disabled`, `EXECUTION_PUBLIC_ENABLED=false` (fail-closed by default; public execution strictly disabled).

---

## 1. Architecture & Implementation Summary

- **Dedicated Linux VM Sandbox Blueprint (`infra/sandbox/`):**
  - Strictly decoupled from root `compose.yaml` and provisioned only inside an on-demand local Multipass (`hcs`) Ubuntu 24.04.5 LTS VM (`2 vCPU / 2 GB RAM / 12 GB disk`, zero host mounts, UFW inbound deny except OpenSSH, zero Outcode secrets).
  - Pinned `ubuntu:24.04@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09` base image, official `ioi/isolate v2.7` linked with `libcap2` + `libseccomp2` (native cgroup v2 `--cg` / `--cg-mem`, explicit UID range `60000–60999`), locked Piston (`de2b365a`, `nocamel` pinned `89a5bfbb`, `npm ci --omit=dev`), restart-safe cgroup v2 `piston-entrypoint.sh`, and fail-loud `patch-job-oom.mjs` forwarding kernel `cg-oom-killed:1` as `oom_killed: boolean`.
  - Option B security-maintained runtimes: **C++** (`g++ 13.3.0`, `-O2 -std=c++17`), **Python** (`python3 3.12.3`), and **JavaScript** (SHA-256-verified official **Node.js `24.24.0` LTS**).
  - `outcode-sandbox-piston` runs strictly on Docker `sandbox_internal` (`internal: true`, zero published ports, zero outbound route, `PISTON_DISABLE_NETWORKING=true`, `PISTON_MAX_CONCURRENT_JOBS=1`, `mem_limit: 1024m`, `--processes=64`, `--fsize=10485 KiB`, `64 KiB` output cap).
  - `outcode-sandbox-proxy` (`UID 10050`, `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, `mem_limit: 128m`, bound strictly to `127.0.0.1:2001`) enforces timing-safe SHA-256 Bearer auth, allowlists only `GET /api/v2/runtimes` and `POST /api/v2/execute`, destroys WebSocket upgrades, caps request bodies (`128 KiB`, `413`) and upstream responses (`512 KiB`, `502`), and strips upstream stack traces.
- **Worker & Web Integration (`apps/worker/src/engines/piston.ts`, `apps/worker/src/config.ts`, `apps/worker/src/worker.ts`, `apps/web/src/lib/execution/engine.ts`):**
  - Strict Zod response validation requiring `oom_killed: boolean` (fails closed against unpatched Piston images).
  - Compile-first verdict classification handling Piston's duplicated `compile` -> `run` payload on C++ errors.
  - Kernel-authoritative `memory_limit_exceeded` strictly on `run.oom_killed === true` (never memory proximity or spoofable user `stderr`).
  - Clear separation between retryable infrastructure errors (`status === "XX"`, compile kernel OOM, empty-stderr signal kills, `429`/`5xx`/timeouts) and player verdicts.
  - Startup `healthCheck()` verifying all 3 pinned runtimes before claiming any job; concurrency strictly capped at `1` in Piston mode; non-loopback `PISTON_URL` or `EXECUTION_PUBLIC_ENABLED=true` fail closed.

---

## 2. Live Security Acceptance & End-to-End Evidence (Phase 06E.4)

Verified via opt-in suite `apps/worker/tests/sandbox-security-probes.test.mjs` (`12 / 12 PASS`, skipped by default unless `OUTCODE_RUN_LIVE_SANDBOX_PROBES=true`) over an authenticated SSH loopback tunnel against `outcode_test`, and re-verified after increasing `auth-proxy` from `96 MiB` to `128 MiB`:

- **Auth & Boundary:** Missing/wrong Bearer token -> `401`; `/api/v2/packages` & `/api/v2/connect` -> `404`; `140 KB` payload -> `413`; direct host TCP probes to VM IP ports `2000`/`2001` -> `TIMEOUT/FILTERED`.
- **Resource & Verdict Integrity:** Infinite loops in C++/Python/JS terminated cleanly at `1,000 ms` CPU cap (`time_limit_exceeded`); bounded memory probes in C++, Python `bytearray`, Node.js `Buffer.alloc`, and Node.js V8 heap growth all triggered genuine kernel `cg-oom-killed:1` (`oom_killed: true` -> `memory_limit_exceeded`); user-printed OOM strings stayed `runtime_error` (`oomKilled: false`); bounded `os.fork()` loop hit exact `--processes=64` cap (`spawned=63 blocked=12`) with immediate clean recovery; `256 KiB` stdout flood hit `OL` (`runtime_error`, not OOM); `12 MiB` file write blocked (`OSError`); ephemeral box files vanished between runs (`False False`, `0` residual boxes).
- **Environment, Filesystem & Network Isolation:** `os.environ` exposed zero Outcode/sandbox secrets; `/etc/shadow`, `/opt/outcode-sandbox/.env`, `/root`, and `/piston_api/src/index.js` were unreadable; `1.1.1.1:80`, VM host gateway Postgres (`:5432`) and Next.js (`:3000`), `127.0.0.1:2000/2001/5432`, and DNS `example.com` were all unreachable/refused.
- **Full Application-to-Sandbox E2E:** `Next.js` -> `POST /api/submissions` -> PostgreSQL queue -> `@outcode/worker` -> SSH tunnel -> VM `auth-proxy` -> VM `piston` -> `pg_notify` -> `@outcode/realtime` Socket.IO -> `GET /api/submissions/[id]` passed trusted C++17, Python 3.12, and Node.js 24 solutions for `pair-signal` (`8 / 8`, `hiddenSummary: { total: 5, passed: 5 }`, `isSimulated: false`, `executionMode: "piston"`, hidden-derived `runtimeMs: null` / `memoryKb: null`), verified C++ `compilation_error`, Python `runtime_error`, custom-stdin `run`, cross-player `404`, and zero hidden canary leakage in API, DB, or realtime events.

---

## 3. Full 105-Problem Curriculum Validation (Phase 06E.5)

Validated all active database records on `outcode_test` through Outcode's actual `evaluateSubmissionWithEngine` + `createPistonWorkerEngine` pipeline across 9 resumable batches (`481.4 s` / `8m 01.4s`, concurrency `1`):

| Track (Primary)                                                                 | Problems | Ref Pairs Passed | Cases Executed |      Cases Passed |
| :------------------------------------------------------------------------------ | -------: | ---------------: | -------------: | ----------------: |
| **CC101** (CodeChum C++ L1–L8: `8/9/6/5/9/12/12/12`)                            |       73 |        219 / 219 |          1,608 |     1,608 / 1,608 |
| **CC102** (incl. `range-reverse-ops` C++-only, `roster-tag-reconciler` Py-only) |       12 |          32 / 32 |            230 |         230 / 230 |
| **CC103** (Data Structures & Algorithms)                                        |       16 |          48 / 48 |            351 |         351 / 351 |
| **Explore** (Algorithmic Practice)                                              |        4 |          12 / 12 |             87 |           87 / 87 |
| **Total**                                                                       |  **105** |    **311 / 311** |      **2,276** | **2,276 / 2,276** |

- **Per-language results:** C++ (`104/104` pairs, `761/761` cases, peak `10 ms` / `932 KB`, `104/104` starters OK); Python (`104/104` pairs, `761/761` cases, peak `30 ms` / `9,532 KB`, `104/104` starters OK); JavaScript (`103/103` pairs, `754/754` cases, peak `88 ms` / `9,952 KB`, `103/103` starters OK).
- **CC101 C++ strict lesson compliance:** `73 / 73` reference solutions and starter templates audited with `0` violations (no untaught STL/vectors/pointers/recursion/user-defined functions, strict lesson-by-lesson progression).
- **VM stability across 2,587 live executions:** Peak VM RAM `595.9 MiB / 1.9 GiB`, `outcode-sandbox-proxy` `34.12 MiB / 128 MiB` (`11` PIDs), `outcode-sandbox-piston` `174.2 MiB / 1 GiB` (`12` PIDs), VM disk steady `5.9 GiB / 11.5 GiB`, `0` residual isolate boxes.

---

## 4. Phase 06E.6 Closure Audit Findings

- **Critical / High:** None.
- **Medium:**
  1. **Local Development Trust Boundary:** Sandbox runs inside a single-user local Multipass VM over SSH loopback (`concurrency=1`). `EXECUTION_PUBLIC_ENABLED` must remain `false` until deployed on an isolated dedicated remote host with monitoring, secret rotation, and a separate production security review.
- **Low / Informational:**
  1. **Nine Starter Templates Echo Hardcoded Sample-0 Output:** `ascii-code-bridge`, `canteen-menu-preview`, `framed-tag-sign`, `lab-welcome-banner`, `pair-signal`, `quoted-motto-card`, `string-patch-editor`, `tabular-schedule-row`, and `word-title-pair` print sample-0 output placeholders as format hints. None can pass a full `Submit` (all return `wrong_answer`: 8 match only `1 / 7` cases and `pair-signal` matches `2 / 8`), so no solution is leaked, though clicking `Run Code` before editing shows a green pass on sample case 0. Preserved untouched to keep active `ProblemRevision` rows stable; can be replaced with neutral placeholders in a future curriculum revision.
  2. **Temporary SSH Key Cleaned Up:** Ephemeral Ed25519 tunnel key used during 06E.4–06E.5 was removed from `ubuntu@outcode-sandbox:~/.ssh/authorized_keys` and deleted from the local scratch directory; `apps/web/.env` retains only the 5 baseline development variables.

---

## 5. Remaining Limitations & Out-of-Scope Items

- Real execution remains **disabled by default** (`EXECUTION_ENGINE=disabled`) and **public execution strictly disabled** (`EXECUTION_PUBLIC_ENABLED=false`).
- Kernel/hypervisor exploit testing, syscall fuzzing, and multi-user sustained load/DDoS testing were intentionally excluded from local single-user non-destructive acceptance and remain required before any public launch.
- Local VM (`outcode-sandbox`) is kept stopped (`multipass stop outcode-sandbox`) when not actively testing execution, preserving zero recurring costs and host RAM headroom.
