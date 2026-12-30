# Fieldworks

A multi-tenant field-service app: SvelteKit 3 with remote functions, Svelte 5 (`experimental.async`),
drizzle on SQLite (libsql on Node, a Durable Object on Cloudflare), better-auth, Paraglide (English
and Dutch), Vite+ (`vp`) and pnpm. Many rules below are enforced by specs; when one fails, its
message names the file and line.

**The kit**: before you write a page, a dialog, a list, a form, a command, a schema, a lookup or
removal on the server, a format, a colour or a reactive utility, find its one way in
`docs/agents/kit.md`. A guard spec refuses the hand-written form.

## Keep everyday work simple

Weigh a failure’s likelihood and consequences against the cost of preventing it. Start with
problems people encounter in normal use. For a speculative edge case with little impact, skip
the extra code, prompts and workflow steps. A rare risk can still justify a safeguard when
it could cause serious harm, such as data loss or access across tenants. Prefer a safeguard
that asks nothing extra of the user.

## Before committing

1. Run `pnpm run check` locally. It generates the app and runs the same checks as CI,
   including formatting, lint and type checks with `tsrs` (via `svelte-check` for the app,
   directly for the Worker). After checker upgrades, run `pnpm run check:diagnostics` to
   verify that syntax, type and Svelte template errors are reported together.
2. `pnpm knip`: drop what's unused, or say in `knip.ts` why knip can't see the use.
3. Run `pnpm test:fast` locally, then the specs relevant to your changes
   (`pnpm exec vp test run <spec>`) and the e2e files of the sections and modules you touched
   (`pnpm exec vp test run --project e2e <file>`). Include relevant guard specs after a merge.
   Leave the full unit and browser suite (`pnpm test:unit`) and the whole suite (`pnpm test`) to CI.

Every e2e run (and `pnpm test`, the whole suite) goes through the shared lock, so runs from other
checkouts wait their turn: `flock /tmp/fieldworks-tests.lock …` (macOS: `lockf -k`). CI
(`.github/workflows/ci.yml`) runs everything on each push and deploys `main` to Cloudflare; check
its result after pushing. It skips a push that only changes `docs/`, which needs no tests from you
either, unless you rename or remove a file there: the wiki links to some, so run
`src/tests/unit/wiki/links.spec.ts`. Parallel agents that edit code each work in their own
worktree: rename its branch after the task, then `git worktreeinclude apply` (`.env`) and
`pnpm install`. With a matching lockfile, install seeds a linked worktree's missing Vite Task and
Vitest caches from the main checkout. They are separate copies, so worktrees can run in parallel.

## Where things live

- **Core domains** (`orders`, `customers`, `equipment`, `engineers`): `src/lib/<domain>/`, by
  feature: `ui/`, `list/`, `form/`, `detail/`, `server/`, and at the root `display.ts`,
  `extensions.ts` and the record's own `<record>.remote.ts`. Pages in `src/routes/(app)/<domain>/`
  compose them.
- **Optional modules** (a tenant can switch them off): everything in `src/modules/<id>/`. Core never
  imports a module.
- **`src/routes`**: `(app)` is the office. `(mobile)` has the phone shells: the engineer portal
  (`(engineer)/my`), the customer portal (`(customer)/portal`) and the planner (`(planner)/planner`,
  the office's pages for a phone). `office/` has the navigation that the planner and the office share.
  Routes of core domains and optional modules hold `+` files only; the app shell, dashboard, auth
  pages and phone shells, which belong to no domain, may keep files of their own there.
- **Shells**: `src/lib/shells/` has the shared phone chrome (`PhoneShell`, `AppBar`, `PhoneFrame`,
  `TabBar`), and `engineer/` and `customer/` in it have each portal's extension points and shared
  code. Work and job cards are orders' (`src/lib/orders/ui/`).
- **Generic code**: in `src/lib/`, in a folder by subject (`components/`, `i18n/`, `errors/`, …);
  server infrastructure in `src/lib/server/`. Any `server/` folder or `*.server.ts` is
  server-only: database code and secrets go there.
- **Ownership first, then proximity**: find the domain, module or shell whose rules a file expresses,
  then put it in the nearest folder there that holds all its users. Move it when its users move.
- Review ownership when a route gains a fourth companion file. Review responsibilities around
  200 lines of Svelte or 150 of TypeScript. Keep one concept together even when it runs longer.
- Outside a domain, import it through its **barrels** (`#lib/orders/index.ts`, `components.ts`,
  `remotes.ts`, `server/index.ts`); inside, import siblings relatively.
- Imports name the real extension: `.ts`, `.svelte.ts`, `.svelte`, and `.js` only for Paraglide's
  output. A folder is never imported by its name.

Details: `docs/agents/structure.md`.

## Tenancy

Organizations own all business data.

- Make every remote function with a **gated set** from `src/lib/server/remote-functions.ts`:
  `forMembers` (the office), `forManagers` (settings), `forEngineers` (the engineer portal),
  `forCustomers` (the customer portal), `forAnyRole` (any member, field engineers too: the app
  shell's tenant), `forUsers` (no tenant data), `forAnyone` (public on
  purpose), or a module's `moduleRemote("<id>")`. Each has `query`, `query.live`, `form` and
  `command`. The gate runs before the handler, which reads what it admitted with
  `currentTenant()`, `currentUser()`, `await currentEngineer()` or `await currentCustomer()`; the
  engineer portal's orders are scoped to the engineer (`await engineerOrders()`,
  `await engineerOrder(ref)`, `engineerOrderNotFound(ref)` in `src/lib/server/auth/engineer.ts`),
  the customer portal's queries to the customer (`ofCustomer()`, `customerOrders()`, `atSites()`
  in `src/lib/server/auth/customer.ts`).
