# Outcode Phase 4 manual checklist

**Current stop — 4A.** Each checkbox is a separate manual action. Confirm the result before moving to the next one. Stop on any unexpected target, grant, build failure or service exposure. Keep passwords, connection URLs, codes, cookies and tokens out of chat, Git, screenshots and logs. This document records a plan. No cloud or firewall action is implied.

## 4A Git checkpoint

- [ ] From the repository root, verify `git branch --show-current` prints `feat/branding-visitor-analytics`, `git diff --cached --stat` is empty and the status still matches the audit. The existing branding and analytics work shares imports, schema and styles with this snapshot. Keep it in this checkpoint if approved. The only Git-visible environment files should be the two examples.
- [ ] After approval, stage only the reviewed paths below. Inspect every staged filename, then review the patch locally. Expect 121 paths at this audit. A different list requires another review.

```powershell
git add -- .gitignore .prettierignore THIRD-PARTY-NOTICES.md pnpm-lock.yaml apps/realtime/src apps/worker/src/config.ts apps/web/.env.example apps/web/.env.lan.example apps/web/eslint.config.mjs apps/web/next.config.ts apps/web/package.json apps/web/prisma apps/web/prisma7.config.ts apps/web/scripts/browser-assets.mjs apps/web/src apps/web/tests apps/web/vercel.json docs/architecture.md docs/deployment/playable-beta.md docs/deployment/phase-4.md experiments/phase-3a-browser-cpp-poc infra/lan/Caddyfile.example infra/supabase scripts/start-lan.ps1
git diff --cached --check
git diff --cached --stat
git diff --cached --name-status
git diff --cached
```

- [ ] After separate confirmation, create the local checkpoint.

```powershell
git commit -m "feat: checkpoint Outcode branding, analytics and hybrid beta through Phase 3B"
git status --short --branch
```

- [ ] Confirm the remote and check for deployment integrations before pushing. A Git integration can build a preview on push. Hold if a push would deploy before 4C. After separate push approval, publish only this branch.

```powershell
git push --set-upstream origin feat/branding-visitor-analytics
```

## 4B Supabase Free

