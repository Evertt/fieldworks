# Brands

Read before you add a brand, change `scripts/brand.ts`, or write the app's name, logo or default theme
anywhere.

One codebase builds the app, the website and the server of any brand; why it's built this way is in
`docs/plans/white-label.md`. A brand is fixed when something is built: `BRAND=acme pnpm build`.
Without `BRAND` it's Fieldworks. Every brand has its own server and database, so nothing about brands
is in the database.

- **A brand is a folder**, `brands/<id>/`: `brand.json`, `icon.svg` (the app's icon), `mark.svg` (the
  logo in the pages) and, if it offers the theme `brand`, `theme.json` with its colours. An optional
  `Info.ios.plist` has what only its iOS app says of itself (`docs/agents/mobile.md`, "TestFlight").
  `scripts/brand.ts` checks all of it, and says what's wrong per file and field.
- **Drawings** have a square `viewBox`. A full-colour mark fills the square as an image. It can
  keep its gradients, ids, styles and clip paths. Only a `currentColor` mark goes inline in the
  theme's tile. Export that one as simple shapes and groups without ids, styles or links.
  Use `<BrandMark />` for the app and pass an icon for a tenant or another shell.
- **Web icons** come from the opaque `icon.svg`, the browser's icon too (`/icon-192.png`). Set `themeColor` in `brand.json` to a six-digit hex colour for the installed site's browser bar. The manifest has
  one colour even when the app offers several themes. `scripts/brand-icons.ts` adds it and the
  icons to a copy of `static/` in `.svelte-kit/brand-assets/<id>/` before SvelteKit starts.
- **Real brands aren't in git**: this repository is public. Git ignores every folder in `brands/` but
  `fieldworks` and the made-up `acme`. Never name a real one in code, a commit or a pull request.
  `git worktreeinclude apply` copies them into a worktree; edit the main checkout's.
- **Deploy** with `pnpm deploy:brand <id>` from clean, up-to-date `main` after each release. Add `--dry-run` on any branch. See README, “A brand's server”, for setup.
- **In pages and server code** the brand is `brand` from `#lib/brand.ts`. Code that plain Node runs (the
  seed, the scripts) has no build, and so can't import that: a script asks `scripts/brand.ts`.
- **The app's name** is `brand.name`. Pass it to messages as `{ app: brand.name }` and escape it
  in hand-written HTML. Mail comes from `brand.name` at `brand.mailFrom` unless `MAIL_FROM` is set.
- **Themes**: `brand.json` names the ones it offers and the default. `themes` and `themeNames` from
  `#lib/themes/index.ts` have those only; every theme of the app is in `built-in.ts`. An app may be older or
  newer than its server, so a theme's name from the other side goes through `parseTheme()`.
- **The app**: `pnpm mobile:ios --brand acme` and `mobile:android` (`docs/agents/mobile.md`). Its
  identifier separates its session and storage from another brand's app on the same phone. It's
  permanent once the app is in a store.
- **Trying a brand out**: `pnpm trial --brand acme` runs its server on demo data of its own, with `--app` its app too.
- **The wiki** describes Fieldworks, so another brand doesn't show it (`hasWiki`).
- **A tenant's own mark and tagline** (`src/routes/(app)/tenant-brands.ts`) are another thing: one
  organization's, on whichever brand's server it is.
