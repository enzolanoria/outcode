# Architecture

## Current system

The pnpm root delegates web tasks to `@outcode/web`. Workspace patterns include `apps/*` and `packages/*`. Add shared packages when they have a consumer. Phase 01 consists of the frontend.

The App Router root layout imports local fonts, CSS and metadata. The home page and footer render as Server Components. The page passes server-rendered sections through the motion and preview providers as children. Client boundaries handle navigation, dialogs, FAQs, mode selection and motion. Build-time content includes the footer year, so a fresh build picks up a new year.

- `components/ui` owns reusable controls, the native modal dialog, motion settings and disclosure behavior.
- `components/layout` owns the sticky header and footer.
- `components/landing` owns mode artwork, match rendering, the commit graph, and preview flows.
- `config/content.ts` centralizes the brand name, copy and typed mode definitions. Mode identifiers link cards, artwork and the setup picker. `config/match-preview.ts` defines the scripted match timing shared by the clock, editor and results.
- `styles/globals.css` defines Tailwind theme tokens. Section styles are split by feature. Use `@/` for imports from `src`.

## Theme preference

Dark mode is the CSS default. A small script in the root layout checks `outcode-theme` before first paint. It may add `data-theme="light"` to the root, so hydration tolerates that attribute difference on `html`. The navigation button updates the attribute and saves the preference. Both icons and their accessible names follow the CSS selector. If storage is unavailable, switching still works until reload.

## Preview boundaries

The match clock in `hooks/use-preview-clock.ts` advances only while the preview is visible, the tab is active and playback is enabled. Effect cleanup clears its interval and listeners. Reduced motion initially shows the accepted solution. A manual play control remains available.

The editor displays a fixed C++ starter template and types the final statements. The three illustrative input pairs are (5, 0), (3, 4) and (−2, 0). Subtracting instead of adding fails the middle case. The sequence replaces the operator, shows passing tests, awards bytepilot the win and resets. No compiler, submission, interactive editor or judge is connected.

One provider switches the contents of a single native dialog. Joining formats up to six ASCII letters or digits as `ABC-123`. This provisional format is held in component state.

## Future boundaries

The planned backend would live in a separate app and use NestJS, PostgreSQL and Prisma for durable accounts and results. Socket.IO would connect room members to server-owned match state. Redis could support transient room state and coordination. Agree on typed event contracts and reconnection semantics before creating a shared package.

A future host would configure a private room, then invite players. The server would validate membership and own start times, deadlines, accepted submissions and rankings. The web client would render snapshots and updates and request a fresh snapshot after reconnecting. Browser timers and preview statuses must never decide a competitive outcome.

The intended execution path uses BullMQ for queued work and an isolated Judge0 service for evaluation. Only trusted backend results should advance match state. Isolation, resource limits, authentication, authorization and retention policies require review before accepting any user code. None of this infrastructure is installed.