- Which records a viewer may read or change is asked of the access registry, `#lib/server/access`
  (`mayRead()`, `readable()`, `visible(type)`; the kit, "Permissions"), whose entry per subject type
  a module adds with `contribute(accessRules, …)`. Anything that takes a subject, reads the log or
  feeds changes asks it.
- Every select, update and delete on a tenant table is scoped: `inTenant(table)`,
  `idInTenant(table, id)`, `idsInTenant(table, ids)`, and joins through `tenantJoin()` (or
  `sameTenant(a, b)`). Ids come from the client.
- Inserts take `organizationId` from `currentTenant()`. Numbers come from `nextNumber(tx, …)` in the
  same transaction. Orders are created only through `createOrders(tx, drafts)`, and change status
  through `transitionOrder()`, the order form's `beginOrderChange()` or Undo's `restoreDecision()`.
- References between tenant tables are composite foreign keys that include the tenant
  (`tenantTable()`, `tenantRef()`: see the kit).
- Every section's tests cover isolation: South can't see or change North's records, also by
  tampering with ids. In e2e one page and one tampered form per section; the rest in its server
  spec (`docs/agents/tests.md`).

Details and the shared server helpers: `docs/agents/tenancy.md`.

## Changes and the activity log

Every mutation calls `recordActivity(tx, { action, subject, before, after })` inside the
`db.transaction` that makes it, after the change, so a rolled-back change logs nothing. The log also
announces the change to the shells' feeds of changes, which keep pages live (the kit, "Staying
live"). Orders, customers and units are logged by `orderSubject()`, `customerSubject()` and
`equipmentSubject()`. Keep outside I/O (mail, `fetch`) out of transactions: on Cloudflare a
transaction holds every other request. The bells' notifications are log entries that rules pick
(`#lib/server/notifications/`, a module's through `notifications.rules`): a rule that needs more
than an entry says gets it added to the entry, not a record of its own. Push messages
(`#lib/server/push/`) tell the same notifications to the devices that turned them on.

A statement binds at most 100 values: pass lists with `inList()`/`notInList()` and insert rows with
`insertRows()`.

Before you change the schema, add a migration, or log a new subject or action: read
`docs/agents/database.md`.

## Text, numbers and dates

- Every user-facing text is a Paraglide message (`m.orders_title()`), added to `en` and `nl`
  together. Call messages where they're read (component, `$derived`, function body), and pass the
  message function itself where a module-scope value needs a label.
- Format through `#lib/i18n/format.ts`, and show enum values with `label(kind, value)`.
- Days are `Temporal.PlainDate` and moments are `Temporal.Instant`. Compare them with `compare()` or
  `.equals()`. Ask the user's time zone through `#lib/dates.ts`: `currentDay()` (today), `dayOf(moment)`,
  `startOfDay(day)` and `mondayOf(day)`, not `Temporal.Now.plainDateISO(getTimeZone())` and the like.

Before you add a message file, an enum kind, a plural or a format, or write Dutch copy: read
`docs/agents/i18n.md`.

## Pointers

- **Modules and extension points** (hooks, slots, form slots, bulk actions, list columns, module
  routes, seeds, settings): `docs/agents/modules.md`.
- **Orders** (the transition table, `transitionOrder()`, orders awaiting acceptance, the work
  record each portal reads with `readWorkRecord()`): `docs/agents/orders.md`.
- **The mobile app** (Tauri; `src-tauri/`, `src/mobile/`): `docs/agents/mobile.md`. It runs bundled
  pages against the live server, so a moved or renamed portal `*.remote.ts` breaks installed apps.
- **Brands** (one codebase, an app and a server per brand; `brands/`, `BRAND`): `docs/agents/brands.md`.
- **Lists**: `docs/agents/lists.md`.
- **Tests** (where they go, e2e conventions, component harnesses): `docs/agents/tests.md`.
- **Cloudflare deployment**: README.md, "On Cloudflare"; the plan is in `docs/plans/cloudflare.md`.
- **Wiki**: a feature added or changed gets its page in src/wiki/pages/ updated, and the page's
  Dutch twin (`<page>.nl.md`) with it: twins.spec.ts fails on a page without its twin or a twin
  built differently, copied from its page, or with other code. A new module, domain, shell or theme fails coverage.spec.ts until it has a
  page (docs/plans/wiki.md, docs/plans/wiki-dutch.md).
- **Svelte and SvelteKit**: use the Svelte MCP. Fetch the docs sections a task needs
  (`list-sections`, then `get-documentation`), and run `svelte-autofixer` on Svelte code you write
  until it reports nothing.
- **Vite+**: `vp <command>` is a built-in, and `vp run <name>` runs a `package.json` script; the docs
  are in `node_modules/vite-plus/docs`.
