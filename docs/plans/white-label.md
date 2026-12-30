# White-label builds

**Status: approved by Evert on 30 December 2026, being built** as six stacked pull requests. Checked against `develop` at b02bbbc4, 30 December 2026.

One codebase builds the app and the server of any brand. A brand is a folder. Fieldworks is the
default brand, and its app and website stay as they are.

```sh
pnpm mobile:ios --brand acme        # and mobile:android
pnpm deploy:brand acme              # the brand's own server
```

## Decisions

Evert decided the ones marked **E** on 30 December 2026. The others are recommendations.

1. **A brand is chosen when something is built**, for the app and for the server, from the same
   folder. It isn't in the database, and nothing switches it at run time. `tenant-brands.ts` stays
   what it is: the mark, tagline and licence card of one _tenant_, inside whichever brand's server
   it is on.
2. **E: each brand has its own server and database.** Someone with an account elsewhere can't sign in
   to a brand's app: that account doesn't exist there. They get the ordinary "wrong email or password".
3. **E: the website, sign-in page, emails and PDFs follow the brand in this project**, not later. As
   the server is built for its brand, they read the same constant as the app. The wiki describes
   Fieldworks and links to its source, so other brands don't show it.
4. **E: a brand's app is published from the brand's own Apple and Google accounts**, with Evert added
   to them. Fieldworks stays on Evert's.
   - Apple's [guideline 4.2.6](https://developer.apple.com/app-store/review/guidelines/#design) (16
     October 2026) rejects apps from a commercialized template "unless they are submitted directly
     by the provider of the app's content". 4.3(a) forbids several bundle IDs of the same app, and
     5.2.1 wants the owner or licensee of a brand to submit its app.
   - Google Play forbids apps with [highly similar content and experience](https://support.google.com/googleplay/android-developer/answer/9899034),
     and its [white-label advice](https://support.google.com/googleplay/android-developer/answer/15884185)
     strongly advises an account per client, each with a listing of its own.
   - This lowers the risk of a rejection but doesn't remove it. If a brand is one company's own staff,
     Apple's [custom apps](https://developer.apple.com/custom-apps/) (private, still reviewed) are the way out.
5. **An identifier is on the brand's own domain** (`nl.brandname.service`) and is permanent. See
   "Hard to change later".
6. **Every brand is built from `main`,** with no branch or code of its own. See "Keeping brands up
   to date".
7. **E: real brands' folders stay on Evert's Mac for now,** in `brands/`, ignored by git, as this
   repository is public. Git ignores everything in there but `fieldworks` and the made-up `acme`, so
   a partner can't be committed by accident. CI keeps checking and deploying Fieldworks as it does; it
   never sees the other brands, which are built and deployed from the Mac.
   - **Git is no backup for them.** Keep a copy elsewhere (Time Machine covers the folder when its
     disk is connected).
   - **Another worktree doesn't have them.** `.worktreeinclude` gets `/brands/`, so
     `git worktreeinclude apply` copies them. The main checkout's are the ones to edit.
   - When CI should deploy brands too, the folders move to a private repository. Nothing else changes.

## What a brand is

```
brands/acme/
  brand.json
  icon.svg      the app's icon, square and without transparency; every size is made from it
  mark.svg      the logo on the splash and sign-in page, square; see below
  theme.json    the brand's own colours, only if it offers the theme "brand"
```

`brands/fieldworks/brand.json`:

```json
{
	"name": "Fieldworks",
	"identifier": "nl.devign.fieldworks",
	"server": "https://fieldworks.devign.workers.dev",
	"mailFrom": "noreply@devign.nl",
	"themeColor": "#0f766e",
	"themes": ["neutral", "harbor", "lagoon", "blueprint", "brutalist", "sorbet", "connect"],
	"defaultTheme": "lagoon"
}
```

`brands/acme/brand.json`, with colours of its own:

```json
{
	"name": "Acme Service",
	"identifier": "com.example.acme.service",
	"server": "https://service.acme.example",
	"mailFrom": "noreply@acme.example",
	"themeColor": "#b3261e",
	"themes": ["brand", "neutral"],
	"defaultTheme": "brand"
}
```

```json
{
	"label": "Acme",
	"vars": { "--primary": "oklch(0.55 0.2 30)", "--primary-foreground": "oklch(0.98 0.01 30)" },
	"darkVars": { "--primary": "oklch(0.72 0.16 40)", "--primary-foreground": "oklch(0.2 0.04 30)" }
}
```

- **Themes** are the existing ones by name, plus `brand` for `theme.json`. That file only sets
  colour variables, over the base ones in `layout.css`, so a brand needs no code. It exists because
  a new theme would otherwise be a change to `src/lib/themes/`, in public. The theme switcher hides
  when there is one theme.
- **The mark** stands in the theme's coloured tile if it's drawn in `currentColor`, as Fieldworks' is. One with
  colours of its own fills the square as an image (a data URL), so its gradients, styles and ids
  stay inside the image. Only the inline `currentColor` mark needs simple shapes and groups without
  ids, styles or links. The favicon can have gradients and styles too. It is also served as a
  document, so its SVG must have no scripts, event handlers, `foreignObject` or external references
  (only `#…` and `data:image/…`).
- **The web manifest** uses `themeColor` from `brand.json` (six hex digits after `#`) and a white
  background. A single browser colour belongs to the brand even when the app offers several themes.
  `scripts/brand-icons.ts` copies `static/` and adds the manifest, the three PNGs and `icon.svg` as
  `favicon.svg` in `.svelte-kit/brand-assets/<id>/`. The PNG cache is keyed by the drawing's contents.
- **The splash** is the default theme's background with the mark and the name, as now. The static mobile
  shell includes the theme variables in light and dark mode before hydration. The system's
  own launch screen before it stays plain (Android shows the icon there by itself).
- **Checked before anything is built** (`scripts/brand.ts`, with valibot): an unknown brand; a missing,
  unknown or empty field; a name over 30 characters, the App Store's limit; an identifier that isn't
  lowercase letters, digits and dots (what both platforms take), or is another brand's; a server that isn't an https origin; a theme
  that doesn't exist, or a default that isn't offered; a `theme.json` missing or unused, or with
  anything but known variables and plain colours (it ends up in the page's styles); a missing or
  non-square image. The message
  names the file, the field and what was expected:
  `brands/acme/brand.json: defaultTheme is "lagoon", which isn't one of its themes (brand, neutral).`

## How it reaches each part

`--brand` sets `BRAND` for what the command runs; without it, `fieldworks`. `scripts/brand.ts` reads
and checks the folder, and everything takes the brand from there. It runs in plain Node, before
Vite, so the list of built-in themes gets a module of its own that doesn't need a brand.

| Part                      | How                                                                                                                                                                          |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pages and server code     | `vite.config.ts` defines the public fields as a constant, read through `src/lib/brand.ts` (as `__MOBILE_BACKEND__` is now)                                                   |
| Tauri                     | `--config` with the name, identifier, window and icons, on both `init` and `build`. The signed iPhone build runs cargo itself, so it gets the same JSON as `TAURI_CONFIG`    |
| Xcode and Gradle projects | Deleted and made again when they were made for another name or identifier                                                                                                    |
| Icons, manifest           | `tauri icon` makes every size from `icon.svg` in a build folder. The website gets a complete folder of static files made before SvelteKit reads it, under the same addresses |
| Session on the phone      | The Keychain service becomes the app's own identifier                                                                                                                        |

- **Remaking the projects is needed.** Tried in a copy: after `tauri ios init` for Fieldworks, a second
  `init` with Acme's `--config` reported success and kept Fieldworks' name and identifier. In a fresh
  folder it was right. Android has the identifier in its Kotlin package too.
- **Two apps on one phone** share nothing: iOS and Android separate storage and Keychain by
  identifier. The Keychain service, fixed now, follows it anyway. For Fieldworks it's the same text, so
  nobody is signed out.
- **The server of a build** is the brand's. `--server http://localhost:4310` replaces it for trying
  things out, and takes the place of `MOBILE_BACKEND`, so a leftover variable can't point a brand's
  app at another server.

## Every place that changes

- **New:** `brands/`, `scripts/brand.ts` and its spec, `src/lib/brand.ts`, `scripts/deploy-brand.ts`.
- **App build:** `scripts/mobile-ios.ts` and `mobile-android.ts` (identifier, `.app` name, icons,
  remaking the project), `scripts/mobile-routes.ts`, `scripts/trial.ts` (identifier, `.app` name; a
  port and data folder per brand), `src-tauri/src/vault.rs` and `lib.rs`. `src-tauri/icons` and
  `icon.svg` move to the brand folder. Crate and Xcode scheme names stay `fieldworks-mobile`: nobody
  sees them.
- **Build settings:** `vite.config.ts` (the constant, and `BRAND` and `brands/**` in the check caches).
- **Themes:** `src/lib/themes/`: all built-in themes (the wiki's pages and its specs go by those) apart
  from what this brand offers (the cookie, `theme.remote.ts` and the switcher go by that). A theme the
  brand doesn't offer falls back to its default. The app does the same with a theme it doesn't know: its
  server may be newer, and today `theme-provider.svelte` would fail on it.
- **The name in messages:** 20 messages in each language: 10 in `common.json`, 9 in `auth.json`, and
  "Fieldworks (automatic)" in `activity.json`. `common_app_name` goes; the other 19 take `{app}`. The
  wiki's messages stay. The name is escaped where it goes into HTML (the splash, mail).
- **The name and logo elsewhere:** `src/app.html` (splash), `public-shell.svelte`,
  the generated manifest, PNGs and favicon, `src/lib/server/pdf.ts`,
  `src/lib/server/push/deliver.ts`, the default sender (it moves from `src/env.ts`, which SvelteKit
  loads without our constants, to `src/lib/server/mail/send.ts`), and the pages that use
  `common_app_name`.
- **The wiki on other brands:** no link on the sign-in page or in the user menu, and `/wiki` is a 404.
- **The server's deployment:** `scripts/deploy-brand.ts` makes a wrangler config from
  `wrangler.jsonc`, without its staging and Solofy environments: a Worker and two buckets named
  after the brand, its domain, origin and sender. The database belongs to the Worker, so another
  Worker is another database. It refuses a name that Fieldworks, staging or Solofy uses. Making the
  buckets and setting the secrets is done once per brand, by hand, as README will say. Fieldworks'
  production and staging keep deploying as they do.
- **Docs:** `docs/agents/mobile.md`, `docs/agents/kit.md`, README, and the wiki's themes page.
- **A guard spec** refuses "Fieldworks" in a message or a page outside the wiki, the seed and `brands/`.

Two things to know:

- Fieldworks' website had the **Svelte logo** as its browser icon. Every brand gets its own `icon.svg`
  there, Fieldworks too (Evert, 30 December). It's the only visible change to Fieldworks.
- `salvo-connect-demo` could later become a brand folder in place of a branch. It's not part of this
  plan.

## Hard to change later

| What                       | After the first store release                                                                                                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| iOS bundle ID              | [Fixed once a build is uploaded](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/). Another ID is another app: everyone installs it anew             |
| Android application ID     | [Never change it](https://developer.android.com/build/configure-app-module) once published. The signing key has to stay the same too                                                              |
| The account that publishes | An app can be [transferred](https://developer.apple.com/help/app-store-connect/transfer-an-app/overview-of-app-transfer/) and keeps its ID, but only after a release, and everyone signs in again |
| The server's address       | It's built into every installed app. Use a domain the brand keeps, and leave the old address working if it moves                                                                                  |

Name, icon, themes and listing can change with any release. **Fieldworks' own address is a
`workers.dev` one**: give it a domain of its own before its app goes to TestFlight.

## Keeping brands up to date

`APP_API` stays one number for the code, not one per brand. As every brand has its own server, brands
don't have to move together: what has to match is a brand's app and its own server. Per brand:

1. Deploy its server. Installed apps keep working, as `mobile-remotes.spec.ts` guards today.
2. Build its app and submit it from its own account.
3. When the code raises `OLDEST_APP_API`, deploy that to a brand's server only once its new app is in
   its stores. Fieldworks and the other brands needn't wait for it.

Fieldworks deploys itself on a push to `main`, and the brands don't. `pnpm deploy:brand` therefore
builds only from a clean checkout of `main`, and each brand has to be deployed after a release. A brand
left behind for long misses fixes, security fixes too.

Push fits this later: each server serves one app, so it needs one brand's Apple and Google push keys,
kept as that server's secrets. Signing teams and keys never go in a brand folder.

## Steps

Each is a pull request that leaves Fieldworks working and can be tried with Acme.

1. **The brand folder:** `brands/fieldworks`, `brands/acme`, `scripts/brand.ts` with its checks, and
   `BRAND` in the website's and the app's build.
2. **The name in texts,** on the website, in mail, PDFs, the splash and the app. The guard spec
   comes last.
3. **Themes:** what's offered, the default, `theme.json`, and the wiki on Fieldworks only.
4. **Logo and icons** on the splash, the sign-in page and the website.
5. **The app's identity:** `--brand` for iOS and Android, native icons, remaking the projects, the
   Keychain, `trial`.
6. **Deploying a brand's server,** tried with wrangler's dry run. Making a real one waits for a real
   brand.

**Proof, after step 5:** build Fieldworks, Acme and Fieldworks again in one checkout. Run both apps
side by side in the iOS simulator and in the Android emulator on this Mac (`Pixel_8_API_36`), each
with its own local server (Acme's from a second worktree, so the builds don't overwrite each other).
Check the name, icon, theme, signing in with different accounts, and signing out of one while the other
stays signed in. Fieldworks' website is compared with screenshots from before.

## Left out

TestFlight, app push, store listings and automation, an admin screen, a brand's own fonts or component
styles, staging per brand, and deploying brands from CI.