- [ ] Create a dedicated Free project in [Southeast Asia, Singapore](https://supabase.com/docs/guides/platform/regions) (`ap-southeast-1`). Save the owner password privately. Confirm the project reference and copy the exact shared session and transaction endpoints from **Connect**. Do not guess the host index. [Supavisor connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres) use 5432 for sessions and 6543 for transactions.
- [ ] Before migrations, disable the [Data API](https://supabase.com/docs/guides/api/securing-your-api) for this dedicated project and disable automatic exposure of new tables. Outcode uses PostgreSQL and the Storage API separately. The runtime role script alone does not restrict every Supabase API role. Check that anonymous and authenticated API roles have no access to application tables.
- [ ] Create the [private bucket](https://supabase.com/docs/guides/storage/buckets/fundamentals) `avatars`, Public off, WebP only (`image/webp`), 5 MB limit. Leave public object policies absent. Save the project URL and server-only service role credential privately. Verify a signed-out request cannot retrieve an avatar.
- [ ] In a fresh PowerShell 7.2+ shell at the repository root, run `pnpm db:generate`. Confirm the intended empty cloud project. Enter the full owner **session pooler** URI at the masked prompt below. Use the dashboard host, URL-encoded password, database `postgres` and verified TLS. Never change `apps/web/.env`. The migration config prefers `DIRECT_URL`, while the seeder reads only `DATABASE_URL`. Both must be scoped to this same shell and target. Confirm separately at the two prompts.

```powershell
$ErrorActionPreference = 'Stop'
$ref = Read-Host 'Expected Supabase project reference'
$hostName = Read-Host 'Expected Singapore session pooler hostname from Connect'
try {
    $env:DIRECT_URL = Read-Host 'Owner session URI with TLS' -MaskInput
    $u = [uri]$env:DIRECT_URL
    if ($ref -notmatch '^[a-z0-9]+$' -or $u.Scheme -notin 'postgres','postgresql' -or
        $u.Host -ne $hostName -or $u.Host -notmatch '^aws-\d+-ap-southeast-1\.pooler\.supabase\.com$' -or
        $u.Port -ne 5432 -or $u.AbsolutePath -ne '/postgres' -or
        $u.UserInfo.Split(':')[0] -ne "postgres.$ref" -or $u.Fragment -or
        $u.Query -notmatch '^\?sslmode=(require|verify-full)$') { throw 'Unexpected target or TLS options' }
    $env:DATABASE_URL = $env:DIRECT_URL
    if ((Read-Host "Type MIGRATE to apply migrations to $ref") -cne 'MIGRATE') { throw 'Cancelled' }
    pnpm db:migrate
    if ($LASTEXITCODE) { throw 'Migration failed' }
    if ((Read-Host "Type SEED to populate $ref") -cne 'SEED') { throw 'Cancelled' }
    pnpm db:seed
    if ($LASTEXITCODE) { throw 'Seed failed' }
} finally {
    Remove-Item Env:DIRECT_URL, Env:DATABASE_URL -ErrorAction SilentlyContinue
    Remove-Variable u -ErrorAction SilentlyContinue
}
```

- [ ] Close the shell. Verify 12 successful migrations, 119 published problems and 880 active cases with count-only queries in the selected project's SQL Editor.

```sql
SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;
SELECT count(DISTINCT p.id) AS problems, count(t.id) AS cases
FROM problem p JOIN problem_test_case t ON t."problemRevisionId" = p."activeRevisionId"
WHERE p."isPublished";
```

- [ ] Check that the two role names are unused in this new project. Review and apply [roles.sql](../../infra/supabase/roles.sql) as owner. It changes schema privileges and RLS. Stop on any managed-service permission error. Never substitute owner credentials in a runtime.
- [ ] Set independent random passwords of at least 32 characters for each role. In an authenticated owner `psql` session on this same project use `\password outcode_online_practice` and then `\password outcode_lan_host`. Use the password prompts to keep values out of query history. Verify each login's `current_user` through its intended pooler and run the read-only checks in AC-02 before connecting Vercel.

## 4C Vercel Hobby

- [ ] Confirm Hobby eligibility and the intended Git branch. Configure the [monorepo build](https://vercel.com/docs/builds/configure-a-build) before permitting any deployment. Use Next.js, Root Directory `apps/web`, **Include files outside the root directory** enabled, Node.js `26.x`, default output directory and the existing [Singapore region](https://vercel.com/docs/regions) `sin1` from [vercel.json](../../apps/web/vercel.json). Use the checkpoint branch as production only if explicitly approved. No merge is required.
- [ ] Pin pnpm 11.25.0. The [package manager guide](https://vercel.com/docs/package-managers) explains why lockfile version 9 alone is insufficient. With that version selected, the install command is `pnpm install --frozen-lockfile --prod=false` and the build command is `pnpm --filter @outcode/realtime-contracts run build && pnpm run build`. To avoid relying on the platform default, enter these explicit overrides if the build environment cannot guarantee the pin.

```text
Install Command
npx --yes pnpm@11.25.0 install --frozen-lockfile --prod=false

Build Command
npx --yes pnpm@11.25.0 --filter @outcode/realtime-contracts run build && npx --yes pnpm@11.25.0 run build
```

The shared package exports compiled files from `dist`. The web build generates Prisma and stages the pinned compiler and Python files from dev dependencies. Do not set a custom static output directory. Never run migrations or seeds in a Vercel build.

- [ ] Add the following variables in **Production** only. Use a stable HTTPS origin without a trailing slash. URL-encode the password inside each connection URI. Use fresh, independent 32+ character random secrets unless marked shared.

| Variable                  | Value                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------ |
| OUTCODE_DEPLOYMENT_MODE   | `online_practice`                                                                                            |
| BETTER_AUTH_URL           | `https://<production-domain>`                                                                                |
| BETTER_AUTH_SECRET        | Online signing secret #1                                                                                     |
| DATABASE_URL              | Shared transaction pooler with username `outcode_online_practice.<ref>`, port 6543, database `postgres`, TLS |
| PG_POOL_MAX               | `2`                                                                                                          |
| LAN_HANDOFF_PEPPER        | Shared with LAN only                                                                                         |
| AVATAR_STORAGE_DRIVER     | `supabase`                                                                                                   |
| SUPABASE_URL              | Project HTTPS origin                                                                                         |
| SUPABASE_SERVICE_ROLE_KEY | Server-only Storage service role credential                                                                  |
| SUPABASE_AVATAR_BUCKET    | `avatars`                                                                                                    |
| EXECUTION_ENGINE          | `disabled`                                                                                                   |
| EXECUTION_PUBLIC_ENABLED  | `false`                                                                                                      |
| VISITOR_ANALYTICS_SALT    | Separate analytics salt                                                                                      |
| OUTCODE_OWNER_USER_ID     | Immutable application user ID. Keep unset until the account exists.                                          |

Exclude owner URLs, `DIRECT_URL`, LAN credentials, realtime secrets, DNS provider tokens and Piston settings. Never use a `NEXT_PUBLIC_` prefix for credentials. Leave production credentials out of Preview and Development.

For the web pooler URL, use `?sslmode=verify-full`. The web adapter handles TLS directly for `*.pooler.supabase.com`, accepting only the `sslmode` and `pgbouncer` URL options. It verifies the hostname and certificate using the public Supabase Root 2021 CA bundled in [supabase-root-ca.ts](../../apps/web/src/lib/supabase-root-ca.ts). No workstation file path or additional Vercel variable is required. Before the root expires on 2031-04-26 or when Supabase rotates it, verify the replacement from Database Settings, update the certificate and test fingerprint, then rebuild. The standalone seeder, migrations, worker and realtime server need their own TLS configuration.

Set `SUPABASE_SERVICE_ROLE_KEY` to a dedicated server-only `sb_secret_` key for Storage. The web app sends it as `apikey` only and retains Bearer support for legacy service-role JWTs. Keep the Data API disabled. Verify a private avatar upload, authenticated retrieval and signed-out denial before accepting the deployment.

- [ ] After deployment approval, confirm the build log uses the pinned versions, the production domain matches `BETTER_AUTH_URL`, and both runtime paths return `Cache-Control: public, max-age=31536000, immutable`. Check actual [function sizes](https://vercel.com/docs/functions/limitations). Then register the owner, complete onboarding, set the immutable ID and separately approve a redeploy to enable analytics. Confirm a non-owner is denied.

## 4D LAN HTTPS host

The [PowerShell launcher](../../scripts/start-lan.ps1) runs read-only checks with `-CheckOnly`. It validates configuration, checks DNS and sends an authenticated loopback request to Piston using the same Bearer header as the [worker](../../apps/worker/src/engines/piston.ts). It skips DuckDNS updates and service startup. Live startup can update the A record when DuckDNS credentials and a private IP are available. In a controlled rehearsal, verify that Windows starts `pnpm.cmd` correctly and check the web port arguments and child shutdown. Never relax [VM authentication](../../infra/sandbox/auth-proxy/server.mjs) to make a health check pass.

- [ ] Confirm the host is on trusted Private Wi-Fi, with no port forwarding, public tunnel, UPnP mapping or public DNS A/AAAA target. Confirm the intended private IPv4 and the adapter. Keep local Docker, web, realtime and the Piston tunnel bound to loopback.
- [ ] Check ignores, then copy the two templates only if their destinations do not exist. Never overwrite a configured file. Use an editor outside any shared terminal transcript.

```powershell
git check-ignore -v apps/web/.env.lan infra/lan/Caddyfile
if (!(Test-Path -LiteralPath apps/web/.env.lan)) { Copy-Item -LiteralPath apps/web/.env.lan.example -Destination apps/web/.env.lan }
if (!(Test-Path -LiteralPath infra/lan/Caddyfile)) { Copy-Item -LiteralPath infra/lan/Caddyfile.example -Destination infra/lan/Caddyfile }
```

- [ ] Fill in [the LAN template](../../apps/web/.env.lan.example). Verify every field locally. Use a separate random 32+ character value for each LAN-only secret.

| Setting                                                                                | Value                                                                     |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| OUTCODE_DEPLOYMENT_MODE                                                                | `lan_multiplayer`                                                         |
| DATABASE_URL                                                                           | `outcode_lan_host.<ref>` transaction pooler, TLS port 6543                |
| LAN_SESSION_DATABASE_URL                                                               | Same role on the session pooler, TLS port 5432 for realtime and worker    |
| BETTER_AUTH_URL and REALTIME_PUBLIC_URL                                                | The same `https://<lan-host>:3443` origin                                 |
| BETTER_AUTH_SECRET                                                                     | LAN signing secret #2, different from online                              |
| LAN_HANDOFF_PEPPER                                                                     | Same as online                                                            |
| REALTIME_TOKEN_SECRET                                                                  | Independent LAN-only secret                                               |
| WEB_BIND_HOST and REALTIME_HOST                                                        | `127.0.0.1`                                                               |
| WEB_PORT and REALTIME_PORT                                                             | `3000` and `4001`                                                         |
| AUTH_TRUST_PROXY_IP_HEADER and REALTIME_TRUST_PROXY_HOPS                               | `x-forwarded-for` and `1`, with Caddy as the only ingress                 |
| EXECUTION_ENGINE and EXECUTION_PUBLIC_ENABLED                                          | `piston` and `false`                                                      |
| PISTON_URL and PISTON_AUTH_TOKEN                                                       | `http://127.0.0.1:2359` and the VM proxy token                            |
| AVATAR_STORAGE_DRIVER, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_AVATAR_BUCKET | Same server-only storage settings as online                               |
| DNS provider                                                                           | Only the chosen provider's token. Leave DuckDNS settings empty for deSEC. |

Keep the owner URI out of this file. The VM receives only the Piston token. The host's local `.env` stays unchanged.

- [ ] Register a DuckDNS or deSEC hostname and set its A record to the host's **private** IPv4 only. Check the result from each client. If network DNS policy blocks the private answer, use an authorized private network. Stop if it resolves publicly.
- [ ] Install Caddy with the matching DNS provider module. Verify `caddy list-modules` lists `dns.providers.duckdns` or `dns.providers.desec`. Use the matching [Caddyfile](../../infra/lan/Caddyfile.example) stanza and token environment variable. Choose Let's Encrypt as the ACME issuer. Set the listener to the private adapter, disable HTTP redirects and restrict the server to HTTP/1.1 and HTTP/2 for TCP-only operation. Verify the Caddy configuration with provider credentials available privately before starting. [DNS-01](https://caddyserver.com/docs/automatic-https#dns-challenge) does not require opening public ports.
- [ ] Verify the existing VM with `multipass info outcode-sandbox` and `multipass exec outcode-sandbox -- sudo docker ps`. Follow the [VM guide](../../infra/sandbox/README.md) and authenticate the VM's SSH host key. If the existing tunnel is absent, start it in a dedicated terminal with `ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:2359:127.0.0.1:2001 ubuntu@<vm-private-ip>`. Confirm loopback-only binding and rejection of unauthenticated requests. Require authenticated C++ 13.3.0, Python 3.12.3 and JavaScript 24.24.0. Keep live VM testing separate from cloud data, using only the isolated test database for local checks.
- [ ] Build the LAN configuration in an isolated process using `pnpm build`. Confirm the build-time deployment mode matches the LAN runtime. Run `powershell.exe -NoProfile -File .\scripts\start-lan.ps1 -CheckOnly`. Stop on any DNS, TLS, VM or binding warning.
- [ ] **Separate administrator approval required.** Review existing inbound rules. In elevated PowerShell, confirm the Caddy binary and adapter name, then manually create just the scoped [Windows Firewall rule](https://learn.microsoft.com/en-us/powershell/module/netsecurity/new-netfirewallrule). Do not accept a broad application firewall prompt. Do not open TCP 3000, 4001, 2359 or 5432.

```powershell
$caddy = (Get-Command caddy.exe -ErrorAction Stop).Source
New-NetFirewallRule -Name OutcodeLanHttps3443 -DisplayName 'Outcode LAN HTTPS 3443' -Program $caddy -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3443 -Profile Private -InterfaceType Wireless -RemoteAddress LocalSubnet
```

- [ ] After startup approval, launch `powershell.exe -NoProfile -File .\scripts\start-lan.ps1`. Verify TLS trust on another device, the exact LAN hostname and working Socket.IO before inviting participants. For shutdown, stop the launcher and SSH tunnel, verify listeners have closed and disable only the rule created above with `Disable-NetFirewallRule -Name OutcodeLanHttps3443`.

## 4E Live acceptance

Keep a private log of build ID, date, counts, HTTP statuses and pass/fail. Record no credentials or user content. Confirm each item before moving on.

- [ ] **AC-01 — Handoff.** A signed-in player generates a code at the Vercel `/lan-connect` page (201). Redeem on the trusted LAN HTTPS `/lan-login` page within 60 seconds (200). In another clean browser, replay the same code once (401), then verify expiry with a fresh unused code after 60 seconds (401). Submit an empty same-origin POST to each LAN password route `/api/auth/sign-in/email` and `/api/auth/sign-up/email` (403). Never supply a real password to LAN. Check matching user, avatar, draft and server-verified progress. Browser-check badges currently appear only online.
- [ ] **AC-02 — Integrity.** Run the first block through the online role's own connection, never as owner. Expect the online username, both hidden counts zero and both write privileges false. Repeat the object and constraint checks as owner. Verify the browser-check foreign keys reference only user and problem. Test rejected browser and simulated competitive writes with the isolated Phase 1 suite, never by creating fake live standings. Confirm online checks leave server solves unchanged.

```sql
SELECT current_user,
  (SELECT count(*) FROM problem_test_case WHERE "isHidden") AS hidden_cases,
  (SELECT count(*) FROM submission_case_result WHERE "isHidden") AS hidden_results,
  has_table_privilege(current_user, 'submission', 'INSERT') AS can_submit,
  has_table_privilege(current_user, 'match', 'UPDATE') AS can_change_match;
```

```sql
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE (conrelid = 'submission'::regclass AND conname IN
 ('submission_engine_not_browser_check','submission_competitive_authoritative_check'))
 OR (conrelid = 'browser_practice_check'::regclass AND contype = 'f');
SELECT relname, relrowsecurity FROM pg_class
WHERE oid IN ('problem_test_case'::regclass,'submission_case_result'::regclass,'code_draft'::regclass);
```

- [ ] **AC-03 — PC off.** Stop LAN and power down the host. On another device, open the production URL and complete Run and Check for all three languages. Verify public samples only, wrong answers, syntax errors, loop termination, output caps and successful retry. With DevTools **Disable cache** unchecked, reload and run again. Expect zero additional bytes for both runtime directories. Inspect page and API payloads for public data only. Same-origin POST requests to `/api/submissions` and `/api/matches` must each return 503.
- [ ] **AC-04 — Code Rush.** Restart only the approved LAN setup. Run private matches with 2, 4 and 8 real players. Verify countdown, live updates, reconnection, time limits, genuine Piston grading across all three languages and immutable final standings. Confirm a completed accepted submit has `engineMode=piston`, `isSimulated=false` and a match ID. Verify the same account later shows Solved (Server Verified) on Vercel.
- [ ] **AC-05 — Exposure and preservation.** Inspect local listener addresses, firewall profiles, router mappings and DNS records. On a second private device verify only Caddy 3443 is reachable among Outcode ports. Confirm the LAN URL is unavailable from cellular data. Do not rely on this one check alone. Confirm no public forwarding, tunnel, exposed IPv6 listener or broad inbound allowance. Verify the local environment file still targets loopback `outcode` without revealing credentials. Under the test-only rule, leave its migration count unverified unless an independently supplied record establishes it.

**Release decision** — keep live acceptance pending until all five checks have evidence and the operator approves release.
