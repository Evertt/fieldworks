# Modules: what isn't built yet

In October 2026 we designed how the module system grows from optional add-ons to a product that a tenant composes itself.
Most of it is built: modules that need each other, extension points that their owners declare, and the schedule and
materials as modules. How that works is in [the guide on modules](../agents/modules.md). This file keeps the parts that
aren't built, as they were designed then. Paths and names may have moved since.

## The direction

- **Every feature is switchable except a small kernel**: a service business without stock, or without field engineers. The
  kernel is auth, tenants, the database, the activity log, lists, languages, the UI kit, the app shell, the settings shell
  and the extension machinery.
- **One domain at a time.** Orders, customers, equipment and engineers are still core. Each leaves core only when there's a
  reason to. Likely layers: customers and engineers at the bottom, equipment on customers, orders on those three, the
  portals on orders, and the rest on top. Turning them all into modules at once was rejected, and so were pnpm packages.
- **Read tables, write through services.** A module may read the tables of a module that it requires. Changes go through
  that module's own server functions, which keep its rules.

## Smaller parts that aren't built

- **Options on a slot**, such as its order and the roles that see it. Contributions show in the order of the modules, to
  everyone who sees the page.
- **`alwaysOn` in use.** The switch exists for core domains that become a module but can't be switched off yet. No module
  uses it.
- **End-to-end tests of switching with dependencies**: the question that appears when others need the module, and the
  refusal of a tampered request. Five modules require another one now, so this no longer has to wait.
- **Checks in the generator and specs**: `foreignWrites` in the boundaries spec doesn't see tables imported through
  `modules.gen.ts`, and the generator's readers also match text inside comments.
- **A clearer name** for `src/lib/server/modules/hooks.ts`.

## Roles that come with a module

Today the roles are core's (`memberRoles` in `src/lib/auth/roles.ts`: `owner`, `admin`, `member`, `engineer` and
`customer`), and the gated sets check them. The design, which was made before the customer portal existed:

**The kernel keeps `owner`, `admin` and `member`**, the office roles. A module adds roles in its
manifest:

```ts
roles: {
	field_engineer: {
		label: m.portal_role_field_engineer,
		description: m.portal_role_field_engineer_description,
		office: false, // not let into the office app
		home: "/(modules)/engineer-portal", // where these users land (a route id)
	},
},
```

The generator checks that role ids are unique across the kernel and the modules. Members keep
their roles in better-auth's `member.role` (several per member). To check in the build: whether
better-auth's organization plugin needs the role names in its config; if so, the generator passes
them on.

**Effective roles** are the stored roles that belong to the kernel or to a module that's on;
`loadTenant()` works them out next to the modules. A role of a switched-off module stays stored
but grants nothing, and comes back with the module.

**Where roles act:**

- **Gates.** `forMembers` (the office) refuses users whose effective roles are all `office: false`
  (what `isFieldEngineer()` does today, read from the declarations). A module gates its own
  functions by role: `moduleRemote("engineer-portal", { role: "field_engineer" })`.
- **Landing.** `hooks.server.ts` and the sign-in (`src/lib/auth/session.remote.ts`) send a user to
  the `home` of their first effective role that has one, else the dashboard, instead of the
  hard-coded redirect to `/my`.
- **Members page.** Offers the kernel's roles and those of the modules that are on, with labels and
  descriptions from the manifests. Role changes are logged as today.
- **No effective role left** (e.g. a field engineer after the tenant switched the portal off):
  signing in still works and shows a short "you have no access in this organization" page instead
  of an error. Owners and admins see why on the members page.

## The engineer portal as a module

The portal is still core, in `src/routes/(mobile)/(engineer)/my/` (the address is `/my`), with extension points in
`src/lib/shells/engineer/extensions.ts`. It needs the roles above first. The design:

- Its pages are under its id, like every module's, but outside the office: not in a route group,
  so they get the root layout only, not the office shell. `routes/+page.svelte` in the module is
  linked in as `src/routes/(modules)/engineer-portal/+page.svelte`, the URL `/engineer-portal`;
  an order is `routes/orders/[number]/+page.svelte`, `/engineer-portal/orders/…`. Its own layout
  (the phone-sized shell the `(engineer)` group has today) is `routes/+layout.svelte`, the error page
  `routes/+error.svelte`. The core's `(mobile)/(engineer)` group and `/my` go.
- The generator allows this first: today a module's route files must be in a route group
  (`routes/(app)/…`, linked into `src/routes/(app)/(modules)/<id>/`), and a file directly in
  `routes/` is refused. A file outside a group is linked into the root `(modules)` group,
  `src/routes/(modules)/<id>/`, which gets the same generated universal guard (`+layout.ts`,
  `guardModuleRoute()` in `#lib/modules/route-guard.ts`) as `src/routes/(app)/(modules)/`, so a
  tenant without the portal gets a 404 there too; its server files keep their own guarded stubs.
- Role `field_engineer` (`office: false`, `home: "/(modules)/engineer-portal"`), so these users
  land in the portal and aren't let into the office. `forEngineers` and
  `requireEngineer()`/`currentEngineer()` leave the kernel for
  `moduleRemote("engineer-portal", { role: "field_engineer" })` and a portal helper that finds the
  linked engineer. The hard-coded redirects to `/my` in `hooks.server.ts` and
  `src/lib/auth/session.remote.ts` go (section 4).
- Data: `order_note` and `order_signoff` move to the portal's schema (same tables, new owner). The
  link between a user account and an engineer (`engineer.user_id`) moves to a portal table,
  `engineer_account`, with a migration that copies it; without the portal it means nothing.
  Linking an account becomes the portal's contribution to a new `engineers.detail` slot.
- Writes through core services: start work, log hours and complete become functions in
  `#lib/orders/server/` (the portal's remote functions hold them today), keeping
  activity and the `committed` hook. Material lines are materials' already
  (`src/modules/materials/portal/`, `saveLines()`).
- The order page's work report (notes, signature) becomes the portal's contribution to
  `orders.detail.side`; `getWorkReport` (`src/lib/orders/detail/work-report.remote.ts`) moves into
  the module.

The installed app calls the portal's remote functions by their path, so moving them breaks older installed apps. See
[the mobile guide](../agents/mobile.md).

## The inspector

A page at `/dev/modules`, in development only (a 404 in production builds, which an e2e test checks).

- Static data, written by the generator to `inspect.gen.json`: modules with `requires`, `enhances`
  and `alwaysOn`, roles, route ids, extension points with owner and kind, contributions with their
  options, each module's remote functions with their gate, tables with their foreign keys.
- Runtime data: the current tenant's effective modules and roles; a dev-only buffer of the last few
  hundred hook calls (point, tenant, contributors, duration, result or error), recorded by the
  kernel's `collect`/`emit`/`vote`/`save`; slot errors reported by the boundaries' `onerror`.
- Views: the dependency graph, a table per extension point with its contributors, a card per
  module, recent hook calls.

## Not decided

- Which domain leaves core next, and when it may be switched off.
- Whether lists get module filters without a column, row actions, and grouping by a module's column.
- Versions for extension points: not needed while every module lives in this repository.
