# The mobile app

Read before you change `src-tauri/`, `src/mobile/`, or what the engineer portal asks of the server
outside its remote functions.

A test app (Tauri 2) of the engineer portal. Its pages are in the app itself: a static build of
`src/routes/(field)` and `/login` (`pnpm build:mobile`, `ADAPTER=mobile` in `vite.config.ts`), not the
hosted site in a webview. The data is the server's, through the same remote functions.

## How it works

- **Routes**: `scripts/mobile-routes.ts` links the bundled ones into `.svelte-kit/mobile-routes`,
  with the app's own from `src/mobile/routes` (`/`, `/q/[token]`). A page elsewhere is a 404 in the
  app. Vite resolves the links, so remote functions keep their ids (a hash of the file's path).
- **Hooks**: a mobile build has its own (`src/mobile/hooks.{client,server}.ts`). The server's run
  only while building, to render the one empty page.
- **Requests**: SvelteKit calls `/_app/remote/…` on the page's origin, and its server refuses a call
  from another. `src/mobile/transport.ts` hands those calls to `src-tauri/src/backend.rs`, which sends
  them to the one server the app was built for (`MOBILE_BACKEND`), with that server's origin.
- **The session** cookie is kept by the native side, in the app's data folder; the page can't read
  it. A new path or cookie the pages need has to be let through in `backend.rs`.
- **Files** (`/photos/<id>`, `/documents/<id>`) load through the `backend:` scheme
  (`src/mobile/files.ts`).

## Installed apps lag behind the server

An installed app calls the server with the ids and arguments of the day it was built. Moving or
renaming a `*.remote.ts` file or function the portal uses, or making an argument required, breaks it.
Before the app has users, it needs a check of the oldest version the server still answers.

## Building

```sh
export MOBILE_BACKEND=http://localhost:4310    # the server's origin; https unless it's this machine
pnpm mobile:ios                                # for the simulator
APPLE_DEVELOPMENT_TEAM=<id> pnpm mobile:ios --device    # signed, onto the connected iPhone
cargo test --manifest-path src-tauri/Cargo.toml --lib    # after a pnpm build:mobile
```

The script makes the Xcode project (`src-tauri/gen/apple`, not in git) the first time, and puts our icon
in it: after changing `icon.svg`, run `pnpm tauri icon src-tauri/icon.svg`. A free team's signature
lasts seven days. The simulator build wants the runtime of Xcode's own iOS version. The server is a production
build (`pnpm build`, then `ORIGIN=$MOBILE_BACKEND pnpm preview --port 4310`).

## Not there yet

The customer portal, reporting a problem, the wiki, work without a connection, push, the native QR
scanner, the session in the Keychain, Android, and signing for a device or a store. A PDF shows only
as iOS draws one inside a page (its first page, unscaled): it needs the system's own viewer.
