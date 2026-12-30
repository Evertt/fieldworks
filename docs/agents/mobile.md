# The mobile app

Read before you change `src-tauri/`, `src/mobile/`, or a `*.remote.ts` or file route that a bundled
page calls: the engineer and customer portals', the planner's, and the office's and its modules'.

A test app (Tauri 2) of the engineer portal, the customer portal, the planner's pages for a phone
(`src/routes/(mobile)/(planner)`) and, under their More tab, the office's: who signs in decides which one opens
(`getAppHome`). Its pages are in the app itself: a static build of `src/routes/(mobile)/(engineer)`,
`src/routes/(mobile)/(customer)`, `src/routes/(mobile)/(planner)`, `src/routes/(app)` and `/login` (`pnpm build:mobile`, `ADAPTER=mobile` in `vite.config.ts`), not the
hosted site in a webview. The data is the server's, through the same remote functions.

## How it works

- **Routes**: `scripts/mobile-routes.ts` links the bundled ones into `.svelte-kit/mobile-routes`,
  with the app's own from `src/mobile/routes` (`/` and `/q/[token]`). As the app starts at `/` itself, the dashboard is at `/dashboard` there
  (`dashboardHref`). A page elsewhere is a 404 in the app. Vite resolves the links, so remote functions keep their ids (a hash of the file's path).
- **Hooks**: a mobile build has its own (`src/mobile/hooks.{client,server}.ts`). The server's run
  only while building, to render the one empty page.
- **Requests**: SvelteKit calls `/_app/remote/…` on the page's origin, and its server refuses a call
  from another. `src/mobile/transport.ts` hands those calls to `src-tauri/src/backend.rs`, which sends
  them to the one server the app was built for (its brand's, `docs/agents/brands.md`), with that server's origin.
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

## As a phone's own apps do

Only the app has this (`src/mobile/app-navigation.svelte`, `app-touch.svelte`, `app-bars.svelte` and `app-motion.svelte`, from the root layout);
`<html>` has `data-app="ios"` or `"android"`, which its styles key on.

- **One header** per page. The engineer, customer and planner layouts use `<PhoneShell>` in
  `src/lib/shells/`. The full-screen QR scanner has its own heading and Close button. Other pages start with `<AppBar>`, a direct child of `main`, for its title,
  optional subtitle, Back link and actions. The role layout provides the shared controls and keeps
  their subscriptions alive as pages change. All three use `<TabBar>` with their own tabs.
  Under More the office keeps the planner's tabs and has a header of its own
  (`(app)/mobile-header.svelte`), as its pages have their own heading. They give it a title through `titlePhoneBar()`
  (`#lib/components/phone-bar.svelte.ts`). Both headers go back with `<BarBack>`.
  The installed app returns to the previous page in that tab, including a scanner or a page where
  a notification was opened. On direct entry it follows the link's `href`, as a browser does.
  Use `<PrintButton>` for printable sheets. The browser hides the bars in print and the installed
  app omits the print button.
- **Going back**: `src/mobile/stack.ts` keeps how deep each entry of the history is under its tab.
  On iOS a swipe from the left edge is the webview's own gesture (`src-tauri/src/swipe.rs`), on where
  there's a page to go back to and no dialog is open. WebKit keeps a picture of the page left only
  while the gesture is allowed, so the property stays on and the recognizers are switched. A back arrow has `data-back`, so it goes back rather than adding an
  entry; a tab has `data-tab`. Going back shows the kept answers at once, then refreshes them.
- **Moving**: pages slide in (iOS) or shift and fade (Android) with a view transition
  (`routes/layout.css`), and a page that waits for the server does so with its skeleton.
  An element with a `view-transition-name` doesn't blur what's behind it, so the bars have theirs only
  while something moves (`data-moving`).
- **Menus, popovers and sheets** grow from what one tapped (`native.css`, `menu-in`). Drawing one for the
  first time takes a phone longer than half of that, so `app-motion.svelte` holds the animation at its start until
  it's drawn; add the name of a new opening animation there.
- **Bouncing**: on iOS a page gives past its ends (`src-tauri/src/bounce.rs`; Android stretches it itself).
  A bar that's `sticky` would move along, or lose what's in it, so there the bars are `fixed` and the page
  keeps room for them. Don't put a `transform` or `translate` on what they're in.
- **Android's back** closes a menu or sheet that has no history entry (`data-back-closes`, `takeBack()`).
- **Bars make room** while one scrolls down (`app-bars.svelte`, when: `bars.ts`): on Android they leave
  the screen, on iOS the tab bar shrinks to the current tab's icon (the first's on a page of none), as the systems' own do. They're back
  on scrolling up, on a tap and on another page. `data-bars="small"` on `<html>` shrinks the tabs in
  `native.css`. Only a page without a Back control gets `data-compact-header` too. A detail page keeps
  its Back and notification controls in place, usable with one tap while the tabs are small.
  On iOS the buttons of whatever has `{@attach footBar}` (`<FootAction>`, a form's buttons, the shop's
  cart) then stand in line with them, between the tab's circle and the scanner's; a page does nothing for
  it but use `<Button>`. With an error to read (`role="alert"` or `"status"`) they stay over the tabs.
  They keep their height in the page and only move, so nothing jumps; what sticks over the tabs moves
  along if it has the class `bottom-(--tab-bar-height)`.
- **Touch**: pulling a page down refreshes it (on iOS how far it bounces is how far it's pulled). A dialog comes up from the foot of the screen, over the
  keyboard, and pulling it down closes it (`touch.css`).
- **A part of a record as a page of its own** is `?part=<name>` on the record's page (an order's time
  or photos, `my/[number]/+page.svelte`): the parts are all in the page, so they open at once and keep
  what was typed. Lead to them with `<PhoneRows>`, and put what the page is for in a `<FootAction>`.
- **The look** is `src/lib/themes/native.css`: the theme's colours with the phone's bars, buttons,
  corners and font. On iOS the fixed app bar reserves its full height, including the subtitle,
  even while compact. Sticky headings follow the visible height with `--app-bar-height`.
- **No clipping around what's sticky**: in iOS's web view a `position: sticky` bar inside a box with both
  `overflow-x: clip` and `isolation: isolate` wobbles by some 2 points while one scrolls. The shells'
  `main` isolates, so nothing clips it.
- **120 frames a second**: `CADisableMinimumFrameDurationOnPhone` (`src-tauri/Info.ios.plist`) lets
  iOS run animations at a ProMotion screen's speed. Scripts still get 60 (WebKit), so move things
  with CSS.

## Installed apps lag behind the server

An installed app calls the server with the ids, arguments and answers of the day it was built.

- `src/mobile/remotes.json` lists the remote functions installed apps call; a build adds to it, and
  `scripts/mobile-remotes.spec.ts` fails when one is gone. Keep it where it is, under its name.
- That spec doesn't see other arguments or another shape of answer. Add optional arguments and new
  fields only; for anything else, make a new function and keep the old one.
- When that can't be: raise `APP_API` (`src/lib/mobile-app.ts`), release the app, and once everyone can
  have it raise `OLDEST_APP_API`. The server then refuses older apps, which ask for the update.

The pre-release moves and renames replaced 75 remote paths. Build the developer app and its server
together at API 2. A version 1 app gets the update prompt before it can call an old path,
so it can keep queued notes for the new build.

## Building

```sh
pnpm mobile:ios                      # for the simulator
APPLE_DEVELOPMENT_TEAM=<id> pnpm mobile:ios --device    # signed, onto the connected iPhone
pnpm mobile:ios --testflight         # a release, uploaded to TestFlight (below)
pnpm mobile:android                  # a debug build, onto the connected phone or emulator
pnpm mobile:ios --brand acme         # another brand (docs/agents/brands.md)
pnpm mobile:ios --server http://localhost:4310    # another server; https unless it's this machine
pnpm trial --app                     # the app and a server with demo data, on this Mac
cargo test --manifest-path src-tauri/Cargo.toml --lib    # after a pnpm build:mobile
```

Without `--server` the app is for its brand's own server. The script makes the Xcode project
(`src-tauri/gen/apple`, not in git) the first time, and makes it anew for another brand: Tauri writes
the name and identifier in many of its files once, and doesn't correct them. The icon comes from the
brand's `icon.svg` on every build. `src-tauri/tauri.conf.json` has Fieldworks' name, identifier and one icon, for
a cargo that runs without the scripts. Build one brand or platform at a time in a checkout: they share
`build-mobile`. An installed app stays signed in over an update with the same identifier, team and
server; one built for another server starts signed out. A free Apple team can't
sign it, as it may not have push notifications. The simulator build wants the runtime of Xcode's own iOS version. The server is a production
build (`pnpm build`, then `ORIGIN=http://localhost:4310 pnpm preview --port 4310`).

**TestFlight**: `--testflight` builds a release, signs it for App Store Connect, has Apple validate it
and uploads it. The app must be registered there under the brand's identifier. Besides
`APPLE_DEVELOPMENT_TEAM` it wants a team key of that account with the Admin role, which lets Xcode sign
with a certificate Apple keeps: `APPLE_API_KEY` (the key's id), `APPLE_API_ISSUER` and
`APPLE_API_KEY_PATH` (`~/.appstoreconnect/private_keys/AuthKey_<id>.p8`, where `altool` looks too).
Never put a key in this repository. The build number is the time in UTC, as Apple refuses one it has
seen. Pass `--server` for a test server, or testers work on the brand's own.
App Store Connect asks for each build which encryption it uses. `ITSAppUsesNonExemptEncryption` in the
brand's `Info.ios.plist` answers it. It's a legal statement of whoever publishes the app, so another
brand starts without one. Fieldworks' (`false`) holds as long as the app only uses HTTPS and isn't offered in France.

**Android** (`scripts/mobile-android.ts`): the same app, from a project the script makes in
`src-tauri/gen/android` (not in git), with the brand's icon, the camera's and location's permissions and no backup of the
session. It wants Android Studio's SDK with an NDK, and `rustup`'s Android targets, which the first run
adds. The phone's `localhost` is led to this Mac's (`adb reverse`). It was tried in an emulator only
(signing in, the engineer's pages, going back, the camera, a link that leaves the app).

**Location on Android** goes through `src/lib/location-permission.ts` before WebView
geolocation. Wry can repeat the system dialog after a refusal and asks to upgrade
approximate access. The build copies `src-tauri/src/LocationPermission.kt` into the
generated app. Map can request one approximate position on Android 12 and later.
Travel needs a precise grant and never uses Map's reading. Keep both choices independent.

## Not there yet

The wiki, reporting a bug, changes made without a connection (but notes), push on
Android (the site has it there), an App Store release,
and signing for Google Play. Elsewhere than on iOS the session is a plain
file, and a PDF shows in the page.

## Push notifications

The bell's notifications, sent through Apple's push service, also when the app is closed. An app is an
address among the browsers' (`push_subscription`), so who is told what, and when, is the same code
(`#lib/server/push/`; the app's part is `apple.ts`). The user turns them on under Your account.

- **The app** (`src-tauri/src/notifications.rs`) asks iOS for permission and the phone's address, and the
  page gives that to the server (`#lib/notifications/push.ts`), again on each start and sign-in. A tap
  opens `/notifications/<id>`, which asks the server where it leads. That works on an app that wasn't
  running too: iOS tells of the tap while it starts.
- **The identifier** needs the Push Notifications capability: Identifiers in the developer account, the
  app's, tick it and save. Once per brand; without it `--testflight` can't sign the app.
- **The server** needs `APPLE_PUSH_KEY`: a key with Apple Push Notifications service, from Keys in the
  developer account of the brand's team. `node scripts/apple-push-key.ts AuthKey_….p8 --team <id>` prints the
  value; pipe it into `wrangler secret put APPLE_PUSH_KEY`. Without it the app doesn't offer them.
- **Sandbox or production**: a build from Xcode (`--device`, the simulator) has an address at Apple's
  sandbox, one from TestFlight or the App Store at production. Apple's newer keys may be for one of the
  two: a server that testers use through TestFlight needs a production key.
- **What Apple reads**: a browser's message is encrypted for it, an app's isn't. It says what the
  bell does: who did what to which record.
- **Trying it** without a key: turn them on in the simulator, on a server with a made-up key, and hand it
  a message with `xcrun simctl push booted <identifier> message.json`, whose `path` is where it leads.

**A demo notification** (the same file): signed in to the SHLTR demo on a server with
`DEMO_SIGN_IN`, the header menu's "Show a demo notification" has the iPhone show one by itself after 8
seconds, about an open order, which a tap opens. Nothing comes from the server.

**Links that leave the app** (`tel:`, `mailto:`, `https:`): the webview does nothing with them, so
`src-tauri/src/links.rs` hands them to iOS, or on Android to the opener plugin. A plain link is enough in a page.
