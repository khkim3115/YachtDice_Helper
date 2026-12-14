# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Yacht Dice (요트다이스) web game with an **optimal-EV helper engine**, online multiplayer, and a leaderboard. React 19 + Vite + TypeScript front end; Supabase (Postgres + Realtime) backend for multiplayer; a separate Electron tray app in `desktop/`. Code comments are in Korean.

## Commands

```bash
npm install
npm run dev            # vite dev server → http://localhost:5173 (PWA/service worker DISABLED here)
npm test               # vitest run — pure-logic tests (scoring, probability, solver sanity)
npm run test:watch     # vitest watch
npm run typecheck      # tsc --noEmit
npm run build          # prebuild regenerates V.bin + V.additional.bin, then tsc --noEmit + vite build → dist/
npm run preview        # serve the build; use this (not dev) to test PWA install / offline
npm run build:table    # ~10s, backward-induction precompute → public/V.bin (Node, via tsx)
npm run build:table:additional   # ~65–75s, additional-ruleset table → public/V.additional.bin (~4 MiB)
npm run check:table    # do the committed tables and public/V.meta.json match the current sources? (the tray build runs the same check)
npm run generate-pwa-assets   # regenerate public/ icons from public/icon.svg
```

Run a single test: `npx vitest run src/engine/probability.test.ts` (or `-t "<name pattern>"` for one case).

Desktop tray app (own `package.json`/`node_modules`; runtime is self-contained, but `npm start` and the electron-builder `beforePack` hook (`scripts/before-pack.cjs`, so any `npm run dist` or `npx electron-builder` run) bundle `../src/engine` into `vendor/yd-engine.js` via esbuild and ship `../public/V*.bin` through electron-builder `extraResources`; the hook also fails the build when a `files`/`extraResources` source is missing, which electron-builder itself skips silently):
```bash
cd desktop && npm install && npm start    # run the Electron tray app
cd desktop && npm run dist                 # build installer → desktop/release/*.exe
cd desktop && npm run test:helper          # helper renderer tests (hidden window, real popup.html), once per scale 1x/2x/3x (macOS: OS scale only, Chromium ignores the forced scale there); YD_SCALES=1.5 for one scale
```

CI runs `test:helper` on PRs that touch `desktop/`, `src/core`, `src/engine`, `src/precompute`, `public/V*.bin`, `public/V.meta.json` or `scripts/table-meta.cjs` (`.github/workflows/desktop-check.yml`, Windows), and again before packaging in `desktop-release.yml` (Windows and macOS).

## The helper engine (the core, non-obvious part)

The helper computes a **true whole-game optimal expected value** via a two-stage DP. Understanding the split between the two stages is essential before touching `src/core` or `src/engine`:

1. **Offline precompute** (`src/precompute/buildValueTable.ts`, Node-only): backward induction over all `2^12 × 64 = 262144` between-turn states (filled-category bitmask × capped upper subtotal 0..63). Writes the value function `V` to `public/V.bin` (~1 MB `Float32Array`). `V(s)` depends only on states with one more category filled, so it's solved in a single popcount-descending pass.

2. **Runtime within-turn DP** (`src/engine/withinTurnDP.ts`): per decision, a light DP over the 252 dice multisets and the keep subsets. **One recursion is reused three ways** — full-game value, per-category EV, and combo probabilities — by swapping only the 0-reroll *leaf* values (see `solveLayers`). The public entry point is `createAdvisor(V, rules).advise(card, dice, rerollsLeft)` in `src/engine/advisor.ts`; the UI calls nothing else.

### Invariants you must not break

