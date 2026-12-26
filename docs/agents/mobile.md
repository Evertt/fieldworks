# The mobile app

Read before you change `src-tauri/`, `src/mobile/`, or a `*.remote.ts` or file route that a bundled
page calls: the engineer and customer portals', the planner's, and the office's and its modules'.

A test app (Tauri 2) of the engineer portal, the customer portal, the planner's pages for a phone
(`src/routes/(planner)`) and, under their More tab, the office's: who signs in decides which one opens
(`getAppHome`). Its pages are in the app itself: a static build of `src/routes/(field)`,
`src/routes/(customer)`, `src/routes/(planner)`, `src/routes/(app)` and `/login` (`pnpm build:mobile`, `ADAPTER=mobile` in `vite.config.ts`), not the
hosted site in a webview. The data is the server's, through the same remote functions.

## How it works

- **Routes**: `scripts/mobile-routes.ts` links the bundled ones into `.svelte-kit/mobile-routes`,
  with the app's own from `src/mobile/routes` (`/` and `/q/[token]`). As the app starts at `/` itself, the dashboard is at `/dashboard` there
  (`dashboardHref`). A page elsewhere is a 404 in the app. Vite resolves the links, so remote functions keep their ids (a hash of the file's path).
- **Hooks**: a mobile build has its own (`src/mobile/hooks.{client,server}.ts`). The server's run
  only while building, to render the one empty page.
- **Requests**: SvelteKit calls `/_app/remote/…` on the page's origin, and its server refuses a call
  from another. `src/mobile/transport.ts` hands those calls to `src-tauri/src/backend.rs`, which sends
  them to the one server the app was built for (`MOBILE_BACKEND`), with that server's origin.
- **The session** cookie is kept by the native side (`src-tauri/src/vault.rs`: the Keychain on iOS);
  the page can't read it. A new path or cookie the pages need has to be let through in `backend.rs`.
- **Plain forms** (signing out, switching organization: not enhanced, so the page loads afresh) are
  all sent to `/login?/remote=…` (`src/mobile/forms.ts`), whichever page they're on: the only page
  `backend.rs` lets a form through to.
- **The office's pages** are the office's own, on any screen. What differs in the app asks
  `__MOBILE_BACKEND__`: the planner's tab bar at the foot, the header that stays at the top, and what a webview
  can't do is left out (printing: `<PrintButton>`; saving a file the page makes; the wiki). `<body>` has
  `data-touch`, so every page has a phone's tap sizes. A URL that's read outside the app (a QR code, an
  integration's address) starts with `serverOrigin()` (`#lib/server-origin.ts`), never the page's origin.
  What sticks to an edge of the screen keeps clear of the bars with `--app-bar-height` and `--tab-bar-height`.
- **Files**: photos (`/photos/<id>`) load through the `backend:` scheme (`src/mobile/files.ts`); a
  document (`/documents/…/<id>`, `/invoices/<number>/pdf`) opens in the system's own viewer (`src-tauri/src/preview.rs`). Both
  sides fetch only the routes in `src/mobile/files.json`: a new route that serves files goes in
  there (`src/tests/unit/documents.spec.ts` compares them). Installed apps know the routes they
  were built with.
- **Without a connection** (`src/mobile/offline.ts`) the app shows the server's last answer to each
  query (but offers and the search's), at most a week old, with a bar that says since when. Only what was opened before is there,
  photos and documents aren't. Only the installed engineer app's explicit note queue stores writes. See [offline notes](../plans/my24service/offline.md). The server says whose an answer is
  (`x-app-scope`, `#lib/server/mobile-app.ts`), so another user's or organization's never shows.

## Installed apps lag behind the server

An installed app calls the server with the ids, arguments and answers of the day it was built.

- `src/mobile/remotes.json` lists the remote functions installed apps call; a build adds to it, and
  `scripts/mobile-remotes.spec.ts` fails when one is gone. Keep it where it is, under its name.
- That spec doesn't see other arguments or another shape of answer. Add optional arguments and new
  fields only; for anything else, make a new function and keep the old one.
- When that can't be: raise `APP_API` (`src/lib/mobile-app.ts`), release the app, and once everyone can
  have it raise `OLDEST_APP_API`. The server then refuses older apps, which ask for the update.

## Building

```sh
export MOBILE_BACKEND=http://localhost:4310    # the server's origin; https unless it's this machine
pnpm mobile:ios                                # for the simulator
APPLE_DEVELOPMENT_TEAM=<id> pnpm mobile:ios --device    # signed, onto the connected iPhone
pnpm mobile:android                            # a debug build, onto the connected phone or emulator
cargo test --manifest-path src-tauri/Cargo.toml --lib    # after a pnpm build:mobile
```

The script makes the Xcode project (`src-tauri/gen/apple`, not in git) the first time, and puts our icon
in it: after changing `icon.svg`, run `pnpm tauri icon src-tauri/icon.svg`. A free team's signature
lasts seven days. The simulator build wants the runtime of Xcode's own iOS version. The server is a production
build (`pnpm build`, then `ORIGIN=$MOBILE_BACKEND pnpm preview --port 4310`).

**Android** (`scripts/mobile-android.ts`): the same app, from a project the script makes in
`src-tauri/gen/android` (not in git), with our icon, the camera's and location's permissions and no backup of the
session. It wants Android Studio's SDK with an NDK, and `rustup`'s Android targets, which the first run
adds. The phone's `localhost` is led to this Mac's (`adb reverse`). It was tried in an emulator only
(signing in, the engineer's pages, going back, the camera, a link that leaves the app).

## Not there yet

The wiki, reporting a bug, changes made without a connection (but notes), push (it needs
a paid Apple team), and signing for a store. Elsewhere than on iOS the session is a plain
file, and a PDF shows in the page.

**Links that leave the app** (`tel:`, `mailto:`, `https:`): the webview does nothing with them, so
`src-tauri/src/links.rs` hands them to iOS, or on Android to the opener plugin. A plain link is enough in a page.
