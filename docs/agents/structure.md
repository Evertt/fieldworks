# Where files go

The full layout rules; `AGENTS.md` has the summary. `src/tests/unit/lib/domain-boundaries.spec.ts` and `import-extensions.spec.ts` enforce most of it.

## Choose the place

**Ownership first, then proximity.**

1. **Who owns it?** Ask whose rules or language it expresses, not who happens to use it: a core
   domain, an optional module, a shell, or none of them (generic code). An order's card belongs to
   orders, even if only the phone pages show it.
2. **Where in there?** The nearest folder that holds all its users within that owner. When it gains a
   user outside that folder, move it up to the nearest common folder; when it loses users, move it
   down. A new user doesn't change the owner.

Tests are never next to their subject: they are in `tests/` folders (see `tests.md`).

**When to review a split.** These are moments to look, not limits, and no check enforces them:

- When a route gains a fourth companion file, check whether those components and helpers share
  one purpose or a feature deserves its own folder.
- A Svelte file of around 200 lines, or a TypeScript file of around 150: does it do more than one job?

Split where the responsibilities part. Keep one concept together, even when it's longer.

## Routes and shells

```text
src/routes/
  (app)/                 the office
  (mobile)/
    (engineer)/my/       the engineer portal
    (customer)/portal/   the customer portal
    (planner)/planner/   the office's pages for a phone
  office/                the navigation the planner and the office share
src/lib/shells/          the phone shells' shared chrome: PhoneShell, AppBar, PhoneFrame, TabBar
  engineer/              the engineer portal's extension points and what its modules share
  customer/              the customer portal's
```

- **The routes of a core domain and of an optional module hold route files only** (names starting
  with `+`). What they compose lives in the domain's or the module's folder.
- The pages that belong to no core domain (the app shell, the dashboard, the auth pages and the phone
  shells) may keep files of their own beside their routes.
- A portal's extension points are in `src/lib/shells/engineer/extensions.ts` and
  `src/lib/shells/customer/extensions.ts`.
- What shows an order's work, such as the work and job cards, is in `src/lib/orders/ui/`, whichever
  shell shows it.

## Domains, modules and generic code

- **A core domain's code** (`orders`, `customers`, `equipment`, `engineers`): in
  `src/lib/<domain>/`, in a folder by feature. Its tests are not in it: see `tests.md`.
  - `ui/`: the small pieces other sections reuse: links, badges, labels, cards, tags
    (`#lib/orders/ui/order-link.svelte`). A record's link and its hover card
    (`order-preview.svelte`) are on `RecordLink` (`src/lib/components/record-link/`), which reads
    the record's batch query.
  - `list/`: the list definition (`orders-list.ts`), columns, table, cells, bulk actions, and the
    list's remote functions (`order-list.remote.ts`, `order-bulk.remote.ts`).
  - `form/`: the new/edit form, its fields and valibot schema.
  - `detail/`: what only the detail page shows: cards, history, dialogs, their helpers and remote
    functions.
  - `server/`: server-only code: services (`pricing.ts`, `lifecycle.ts`), hooks, and the list's
    `ListSql` in `list-sql.ts`.
  - at the root: `display.ts` (display maps, options, domain rules), `extensions.ts` (the domain's
    extension points), browser-safe rules the server shares (orders' `lifecycle.ts`, the transition
    table), `countries.ts`-like data, and the record's own remote functions
    (`order.remote.ts`: get, form options, create, update, delete).

  A page is a `+page.svelte` in `src/routes/(app)/<domain>/` that composes these.

- **Barrels**: code outside a domain imports it through its barrels, by file: `#lib/<domain>/index.ts`
  (plain TS: display maps, list definitions, data; safe to load anywhere Vite's Svelte plugin runs),
  `components.ts` (Svelte components), `remotes.ts` (re-exports the `*.remote.ts` files; not named
  `remote.ts`, which SvelteKit would treat as a remote module) and `server/index.ts` (server-only;
  orders and equipment have one: add one when something outside needs it).
  E.g. `import { OrderLink } from "#lib/orders/components.ts"`. A barrel exports what something
  outside the domain imports, no more. Exceptions: `#lib/<domain>/extensions.ts` is imported as itself
  (the module generator reads it and the modules contribute to it at module scope), and the tests (`src/tests/` and
  the modules' `tests/` folders, which reach into what they test) and `scripts/`, which have no Vite
  plugins and import plain `.ts` files by path. Inside a domain, import
  siblings relatively and never the domain's own barrels (a barrel imports its files: the other way
  round is a cycle). Code that runs when a module is evaluated (list definitions, `withLabels()`,
  constants) never reads an import from another domain: a cycle between two barrels is harmless only
  if nothing is read while they evaluate. `src/tests/unit/lib/domain-boundaries.spec.ts` checks all of this, and
  that a domain's route folder and a module's `routes/` hold `+` files only.
- **Used by one route outside the domains** (the app shell, dashboard, auth pages, a phone shell):
  in that route's folder, e.g. `src/routes/(app)/(dashboard)/dashboard-charts.ts`. **Used by several
  routes under one folder**: in that folder, e.g. `src/routes/(app)/app-sidebar.svelte` serves every
  office page. Import it relatively. Plain helpers that a route's remote files share (a
  `.remote.ts` may only export remote functions) go in a `*.server.ts` next to them, which SvelteKit
  keeps out of client bundles.
- **Generic, domain-free code**: in `src/lib/`, in a folder by subject, e.g. `src/lib/components/`
  (the UI kit, data table and forms), `src/lib/i18n/` or `src/lib/errors/`. A file stays loose in
  `src/lib/` only while it's a subject by itself, such as `dates.ts`. Infrastructure on the server
  goes in `src/lib/server/` the same way, e.g. `server/db/`, `server/access/` (who may read or change
  a record) or `server/activity/`.
- **An optional module** (something a tenant can switch off, like contracts and invoices): everything of it in `src/modules/<id>/`, whoever uses it, see `modules.md`. Its server-only code is in the module's `server/` folder, and what other modules may use is in its `api/` folder. Core code never imports from `src/modules/`.

## Imports

**Imports name a file by its real extension**: `.ts` for TypeScript (`allowImportingTsExtensions` is
on, and plain Node, which runs the seed, `org:create` and `scripts/modules.ts`, needs it), `.svelte.ts`
for rune modules, `.svelte` for components, and `.js` only for real JavaScript, which is paraglide's
generated output (`#lib/paraglide/messages.js`, `runtime.js`). So `../order.remote.ts`, never
`../order.remote.js` or `../order.remote`; the same goes for `vi.mock(...)` paths and `import()`.
`import-extensions.spec.ts` fails with the file and line of an import that breaks this. The
`#ui/<name>` imports have no extension: `package.json` adds `/index.ts` (it maps shadcn's component
folders, which the shadcn CLI and the auto-imports rely on). Some generic folders also have
a barrel `index.ts` re-exporting their files, and so does each core domain (above); a barrel is
imported by that file, `#lib/i18n/index.ts`: no `package.json` `imports` entry or `tsconfig` path maps
a folder to its `index.ts`, so a folder is never imported as `#lib/i18n`
(`import-extensions.spec.ts` fails with the line).

Any `server/` folder outside `src/routes` (and any `*.server.ts`) is server-only: SvelteKit refuses to bundle it for the browser (`server_only_import`). Never put secrets or database code anywhere else.
