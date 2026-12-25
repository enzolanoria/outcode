# Outcode Isolated Execution Sandbox (`infra/sandbox/`)

Opt-in provisioning blueprint for **Phase 06E** (Real Code Execution and Sandbox Security).
This directory is completely decoupled from the repository root `compose.yaml`. Running `pnpm dev` or `docker compose up` **never** starts a privileged container or enables real code execution (`EXECUTION_ENGINE=disabled` and `EXECUTION_PUBLIC_ENABLED=false` remain repository defaults).

---

## 1. Option B Security-Maintained Runtime Compatibility (Verified)

Auditing upstream `engineer-man/piston` (`api/Dockerfile`, `api/package.json`, `api/src/runtime.js`, `api/src/job.js`) revealed that stock `ghcr.io/engineer-man/piston` runs on **EOL Debian 10 (`node:15.10.0-buster-slim`)**, ships an old pinned `envicutor/isolate` fork, ignores `isolate`'s `cg-oom-killed:1` OOM metadata, and only publishes EOL prebuilt tarballs (`node 20.11.1`, `gcc 10.2.0`) plus unpatched `python 3.12.0`.

`Dockerfile.piston` and `Dockerfile.proxy` resolve all of these cleanly on **Ubuntu 24.04 LTS** without multi-hour source compilations and without installing Ubuntu's EOL `apt nodejs 18` package:

