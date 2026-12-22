# outcode

**Code together. Compete better.**

outcode is a multiplayer programming arena in development for students, friends and programming clubs.

## Phase 01 — Foundation and landing page

Phase 01 includes a responsive landing page with the Cherry Protocol identity, dark and light themes, an 18-second scripted Code Rush match, six mode previews, FAQs and room and sign-in dialogs.

Room settings and code formatting run locally. Players are fictional, and accounts, multiplayer, code execution and server-side storage are pending. The site starts in dark mode and saves only the selected theme in browser storage.

## Local development

Use Node.js 22.13 or newer and pnpm 11.25.0, as pinned in the root manifest. From this directory, run

```sh
pnpm install
pnpm dev
```

If pnpm is unavailable, use `npx pnpm@11.25.0 install` and `npx pnpm@11.25.0 dev`. In Windows PowerShell, use `npx.cmd` if script execution is restricted.

Open [localhost on port 3000](http://localhost:3000) or the address shown in the terminal. Phase 01 serves fonts locally and requires no environment variables or backend services.

| Root command        | Purpose                                               |
| ------------------- | ----------------------------------------------------- |
| `pnpm dev`          | Start Next.js in development                          |
| `pnpm lint`         | Run ESLint with zero warnings allowed                 |
| `pnpm typecheck`    | Generate route types and run strict TypeScript checks |
| `pnpm format`       | Format source and documentation with Prettier         |
| `pnpm format:check` | Check formatting without writing files                |
| `pnpm build`        | Make the production build                             |
| `pnpm start`        | Serve an existing production build                    |

## Stack and structure

Next.js App Router, React, strict TypeScript, Tailwind CSS, Motion for React, Lucide React and locally served Fontsource variable fonts. The pnpm workspace currently contains one app.

| Path                       | Responsibility                                      |
| -------------------------- | --------------------------------------------------- |
| `apps/web/public/branding` | PNG logo, SVG marks and favicon                     |
| `apps/web/src/app`         | Page composition, layout, metadata and font imports |
| `apps/web/src/components`  | Shared UI, layout and landing page components       |
| `apps/web/src/config`      | Typed mode catalog, FAQ, steps and navigation       |
| `apps/web/src/hooks`       | Match preview clock and lifecycle                   |
| `apps/web/src/styles`      | Theme, responsive layout and interaction styles     |
| `docs`                     | Architecture, design system and phase plan          |

## Roadmap

Planned features include authentication, profiles, a dashboard, private rooms, real-time matches, code execution, rankings and clubs.

See the [roadmap](docs/roadmap.md), [architecture](docs/architecture.md) and [design system](docs/design-system.md).
