# Outcode Shared Supabase Free Setup Guide (Phase 1 & Phase 2)

Manual one-time setup guide for provisioning Outcode's shared **Supabase Free** (`ap-southeast-1` Singapore, ₱0/month, no credit card) database, private avatar bucket, and least-privilege PostgreSQL roles.

> [!IMPORTANT]
> **Do not run migrations against your local dev database** using these instructions. Keep `apps/web/.env` pointed at local Docker Compose (`127.0.0.1:5432/outcode`). Use Supabase credentials strictly in Vercel Project Settings (Online Practice) and your untracked local `apps/web/.env.lan` (LAN Multiplayer).

---

## 1. Create Supabase Free Project (₱0, No Card)

1. Sign in at `https://supabase.com` and create a new project on the **Free** plan.
2. Select region **Southeast Asia (Singapore) — `ap-southeast-1`**.
3. Save the owner `postgres` database password in a password manager (used only for migrations/seeding via `DIRECT_URL`, never for runtime apps).
4. Note your 20-character **Project Reference** (`<project-ref>`) and **Supavisor Pooler Host** (e.g., `aws-0-ap-southeast-1.pooler.supabase.com`) from **Connect → Connection String**.

---

## 2. Create the Private Avatar Storage Bucket

1. Open **Storage → New bucket**.
2. Set:
   - **Name:** `avatars`
   - **Public bucket:** **OFF (Private)**
   - **File size limit:** `5 MB`
   - **Allowed MIME types:** `image/webp`
3. Do **not** create any public/anon RLS policies on `storage.objects` for `avatars`. Outcode accesses this bucket exclusively server-side with `SUPABASE_SERVICE_ROLE_KEY` through authenticated `/api/avatar/[filename]` and `/api/rooms/[code]/members/[userId]/avatar` routes.
4. Copy **Project URL** (`SUPABASE_URL`) and **Service Role Key** (`SUPABASE_SERVICE_ROLE_KEY`, server-only — never `NEXT_PUBLIC_`) from **Project Settings → API**.

---

## 3. Run Additive Migrations & Seed the 119-Problem Catalog

From a temporary local shell (do not save owner credentials in `.env`), run Prisma migrations and seed against Supabase's **Session Pooler (`:5432`)** owner URI:

```powershell
$env:DIRECT_URL = "postgresql://postgres.<project-ref>:<owner-password>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require"
$env:DATABASE_URL = $env:DIRECT_URL
pnpm db:migrate
pnpm db:seed
Remove-Item Env:DIRECT_URL, Env:DATABASE_URL
```

Verify that `119` published problems and `880` active test cases were seeded cleanly.

---

## 4. Provision Least-Privilege Roles (`roles.sql`)

1. Open **Supabase SQL Editor** (runs as the owner `postgres` role).
2. Paste and execute [`infra/supabase/roles.sql`](roles.sql).
3. Immediately assign two **distinct, 32+ character random passwords** (percent-encode any special URL characters in connection strings):

```sql
ALTER ROLE outcode_online_practice WITH PASSWORD '<random-online-practice-password>';
ALTER ROLE outcode_lan_host WITH PASSWORD '<random-lan-host-password>';
```

### Role Connection Strings (Supavisor Format)

Supavisor requires `<role>.<project-ref>` as the PostgreSQL username:

| Environment / Service                                  | Role                      | Supavisor Port & Mode                                           | Connection String Template                                                                                                                       |
| :----------------------------------------------------- | :------------------------ | :-------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Vercel Hobby (`@outcode/web`)**                      | `outcode_online_practice` | `:6543` (Transaction Mode)                                      | `postgresql://outcode_online_practice.<project-ref>:<pw1>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require` |
| **LAN Host (`@outcode/web`)**                          | `outcode_lan_host`        | `:6543` (Transaction Mode)                                      | `postgresql://outcode_lan_host.<project-ref>:<pw2>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require`        |
| **LAN Host (`@outcode/realtime` & `@outcode/worker`)** | `outcode_lan_host`        | `:5432` (Session Mode — required for `LISTEN/NOTIFY` over IPv4) | `postgresql://outcode_lan_host.<project-ref>:<pw2>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require`                       |
| **Manual Migrations / Seed ONLY**                      | `postgres` (owner)        | `:5432` (Session Mode)                                          | Passed ephemerally as `DIRECT_URL` during deploys; never stored in Vercel runtime or `.env.lan`                                                  |