- **`CATEGORY_IDS` order in `src/core/rules.ts` is the V.bin bit index (0..11).** Reordering it silently corrupts every cached value. The comment there says so — heed it.
- **The state packing in `src/core/stateIndex.ts` (`packState`, `UPPER_LEVELS`) is the byte layout of V.bin.** Precompute and runtime must agree exactly.
- **Changing anything the precompute imports invalidates the tables** (today `src/core/{rules,dice,scoring,stateIndex}.ts`, `src/engine/{optimalLeaf,withinTurnDP}.ts` and `src/precompute/`; any `RuleConfig` field counts). Rerun both `npm run build:table` and `npm run build:table:additional` and commit `public/V.bin`, `public/V.additional.bin` and `public/V.meta.json` together, or the helper's advice will be wrong but plausible. `prebuild` regenerates the tables before every `npm run build`, but `npm run dev` uses the committed files as-is.
- `src/core/dice.ts` holds the static multiset combinatorics (hand/keep enumeration, transition probabilities) shared by precompute and runtime — treat its index mappings as a frozen contract too.
- The tray app ships the **committed** `public/V*.bin` (desktop CI doesn't regenerate them). `build:table` also writes `public/V.meta.json` (`scripts/table-meta.cjs`: sha256 of each table plus of every source the precompute imports, CRLF normalized), and `desktop/scripts/build-engine.cjs` fails the tray build (and so the PR check and release CI) when the meta doesn't match the current sources or tables. A comment-only edit to those sources trips it too: regenerate (same bytes) and commit the new meta.
- **Table known values have one home: `KNOWN` in `desktop/scripts/build-engine.cjs`** (empty-card value per preset and one advice probe each). After an intentional rule change, update `KNOWN` only. It is injected into the bundle as `YDEngine.TABLE_SANITY`, which `popup.html` (table load check) and `main.js` (`YD_SMOKE`) read; the expectations in `test-helper.page.js` are ordinary test data.
- **`src/core` and `src/engine` must not import npm packages.** The tray bundles them with desktop's own esbuild and desktop CI has no root `node_modules`; `build-engine` fails if the bundle pulls a package in.
- The tray re-implements the helper *gating* (`helperUsed`, helper-allowed rooms) inline in `desktop/popup.html`. Keep it in sync with `gameStore.ts`/`MpGameOver.tsx`.

`src/core/rules.ts` is the single source of truth for categories, scoring rules, and dice/roll counts — `core`, `engine`, `precompute`, and `ui` all import from it.

## Layering

```
src/core/      Pure game logic, UI-agnostic, the test target (rules, dice, scoring, gameState, stateIndex)
src/engine/    Pure helper engine, UI-agnostic (advisor, withinTurnDP, optimalLeaf, valueTable, probability, simulate)
src/store/     Zustand stores + React hooks — the only stateful glue between engine and UI
src/ui/        React components (presentational; pull state from stores)
src/lib/       Supabase client + leaderboard·chat·feedback API
src/precompute/  Node-only V.bin builder
```

`core` and `engine` have **no React/DOM imports** and are unit-tested in a `node` vitest environment (`src/**/*.test.ts`).

### Stores (Zustand)
- `appStore.ts` — lightweight client routing via a `screen` enum (`home`/`solo`/`lobby`/`mpgame`/`leaderboard`); `main.tsx` switches on it. No react-router.
- `gameStore.ts` — solo game state, settings, theme, and the helper tables per rule preset (`tables[preset]`, #78). Tracks `helperUsedThisGame` (gates leaderboard eligibility — helper-assisted scores are blocked from submission client-side; `submit_score` has no helper field). `loadTable(preset?)` lazy-loads that preset's table (default: the solo preset; multiplayer passes the room's preset) and builds its advisor with that preset's rules; `useAdvice` reads the board preset's slot.
- `multiplayerStore.ts` — read-only model of server state + thin RPC wrappers + Realtime subscription (see below).
- `useAdvice.ts` / `useBoard.ts` — hooks bridging stores to UI.

## Multiplayer (Supabase, server-authoritative)

The static front end (GitHub Pages) holds **no game authority**. All multiplayer mutations go through `SECURITY DEFINER` RPCs in `supabase/schema.sql`; clients cannot write tables directly (RLS blocks it), and dice are rolled by server RNG. `supabase/schema.sql` is the source of truth for the backend schema, RLS policies, and RPCs (`create_room`, `join_room`, `start_game`, `roll_dice`, `set_held`, `assign_category`, `leave_room`, `submit_score`, …).

- `multiplayerStore.ts` calls these via `supabase.rpc(...)` and mirrors `rooms`/`room_players` into local state through Realtime `postgres_changes`. It never writes tables itself.
- **Dice holds go through `src/lib/heldSync.ts`** (#82): within one roll the local hold choice wins over server snapshots, `set_held` calls are serialized (latest state coalesced), and rolling waits for them (`settle()`). Don't write `room.held` optimistically or call `set_held` directly. The tray has an inline copy (`createHeldSync` in `desktop/popup.html`) plus a refetch sequence guard; change both together.
- **Game over returns to the waiting room** (#83): the `return_to_lobby` RPC puts a finished room back to `lobby` (same code and members, chat channel kept). Each client keeps its own result screen until the player dismisses it, even if someone else already reset the room: web `resultOpen` + `result` snapshot + `mpScreenFor` in `multiplayerStore.ts`, tray `mpResultOpen` / `mpResult` / `mpTargetScreen` in `popup.html`. Keep the two in sync.
- **Kibitz (훈수, #84) and nudge (재촉, #85)** are per-room options (`rooms.kibitz_allowed` / `nudge_allowed`, set via `create_room`), but the features themselves are Realtime broadcasts `kibitz` / `nudge` on the same `room:<id>` channel as chat. The server only stores the options. Clients accept them only from room members, take display names from the member list (anyone who knows the channel name can broadcast), drop kibitz for a stale seat/round, and rate-limit nudges (5 s, both sides). Dice-hold kibitz (#97) is a separate broadcast `kibitz_hold` (`held[5]` plus the `roll` it targets), sent only after a roll with rerolls left and dropped when the roll, seat or round changes; it is display-only and never touches `room.held` / `set_held`. Nudges carry the sender's own phrase as `text` (#96, set in the waiting room, stored in `localStorage['yd_nudge_text']`); both sides clean it with the same rule (`src/lib/nudge.ts` `sanitizeNudgeText`, inline copy in the tray: 20 chars, `빨리!` when empty or missing for older clients). Unlike the helper, they don't affect leaderboard or averages. Web `multiplayerStore.ts` and tray `popup.html` use identical payloads and rules; change both.
- `src/lib/supabase.ts` manages an **anonymous** session (`ensureAnonSession`, idempotent). The anon key is public; security lives in RLS + RPCs. Never add the `service_role` key to client env.
- **Graceful degradation:** if `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are absent, `isSupabaseConfigured` is false, solo play works fully, and multiplayer UI is disabled. Local config goes in `.env.local` (gitignored); the GitHub Pages build reads them from repo **Variables** (not Secrets) in `.github/workflows/deploy.yml`.
- Anonymous sign-ins must be enabled in the Supabase dashboard, else joining throws "Anonymous sign-ins are disabled". Korean user-facing error strings are mapped in `multiplayerStore.ts` (`ERROR_KO`).
- **Leaderboard (#111)** has two views per rule preset: the `leaderboard` table (all records, Top 10) and the `leaderboard_best` view (one best record per nickname, compared as `lower(btrim(nickname))`). `submit_score` deletes only rows that are in neither, so other players' bests survive when one player fills the Top 10. Players are identified by nickname only (tray solo submits without a session, so `user_id` is often null). Web `src/lib/leaderboard.ts` and tray `popup.html` each have an `LB_SOURCE` map; change both.
- **Room rule display (#114)**: multiplayer game and result screens always show the room's rule (web `RuleTag` in `TurnBanner`, `MpGameOver` and the mini view; tray `#mp-rule`, `#mp-over-rule` via `setRuleChip`), and the tray shows the additional rule's lower-four progress like the web scorecard. Room creation starts from the last created room's rule, `localStorage['yd_mp_rule']` on both sides (web `src/lib/mpRulePref.ts`, tray `loadMpCreatePreset`); change both.

## PWA / offline

`vite.config.ts` configures `vite-plugin-pwa`. The Workbox `globPatterns` **includes `bin`** so `V.bin` is precached — the app (and helper) work fully offline after first load. Service worker registration is centralized in `src/ui/PwaStatus.tsx` (`registerType: 'prompt'`, manual register); `InstallButton.tsx` handles `beforeinstallprompt`. The SW is off in `dev` — verify install/offline with `npm run build && npm run preview`.

**Updates (#113):** `PwaStatus` is mounted once at the root (`main.tsx`), checks for a new SW every 30 min and when the page becomes visible, and publishes state to `src/store/updateStore.ts` (the settings panel's version row reads it; `__BUILD_ID__` comes from `vite.config.ts` `define`). A waiting version is applied automatically only when nothing would be lost (`src/lib/autoUpdate.ts`: no solo game in progress, not in a room, no feedback being typed), and only when the page is hidden or the user moves into a safe state; the screen is restored after the reload via `sessionStorage['yd_resume_screen']`. `apply` also reloads on `controllerchange`, because workbox-window skips the reload in a session whose first load had no controlling SW. Verify with two builds and `vite preview` (build A, load, rebuild B, check), since `dev` has no SW. The tray shows its version in the menu header and the popup's `?` help screen; `desktop/update-info.cjs` (pure, tested by `scripts/test-update-info.cjs`, which `npm run test:helper` runs first) computes the view that `main.js` sends as `yd-update`, and the popup's button sends `yd-install-update` (Windows installs the downloaded update, macOS opens the latest dmg after a GitHub release check).

**Mobile layout (#98):** at ≤820px the dice tray (`src/ui/TrayPanel.tsx`) is fixed to the bottom and publishes its height as `--tray-h` (the `.app.has-tray` bottom padding, chat FAB and toasts are offset by it); at ≤640px the header becomes two rows and help / patch notes / feedback / install move into the `⋯` menu (`HeaderMoreMenu.tsx`, install prompt state shared via `installPrompt.ts`). The wrappers are `display: contents` on desktop, so wide layouts are unchanged. Every `:hover` rule in `src/index.css` must sit inside `@media (hover: hover)`, and `THEME_COLORS` (`src/lib/themeColor.ts`) must match the `index.html` first-paint script and `--bg-1`; `src/ui/mobile.test.ts` enforces both.

Personal average-score stats live in `localStorage['yd_avg_stats']` / `['yd_avg_include']` (per mode·rule-preset bucket + the "include in average" default toggle); the pure aggregation logic is `src/core/averageStats.ts` (unit-test target) with the localStorage bridge in `src/store/averageStorage.ts` — the desktop tray app reimplements the same rules inline in `desktop/popup.html` (same keys, no shared code). Both show the average with 2 decimals and wrap only between items (average, games, best): web `formatAverage` + `src/ui/AvgItems.tsx`, tray `renderAvgLine` (result screens: average / games and best / this-game badge on separate lines). Change both.

## Deployment

Push to `main` → `.github/workflows/deploy.yml` runs `npm run build` (which regenerates V.bin via `prebuild`) and publishes to GitHub Pages. `base: './'` in `vite.config.ts` keeps it working under a sub-path, so Vercel (build `npm run build`, output `dist`) works too without changes.

## Patch notes (changelog)

In-app patch notes live in `src/data/changelog.ts` — the single source of truth for user-facing release notes (a pure module, no React). `CHANGELOG[0]` is the newest entry and drives `LATEST_VERSION`. The header 📋 button opens `src/ui/PatchNotesModal.tsx` (master–detail: version list → per-version detail grouped by change type). `appStore.ts` tracks `seenVersion` in `localStorage['yd_seen_version']`; an entry is "NEW" when it's newer than `seenVersion` (`unseenCount`), and the modal auto-opens once for **returning** users after `LATEST_VERSION` rises — first-time visitors only get the latest flagged, no auto-popup. To ship notes, prepend one entry to `CHANGELOG`; that bump is what fires the NEW badge/auto-popup. The changelog version is deliberately **decoupled** from `package.json`.

## Contributing & releases

See `CONTRIBUTING.md`. Trunk-based: one issue → one `<type>/<issue>-<slug>` branch off `main` → PR (`Closes #n`) → **squash merge** (every `main` push auto-deploys). Deploy and *announce* are separate concerns: announce by prepending a `CHANGELOG` entry (bump the web-facing version, tag `web-vX.Y.Z`) once a batch of merges is worth a patch note. The web version lives in `changelog.ts`; the desktop tray versions independently in `desktop/package.json` (`tray-vX.Y.Z`).

The tray ships by **publishing a GitHub Release**, not by merging: bump `desktop/package.json` + `package-lock.json` (electron-updater compares that semver; no bump = no update) → optional dry run `gh workflow run desktop-release.yml --ref <branch>` → squash merge → annotated tag(s) on the merge commit → `gh release create tray-vX.Y.Z --verify-tag --latest`, after which `desktop-release.yml` attaches `latest.yml`/exe/blockmap/dmg. **`web-vX.Y.Z` is a bare tag — never create a GitHub Release for it**: it would become `/releases/latest` and break tray auto-update plus the `releases/latest/download/…` links. Full steps in `CONTRIBUTING.md` (트레이 앱 릴리스).

## Sanity checks (in tests)

`probability.test.ts` cross-checks combo odds against known literature values; `solver.test.ts` verifies simulated optimal play converges to the table's predicted mean. For this default ruleset the **optimal expected average ≈ 191.8** (printed by `build:table` from the empty-card state). A large drift there signals a broken rule/index change.

The **additional** ruleset has its own table `public/V.additional.bin` (state space expanded by 2 history bits — `yachtFifty` × `lowerAlive` — so `STATE_COUNT_ADDITIONAL = 262144 × 4`, see `stateIndex.ts`) with **optimal expected average ≈ 227.2** (printed by `build:table:additional`). `additionalSolver.test.ts` checks its simulated optimal play converges to that baseline, mirroring `solver.test.ts`.