| Component                             | Exact Version / Source                                                         | Verification & Maintenance Status                                                                                                                                                                     |
| :------------------------------------ | :----------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Base Container OS**                 | `ubuntu:24.04` (Noble, glibc `2.39`; pin `@sha256:...` via `UBUNTU_BASE`)      | Canonical LTS security updates through May 2029                                                                                                                                                       |
| **Sandbox Engine**                    | `ioi/isolate` tag **`v2.7`** (official upstream, `make isolate default.cf`)    | Linked with `libcap2` + `libseccomp2`; native cgroup v2 (`--cg`, `--cg-mem`), explicit UID range `60000–60999`, emits `cg-oom-killed:1` directly from kernel `memory.events` (`oom_kill`)             |
| **Piston API**                        | `engineer-man/piston` pinned commit `de2b365ac759670a3a0d13ea208a0869a92c7e64` | Locked `npm ci --omit=dev` (unused `waitpid` removed, `nocamel` pinned to `89a5bfbb`); runs on Node `24.24.0` LTS; `patch-job-oom.mjs` exposes kernel `oom_killed`; zero `git`/`*-dev` in runtime     |
| **Auth Proxy**                        | `Dockerfile.proxy` + `auth-proxy/server.mjs` (non-root UID `10050`)            | Same verified Node `24.24.0` LTS, `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, timing-safe SHA-256 Bearer auth, strict route allowlist, `128 KiB` body cap, `512 KiB` response cap |
| **C++ Runtime (`c++`)**               | Ubuntu 24.04 `g++` (**GCC `13.3.x`**) via `apt`                                | Compiled with `g++ -O2 -std=c++17` (single-file C++ submissions); Canonical LTS security patches through 2029                                                                                         |
| **Python Runtime (`python`)**         | Ubuntu 24.04 `python3` (**Python `3.12.3+`**) via `apt`                        | Receives Canonical LTS security backports through 2029 (upstream Python 3.12 supported through Oct 2028)                                                                                              |
| **JavaScript Runtime (`javascript`)** | Official **Node.js `24.24.0` LTS** (Krypton)                                   | Downloaded from `nodejs.org/dist/v24.24.0/` and verified against exact SHA-256 (`e18f625c...16dde17`); LTS through April 30, 2028                                                                     |

Exact `g++` and `python3` patch versions are recorded from the installed binaries into `/piston/packages/*/pkg-info.json` at image build time, alongside mandatory `.env` and `.ppman-installed` files required by Piston's `runtime.js`.

---

## 2. Kernel-Authoritative OOM Evidence & Verdict Classification

Outcode does **not** classify `memory_limit_exceeded` from memory-proximity heuristics (e.g., `memoryKb >= 95%`) or user-controlled `stderr` strings (which a player could spoof with `print("MemoryError", file=sys.stderr)`).

- **Authoritative OOM signal:** `ioi/isolate v2.7` inspects Linux kernel cgroup v2 `memory.events` (`oom_kill > 0`) and writes `cg-oom-killed:1` into the box `--meta` file. `patch-job-oom.mjs` exposes this directly as `stage.oom_killed` (`true | false`).
- **Deterministic verdict mapping:**
  - HTTP transport/timeout/`401`/`403`/`429`/`5xx`, malformed JSON, missing stage, or `stage.status === "XX"` (in `compile` or `run`) -> **`internal_error`** (`ok: false`, never blamed on player code).
  - `compile.oom_killed === true` or `compile.status === "SG"` with empty compiler stderr -> retryable **`internal_error`** (avoids mislabeling VM/sandbox pressure as player syntax error).
  - `compile.status === "TO"` -> **`compilation_error`** (`"Compilation timed out."`).
  - `compile.code !== 0` with compiler diagnostics -> **`compilation_error`**.
  - `run.oom_killed === true` -> **`memory_limit_exceeded`** (`oomKilled: true`).
  - `run.status === "TO"` -> **`time_limit_exceeded`**.
  - `run.status === "OL"` or `"EL"` -> **`runtime_error`** (`"Output limit exceeded."`, explicitly separated from OOM).
  - Any other non-zero `run.code` / `run.status === "RE"` / non-OOM `run.status === "SG"` (including fork-bomb `--processes=64` kills and managed-runtime self-aborted allocation exceptions below kernel OOM) -> **`runtime_error`**.
  - `run.code === 0 && run.status === null` -> **`accepted`** or **`wrong_answer`** via deterministic stdout comparison.

---

## 3. Resource Budget, Concurrency & Host Risks

- **VM allocation:** `2 vCPU`, `2 GB RAM`, `12 GB` thin-provisioned disk (Ubuntu 24.04 LTS via Multipass `v1.17.2` `hcs` driver).
- **Container caps:** Piston container capped at **`1024 MB` RAM** (`memswap_limit: 1024m`), `1.5` CPUs, `256` PIDs, `/tmp:exec,size=256m`; `auth-proxy` container capped at **`128 MB` RAM**, `0.25` CPUs, `32` PIDs—leaving ~`500–600 MB` comfortable OS headroom on the `2 GB` VM.
- **File size limit (`PISTON_MAX_FILE_SIZE=10485760` / `10 MB`):** Matches upstream Piston default so `g++ 13.3` intermediate `.s`/`.o` files on STL-heavy C++17 problems never hit spurious `SIGXFSZ` compile failures, while still safely bounded inside the ephemeral `256m` `/tmp` box.
- **Concurrency:** Strictly **`1`** across both layers initially (`PISTON_MAX_CONCURRENT_JOBS=1` and `WORKER_MAX_CONCURRENCY=1`, sequential per-case evaluation).
- **Host resource risks (verified on Windows 11 Pro `15.79 GB` RAM / `57.56 GB` free on `C:`):**
  - **RAM:** With `5.97 GB` available (`2.28 GB` completely free + `3.70 GB` reclaimable standby), a `2 GB` on-demand VM fits cleanly, but keep the VM stopped (`multipass stop outcode-sandbox`) whenever not actively testing execution.
  - **Disk:** Thin `12 GB` cap leaves `>= 45 GB` free on `C:`. Prune unused Docker build cache inside the VM after image rebuilds.

---

## 4. Installation Permissions, Isolation Boundaries & Limitations

### Required Permissions

- **Windows Host:** One-time Administrator UAC prompt to install Canonical Multipass (`v1.17.2`, `hcs` driver). Uses existing running `vmcompute` (Virtual Machine Platform) — no Windows feature toggles or reboot expected. No host firewall rules are opened; host connects out over an SSH loopback forward (`ssh -N -L 127.0.0.1:2359:127.0.0.1:2001 ubuntu@<vm-ip>`).
- **Inside Sandbox VM:** `sudo` during one-time provisioning (`cloud-init`, `docker compose build`, writing the VM-local `.env` containing `PISTON_AUTH_TOKEN` `0600`). At runtime, `auth-proxy` runs unprivileged (`UID 10050`, `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`), while `piston` uses `privileged: true` strictly inside the dedicated VM so `ioi/isolate v2.7` can manage nested cgroup v2 boxes.

### Isolation Layers (Defense-in-Depth — Not Absolute Security)

1. **`ioi/isolate v2.7` per-job box:** Isolated Linux namespaces, `chroot`, unprivileged UIDs `60000–60999`, cgroup v2 `--cg-mem`, CPU/wall timeouts, `--processes=64`, `--open-files=256`, `--fsize=10485 KiB`, `PISTON_DISABLE_NETWORKING=true` (omits `--share-net`).
2. **Docker `internal: true` network isolation:** `piston` is attached **only** to `sandbox_internal` (`internal: true`) with **zero published host ports** and **zero outbound default gateway**—preventing internet access from the Piston container at the kernel routing level even while the Ubuntu VM pulls `unattended-upgrades` security patches.
3. **Hardened timing-safe auth proxy:** `auth-proxy` bridges VM loopback (`127.0.0.1:2001`) to `http://piston:2000`, enforcing `crypto.timingSafeEqual` SHA-256 Bearer auth, allowlisting `GET /api/v2/runtimes` and `POST /api/v2/execute` only, destroying WebSocket upgrades (`/api/v2/connect`), capping request bodies (`128 KiB`, `413 + Connection: close`) and upstream responses (`512 KiB`, `502` on overflow), and stripping Express stack traces.
4. **Dedicated Linux VM boundary:** Separate Linux kernel from Windows Docker Desktop (`outcode` Postgres), zero host folder mounts, zero Outcode DB/auth/realtime secrets inside VM, UFW inbound deny (OpenSSH only).
5. **Honest boundary limitation:** A local VM still shares physical CPU/RAM and the Windows HCS hypervisor with your host machine (microarchitectural side channels and hypervisor zero-days cannot be ruled out). This local VM is strictly for controlled personal development and verification (`EXECUTION_PUBLIC_ENABLED=false`).

---

## 5. Zero-Cost Local Dev & Zero-Recurring-Cost Private Beta Strategy

- **Local development (`$0/mo`):** On-demand local Multipass Ubuntu 24.04 VM (`2 vCPU / 2 GB RAM / 12 GB disk`).
- **Future private beta (`$0/mo` target — unverified availability until provisioned):**
  - **Primary zero-cost option:** **Oracle Cloud Infrastructure (OCI) Always Free** — provides up to `2 OCPUs / 12 GB RAM` ARM Ampere A1 (1,500 OCPU-hrs / 9,000 GB-hrs/mo) or `2 × 1 GB RAM` AMD Micro VMs plus `200 GB` block storage and `10 TB/mo` egress. _Caveats:_ ARM A1 requires adapting `NODE_ARCH` to `arm64` + matching SHA-256; free-tier regions frequently hit `Out of host capacity`; Oracle reclaims idle Always Free instances with sustained near-zero CPU.
  - **Alternative zero-cost option:** Repurposed spare physical Linux machine / mini-PC on a segregated guest VLAN / private tunnel (zero cloud billing, full hardware separation from your personal laptop).
  - **Fallback low-cost option if free capacity is unavailable:** Single dedicated ~€4.50/mo VPS (e.g., Hetzner CX22, `2 vCPU / 4 GB RAM`) strictly segregated from the web/DB host.
  - In all beta scenarios, **never** set `EXECUTION_PUBLIC_ENABLED=true` until deployed on a physically/VM-isolated remote host over TLS/private tunnel with all Phase 06E.4 security probes passing.

---

## 6. Automated Pre-Provisioning Regression Checks & Rollback

Run the safe offline sandbox config & proxy tests without Docker or VMs:

```sh
node --test infra/sandbox/tests/sandbox-config-proxy.test.mjs
```

### Rollback & Complete Teardown (Zero Impact on Outcode App or Database)

1. Ensure `apps/web/.env` keeps `EXECUTION_ENGINE=disabled` and `EXECUTION_PUBLIC_ENABLED=false` (and remove any `PISTON_URL` / `PISTON_AUTH_TOKEN` lines if added).
2. Stop any local SSH tunnel (`Stop-Process` on the `ssh -N -L 127.0.0.1:2359:...` session).
3. Stop and completely remove the VM and reclaim all disk space:
   ```powershell
   multipass stop outcode-sandbox
   multipass delete --purge outcode-sandbox
   ```
4. _(Optional)_ Remove Multipass completely:
   ```powershell
   winget uninstall Canonical.Multipass
   ```
5. Verify Outcode's existing stack is unaffected: `docker ps` still shows only `commitclub-demo-db-1`, `outcode` Postgres tables are untouched, and all automated tests continue passing.