---

## 5. Required Environment Variables (Phase 1 & Phase 2)

| Variable                    | Local Dev (`apps/web/.env`)                       | Vercel Online Practice (`online_practice`)    | LAN Host (`apps/web/.env.lan`, `lan_multiplayer`)            |
| :-------------------------- | :------------------------------------------------ | :-------------------------------------------- | :----------------------------------------------------------- |
| `OUTCODE_DEPLOYMENT_MODE`   | `local_dev` _(default)_                           | `online_practice` _(required on Vercel)_      | `lan_multiplayer`                                            |
| `BETTER_AUTH_URL`           | `http://127.0.0.1:3000`                           | `https://<app>.vercel.app` _(HTTPS required)_ | `https://<sub >.duckdns.org:3443` _(HTTPS required)_         |
| `BETTER_AUTH_SECRET`        | Local 32+ char secret                             | Vercel 32+ char secret (#1)                   | Distinct LAN 32+ char secret (#2)                            |
| `LAN_HANDOFF_PEPPER`        | _(optional)_                                      | Shared 32+ char HMAC pepper                   | Same 32+ char HMAC pepper as Vercel                          |
| `DATABASE_URL`              | `postgresql://outcode:...@127.0.0.1:5432/outcode` | `outcode_online_practice` (`:6543`)           | `outcode_lan_host` (`:6543` Web / `:5432` Realtime & Worker) |
| `DIRECT_URL`                | _(optional — falls back to `DATABASE_URL`)_       | _(omit from runtime)_                         | _(optional — Session `:5432` for migrations only)_           |
| `PG_POOL_MAX`               | `10` _(default)_                                  | `2` _(default when `VERCEL=1`)_               | `6`                                                          |
| `REALTIME_PUBLIC_URL`       | `http://127.0.0.1:4001` _(default)_               | _(omit — realtime disabled)_                  | `https://<sub >.duckdns.org:3443`                            |
| `REALTIME_TRUST_PROXY_HOPS` | `0` _(default)_                                   | _(omit)_                                      | `1` _(behind local Caddy on `127.0.0.1`)_                    |
| `AVATAR_STORAGE_DRIVER`     | `local` _(default)_                               | `supabase` _(required)_                       | `supabase`                                                   |
| `SUPABASE_URL`              | _(unset)_                                         | `https://<project-ref>.supabase.co`           | `https://<project-ref>.supabase.co`                          |
| `SUPABASE_SERVICE_ROLE_KEY` | _(unset)_                                         | `<service-role-key>` _(server-only)_          | `<service-role-key>` _(server-only)_                         |
| `SUPABASE_AVATAR_BUCKET`    | _(unset)_                                         | `avatars`                                     | `avatars`                                                    |

### Phase 2 Database Isolation Guarantees (`infra/supabase/roles.sql`)

- **`problem_test_case` RLS:** `outcode_online_practice` sees strictly `isHidden = false` rows (`0` hidden rows returned by PostgreSQL itself). Aggregate hidden-test counts are served solely via the read-only `problem_revision_hidden_counts` view (integer count only, zero inputs/outputs).
- **`submission_case_result` RLS:** `outcode_online_practice` sees strictly `isHidden = false` rows.
- **Revoked Multiplayer & Queue Tables:** `outcode_online_practice` has **zero privileges** on `room`, `room_member`, `match`, `match_participant`, `match_problem`, `execution_job`, and `integrity_event`.
- **Split `lan_auth_handoff` Grants:** `outcode_online_practice` has `SELECT, INSERT, DELETE` only (cannot redeem/update); `outcode_lan_host` has `SELECT, UPDATE` only (cannot insert/forge new handoff codes).

---

## 6. Reversibility & Backups

- **Role rollback:** Run [`infra/supabase/revoke-roles.sql`](revoke-roles.sql) as `postgres`.
- **Schema rollback:** See the rollback SQL header in `apps/web/prisma/migrations/20261226120000_phase_1_hybrid_supabase_foundation/migration.sql`.
- **Manual backups (Supabase Free has 0-day automatic backups):** Run periodic `pg_dump` against `DIRECT_URL` into an encrypted local archive.
