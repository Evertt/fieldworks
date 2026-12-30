# Fieldworks

Fieldworks is an app for field-service companies: a customer reports a breakdown, the office plans
the work, an engineer does it and the office invoices it. Each company is an organization (a tenant)
with its own data and its own choice of optional modules. It's built with SvelteKit, Svelte 5 and
drizzle on SQLite, and runs on Cloudflare or Node.

## Getting started

Use Node 24 and [pnpm](https://pnpm.io) 12.9.1, the versions this checkout specifies.

```sh
pnpm install
cp .env.example .env   # then set BETTER_AUTH_SECRET, e.g. from `openssl rand -base64 32`
pnpm db:reset          # deletes local.db, builds it from the migrations and adds the demo data
pnpm dev
```

Open http://localhost:5173 and sign in as one of the [demo users](#demo-login). For the demo's
one-click sign-in, also set `DEMO_SIGN_IN=true` in `.env`.

## Your first change

1. **See the work.** Read [From report to invoice](src/wiki/pages/orders/report-to-invoice.md), the
   main workflow, then follow an order through it in the demo.
2. **Follow one save.** [What happens when you save](src/wiki/pages/internals/one-change.md) goes
   from the form through the gate and the transaction to everyone who has the record open.
3. **Get the overview.** [The system in diagrams](src/wiki/pages/internals/architecture.md) shows the
   parts, and [Where files go](docs/agents/structure.md) says which folder a change belongs in.
4. **Make the change.** [AGENTS.md](AGENTS.md) has the development rules and the checks before a
   commit. Look in [the kit](docs/agents/kit.md) for the existing way to build a page, form, list or
   command before you write one.
5. **Test it.** Run `pnpm test:fast` and the specs for what you changed. [Testing](#testing) has the
   commands, and [the testing guide](docs/agents/tests.md) says where a new test goes.

The wiki's diagrams are interactive: with the app running, read these pages at
`/wiki/orders/report-to-invoice`, `/wiki/internals/one-change` and `/wiki/internals/architecture`.

## Words that are easy to mix up

- **Office and planner.** The office is the full app for owners, admins and members, in
  `src/routes/(app)`. A planner is an office member who plans the work, not a role of its own. In the
  code, `planner` names the office's smaller set of pages for a phone, at `/planner`.
- **Customer and engineer.** A customer is a company the work is done for. Its contacts sign in to
  the customer portal, at `/portal`, and see only their company's records. An engineer carries out the
  orders and uses the engineer portal, at `/my`, which has only the orders they work on.
- **Record and activity subject.** A record is the stored data, such as an order. An activity subject
  is how a log entry points to a record: its type, id and the label it had then. The entry also says
  what was done and which values changed, and its subject stays readable after the record is deleted.

## Demo login

Everything except the login page needs a signed-in user. `pnpm run db:seed` creates five demo
organizations (tenants) and seventeen demo users, all with the password `fieldworks-demo` (set in
`DEMO_PASSWORD` in `src/lib/server/db/demo.ts`):

| Name              | Email                                            | Organizations                                                      |
| ----------------- | ------------------------------------------------ | ------------------------------------------------------------------ |
| Anouk de Vries    | `admin@fieldworks.example`                       | owner of Fieldworks Noord and Fieldworks Zuid                      |
| Pieter Jansen     | `planner@fieldworks.example`                     | member of Fieldworks Noord                                         |
| Erik Visser       | `engineer@fieldworks.example`                    | engineer in Fieldworks Noord                                       |
| Marloes Hendriks  | `owner@shltr.example`                            | owner of SHLTR                                                     |
| Jan Weggemans     | `jan@shltr.example`                              | member (planner) of SHLTR                                          |
| Lev Hoekstra      | `lev@shltr.example`                              | engineer in SHLTR                                                  |
| Marieke Verhoeven | `facilitair@riedel.example`                      | customer contact of Riedel B.V. (SHLTR)                            |
| Rob Weggemans     | `rob@weggemans.example`                          | customer contact of Weggemans Logistiek (SHLTR)                    |
| Bram de Wit       | `klant@fieldworks.example`                       | customer contact of Noord's first customer                         |
| Sanne Bakker      | `inkoop@pakhuis7.example`                        | customer contact of Pakhuis 7 (SHLTR)                              |
| Ilse Brouwer      | `hoofdkantoor@distributiecentrumzutphen.example` | head office of Distributiecentrum Zutphen, all three sites (SHLTR) |
| Bas van den Berg  | `owner@salvo.example`                            | owner of Salvo Connect                                             |
| Lotte Janssen     | `planner@salvo.example`                          | member (planner) of Salvo Connect                                  |
| Martijn Vos       | `engineer@salvo.example`                         | engineer in Salvo Connect                                          |
| Esther Kramer     | `facilitair@dclelystad.example`                  | customer contact of Distributiecentrum Lelystad (Salvo Connect)    |
| Jaap Wisse        | `planner@amex.example`                           | member (planner) of AMEX Logistics                                 |
| Kees Vos          | `driver@amex.example`                            | engineer (driver) in AMEX Logistics                                |

The demo data is a Dutch field-service company's, so its names, descriptions and notes are in
Dutch whatever language you use the app in (stored text stays in the language it was written in).

Fieldworks Noord has the optional Service contracts and Invoicing modules; Fieldworks Zuid has
Invoicing only (owners and admins can switch modules on and off under Organization settings).
Switch organizations from the menu at the top of the sidebar. Noord's data includes call-outs on
covered equipment that are overdue, at risk and on track for their contract's response time, as of
when you seeded. Both have invoices for their invoiced orders (Noord's with the contracts' monthly
fees from six months back), paid, sent, overdue and a few voided, plus two drafts each; this month's
contract fees and the completed orders that aren't invoiced yet are left to bill.

Erik is a field engineer: members whose only role is `engineer` (roles are listed in
`src/lib/auth/roles.ts`) use the mobile engineer portal at `/my` instead of the office app, and see only
the orders of the engineer their account is linked to (owners and admins link accounts on an
engineer's edit page). Erik is linked to Noord's first engineer, with work planned today and in the
next days. There they start jobs, log hours, materials and notes, and complete a job with the
customer's signature, which the office sees on the order.

Marieke, Rob and Bram are customers' contacts: members whose only role is `customer` use the
customer portal at `/portal` (mobile-first, fine on a desk) instead of the office app, and see only
their customer's orders, units, sites and locations (all its sites, or some, as the office
invites them). There they report a breakdown (also by scanning a unit's or a location's QR code,
`/q/<token>`), follow their orders (not accepted yet, accepted, planned with the engineer's first
name, done with the work order and its checklists, or rejected with the planner's reason) and see
their equipment, each unit's inspection status and history, and the units needing attention. A
reported breakdown awaits acceptance ("Nieuw (te accepteren)") until someone in the office accepts
it (as a quote, or planned at once) or rejects it, from the order's page; the sidebar's Orders
badge and the dashboard count them. Owners and admins invite and revoke contacts under **Portal
access** on the customer's page. Marieke and Rob have reported breakdowns that await acceptance
(and Marieke one that was accepted and one that was rejected); Bram has none yet. Ilse is
Distributiecentrum Zutphen's head office and sees its three sites, so its sites overview
(`/portal/sites`) has something to show: a fault she reported at Zutphen awaits acceptance, an
engineer is on the way to Deventer, and Culemborg is all fine (`src/lib/server/db/seed/head-office.ts`,
made after the rest so the other demo data stays as it was).

SHLTR is the client's business (see `docs/plans/shltr-domain.md`): it installs, services and
inspects doors, docks, stairs and airco. Its demo organization has every module, its own equipment
categories (Branddeuren, Sectionaaldeuren, Docklevellers, …), the customers of its mockup with their
sites' contact preferences and access notes (Riedel B.V. in Ede with the units of the mockup's
Apparatuur page, Weggemans Logistiek, Bouwgroep De Vries, Pakhuis 7, Vermeer Logistiek, Van Dijk
Koeltechniek) among a few dozen made-up ones, a year of orders in its mix of work (half of them
breakdowns) and the coming weeks planned, its parts shop's fourteen parts as materials, and
contracts named as it names them ("Full service 24/7", "Onderhoud + keuring", …, in the notes). The
mockup's planning is this week's and the next weeks'. Its people are in SHLTR only; Lev is linked to
its first engineer, like Erik in Noord. The data is in `src/lib/server/db/seed/shltr/`.

Salvo Connect ("powered by SOLOFY Connect") is SHLTR's service of Castell's Salvo dock safety
systems: every asset at a customer's docks (Salvo schakelkast, Wheel-Lok, sleutelinterlock,
dockverkeerslicht) has its QR code, which the customer scans for the asset's details, manuals,
history and inspections, and to report a fault. Its demo organization has the docks (live, with the
simulation), maintenance, checklists, contracts and schedule modules, eight made-up logistics
customers with 126 assets, a year of half-yearly visits (keuring and maintenance in turn),
breakdowns and repairs, and the coming weeks planned. Distributiecentrum Lelystad is the pitch's
example: one distribution centre with 20 Salvo assets (docks 01–10, each a schakelkast and a
Wheel-Lok), its manuals, keuring reports and EC declarations, its keuring planned in two weeks, and
Esther's reports, the newest an urgent one awaiting acceptance ("Noodstop schakelkast dock 4
reageert niet"). Martijn is linked to its first engineer. The data is in
`src/lib/server/db/seed/salvo/`.

AMEX Logistics is a haulier with a depot, for the transport and warehouse module, the only one it has
on. Its data is in `src/lib/server/db/seed/amex/` and the module's `server/seed.ts`.

These are local demo accounts; don't seed them into a real deployment. Staging has them next to real
data, so there `REFUSE_DEMO_PASSWORD=true` refuses this password: the buttons below work, and for
another demo user you choose a new password with "Forgot your password?" (staging's mail all goes to
`MAIL_REDIRECT_TO`).

**One-click demo sign-in.** With `DEMO_SIGN_IN=true`, the login page shows "Log in as:" under its
form, with four buttons that sign in to the SHLTR demo at once, without typing: **Planner** as
Jan (SHLTR's planner, a member who manages nothing, to the office dashboard), **Engineer** as Lev
(to the engineer portal), **Customer** as Marieke (Riedel's contact, a partner with a wallet, to
the customer portal) and **Head office** as Ilse (Distributiecentrum Zutphen's, with its three
sites, to the customer portal). None is an owner or admin: anyone who opens staging can use them, and
shouldn't be able to change SHLTR's members, invitations or settings (Marloes, its owner, signs in
with her password). They sign in through better-auth with the demo password, like the form, so the
session and its organization (SHLTR) are the same as after typing it. The browser sends only the
role's name; the server maps it to its fixed account and refuses one that isn't there, isn't in
SHLTR or hasn't the role (`src/routes/demo.remote.ts`, `demo-accounts.server.ts`). Once in, the
user menus (the office's, the engineer portal's header menu, and a button in the customer portal's
header) have **View as** with the same
four roles, the current one checked, to switch without signing out: it signs in as the role
chosen and then ends the old session (its row deleted), in one request, to that role's home; if the
sign-in fails (a demo password was changed), it answers 404 and the old session stays. It's there
only for sessions in SHLTR, so other tenants' users never see it, and the server refuses it (404) to
anyone else. Without the flag the buttons and the switch aren't there and the server answers 404 to
whatever is posted. The flag is set for staging (`wrangler.jsonc`'s `env.staging.vars`) and by the
end-to-end tests' servers; for local development, set `DEMO_SIGN_IN=true` in your `.env` before
`pnpm dev` (`.env.example` has it commented out, so a `.env` copied from it leaves it off). Never
set it in production (`wrangler.jsonc`'s top-level vars), where it would let anyone in as these users if they existed.

## Members and invitations

Organization settings → **Members** lists who can sign in to the organization. Owners and admins
invite people by email (with a role), resend or cancel pending invitations, change roles and remove
members; members see the list read-only. Only owners can make someone an owner or change an owner,
nobody changes or removes themselves, and the last owner stays. Customers' contacts aren't on it:
they're invited, listed and revoked under **Portal access** on their customer's page, with the role
`customer`, for all of the customer's sites or some.

The invitation email links to `/invite/<key>` (the invitation's id, signed, so only the mail has it), valid for 7 days. Someone who has an account signs
in and joins; someone new sets their name and password there, which creates an account for exactly
the invited address (there's no other way to sign up).

Mail goes out through `SMTP_URL` if it's set. Without it, it's logged to the server console (so in
development, copy the invitation link from the terminal running `pnpm dev`), and whoever sent a
quotation, an invoice, a purchase order or a signed work order is told it didn't go out.

## Testing

`pnpm run check` and CI generate the app, check formatting and lint, and use `tsrs`
for type checks. The app runs through `svelte-check` and the Worker runs directly
through `tsrs`. See [the testing guide](docs/agents/tests.md) for caching and checker upgrades.

```sh
pnpm test:fast     # core workflows on a seeded database, no browser or production build
pnpm test:unit     # all unit, server and browser component tests, once
pnpm test          # the full suite, including end-to-end tests
pnpm test:e2e      # end-to-end tests only
pnpm test:mutation # changes the code in small ways: which changes does no test notice?
```

Use `pnpm test:fast` during development. It covers customers, order entry and planning, field
work and invoicing through the server, including orders with the same number in two tenants.
Run the specs for what you change too. CI runs the full suite on each code push. To run it
locally, use `flock /tmp/fieldworks-tests.lock pnpm test` (macOS, `lockf -k /tmp/fieldworks-tests.lock pnpm test`).
Use the same lock for any end-to-end run. Set `TZ=Europe/Amsterdam` if you're in another time zone.

The browser tests use Playwright's own Chromium, which `pnpm install` downloads (or run
`pnpm exec playwright install chromium`).

- **Unit tests** are in `src/tests/unit/`, which mirrors `src/` (a module's in
  `src/modules/<id>/tests/unit/`, mirroring the module): `*.spec.ts` runs in Node,
  `*.svelte.spec.ts` in the browser.
- **End-to-end tests** are in `src/tests/e2e/` (a module's in `src/modules/<id>/tests/e2e/`). They sign in and click through the app like a user, then
  check the database. Each run builds the app, seeds a fresh database in a temporary folder and
  starts a production server per test worker, each with its own copy of the database
  (`src/tests/e2e/global-setup.ts`). The test files run in parallel across them, and none of it touches
  `local.db` or a dev server you have running (which reloads once when the build starts).
  `src/tests/e2e/app.ts` has the helpers: a signed-in page (`useApp`), switching organizations, submitting
  remote forms, reading the database, and reading the mail the app sent (each server writes it to
  a file in the temporary folder, `MAIL_OUTBOX`, instead of sending it). `E2E_DEV=1 pnpm test:e2e` runs them against a single dev
  server instead: slower, but with Svelte's dev-only warnings. `pnpm test` runs a file that fails
  once more, afresh, before calling the run failed (`scripts/test.ts`).
- **At another date**: `TEST_NOW=2027-01-01 pnpm test --project e2e <files>` runs the tests, the
  seed and the app as if it were that day (or `TEST_NOW=2027-01-01T07:45`, a time, or an instant
  with `Z`), in the e2e and server projects. The **Dates** workflow runs the e2e tests and server
  specs weekly at the dates that tend to break them (a weekend, a month's end, 1 January, a clock
  change), and by hand at the dates you give (Actions → Dates → Run workflow). See "Testing at
  another date" in `docs/agents/tests.md`.

## Deploying

The app deploys to Cloudflare Workers: `ADAPTER=cloudflare` builds with `adapter-cloudflare` (see
"On Cloudflare"). `pnpm build` builds with
[`adapter-auto`](https://svelte.dev/docs/kit/adapter-auto), which makes no server to deploy here;
`pnpm preview` tries the build locally (as the end-to-end tests do).

Environment variables (see `.env.example` and `src/env.ts`). On Cloudflare `wrangler.jsonc`'s `vars`, or secrets
(`wrangler secret put`); locally `.env` (`.dev.vars` for `pnpm dev:cloudflare`).

| Variable               | Required      | What for                                                                                           |
| ---------------------- | ------------- | -------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`         | locally       | The database: a file, or a Turso database (`libsql://<name>.turso.io`); unused on Cloudflare       |
| `DATABASE_AUTH_TOKEN`  | with Turso    | The Turso database's access token                                                                  |
| `ORIGIN`               | yes           | The public URL, e.g. `https://fieldworks.example.com`: sign-in and links in emails                 |
| `BETTER_AUTH_SECRET`   | yes           | Signs sessions; 32+ random characters, e.g. from `openssl rand -base64 32`                         |
| `SMTP_URL`             | no            | Sends mail, e.g. `smtp://user:password@smtp.example.com:587`; otherwise it's logged                |
| `MAIL_FROM`            | no            | The sender, e.g. `Fieldworks <noreply@example.com>`                                                |
| `PUSH_KEYS`            | no            | Signs push notifications (`node scripts/push-keys.ts`); without it nobody can turn them on         |
| `APPLE_PUSH_KEY`       | no            | The same for the brand's iPhone app, from a key of its Apple team (docs/agents/mobile.md)          |
| `OPS_TOKEN`            | on Cloudflare | Also starts the daily jobs; on Cloudflare it also guards `/_ops/import`                            |
| `DEMO_SIGN_IN`         | no            | `true` for the login page's demo buttons (see "Demo login"); never in production                   |
| `REFUSE_DEMO_PASSWORD` | no            | `true` refuses the demo users' published password on the login page (staging)                      |
| `BUG_REPORT_EMAIL`     | no            | Gets a mail for each bug report (the headers' record button); otherwise it's logged                |
| `DEVELOPER_EMAILS`     | no            | Comma-separated: who may use `/ops`: bug reports, and every organization's deleted records         |
| `BUG_REPORTS_DIR`      | no            | Where bug reports' recordings go (`.bug-reports`); on Cloudflare the `BUG_REPORTS` R2 bucket       |
| `PHOTOS_DIR`           | no            | Where the orders' photos and units' documents go (`.photos`); on Cloudflare the `PHOTOS` R2 bucket |
| `BODY_SIZE_LIMIT`      | with Node     | adapter-node's largest request, 512 KB unless set: set `26M` for photos sent without JS            |

Check who `DEVELOPER_EMAILS` lists before you deploy: they can restore any organization's deleted
records and delete them for good.

### Moving from My24Service

Follow the [offline tenant import guide](docs/plans/my24service/import.md) to export, rehearse and reconcile a tenant before activating access.

### The first organization

A new database has no organization. Create the first one and its owner from a checkout, with the
database's `DATABASE_URL` (on Cloudflare, make it in a local file and import that: see "On
Cloudflare"):

```sh
pnpm run org:create -- --org "Acme Service" --slug acme \
  --owner-email ada@acme.example --owner-name "Ada Lovelace" --modules contracts,invoices,materials,schedule
```

It prints the owner's email address and a generated password, once: pass them on safely. `--slug`
is lower-case letters, digits and dashes; `--modules` lists the optional modules to switch on
(`contracts`, `invoices`, `maintenance`, `materials`, `schedule`, each with what it requires; a new organization has only the
ones listed, and owners can switch modules on and off later); `--help` lists the options. It
refuses a slug or an email address that's taken, so it can also add more organizations later, each
with a new owner. After that, the owner invites everyone else (see "Members and invitations").

Don't run `pnpm db:seed` or `db:reset` against the database: the seed deletes every organization
and its data, and puts demo data and demo users in their place.

### Daily jobs

Once a day the app does some work by itself, organization by organization: for now, the
maintenance module turns the plans that are due into orders, for organizations that switched that
on (Maintenance plans → Settings). On Cloudflare the Worker's Cron Trigger
(`triggers.crons` in `wrangler.jsonc`) starts it inside the Durable Object, with `OPS_TOKEN`;
anything else can with `POST /_ops/daily` (a JSON body, `{}`) and
`Authorization: Bearer <OPS_TOKEN>`. Running it more than once a day does no harm. Without
`OPS_TOKEN` set, nothing can start it. Each run also removes expired deletions and sweeps photos and documents.
It deletes files older than a day if neither a live row nor a kept copy refers to them.

The run's day is the server's (UTC on Cloudflare), and its mail (customer reminders) is
in English: the cron's request has no user's time zone or language.

### Photos and request sizes

Photos of an order (a customer's report, the engineer on site, the office) are shrunk in the
browser to a few hundred KB each. Without JavaScript a form sends them as the phone took them: the
server takes up to 10 MB a photo and 25 MB a request (`src/lib/orders/photos.ts`). Workers take
100 MB a request. On a Node server of your own (`adapter-node`) every request is held to
`BODY_SIZE_LIMIT`, 512 KB unless set: set `BODY_SIZE_LIMIT=26M` there, or even shrunk photos may be
refused.

### The demo's simulations

A demo organization can have a module whose real feed isn't connected yet simulated (SHLTR's
Salvo docks and P1 meters; the seed gives it the rows in `simulation`, real tenants never have
one). While it runs, the module makes its data up over each interval of real time, through its own
ingest path. `POST /_ops/tick`, with the same token as the daily jobs, moves every
running simulation on to now; the bar on the module's page (Start/Pause, speed, reset, for
managers) does it every 15 seconds while the page is open, so a cron is only needed to keep it
going while no one looks. A tick covers up to 20 minutes (`tickCap`), so a cron every 15 minutes
leaves no gap, and the modules make up what's missing since their latest data.

- **Cloudflare**: the Worker's Cron Trigger every 15 minutes (`*/15 * * * *`, next to the daily
  one) does it, asking nothing of the app while no simulation runs.

### On Cloudflare

The app also runs on Cloudflare Workers, with its database in a
[Durable Object](https://developers.cloudflare.com/durable-objects/): one object for the whole
app, whose SQLite is in the same process as the code, so a query is a function call rather than a
round trip. `cloudflare/entry.ts` is the Worker; it wraps the worker that SvelteKit's
`adapter-cloudflare` writes (`ADAPTER=cloudflare`) and runs each request inside the object, which
migrates its database itself when it starts (`cloudflare/migrations/`).

```sh
pnpm exec wrangler login                    # once
pnpm exec wrangler secret put BETTER_AUTH_SECRET
pnpm exec wrangler secret put OPS_TOKEN      # allows importing data (see below), the daily jobs and the simulations' tick
node scripts/push-keys.ts | pnpm exec wrangler secret put PUSH_KEYS   # optional, once: push notifications
pnpm exec wrangler r2 bucket create fieldworks-bug-reports   # once: the bug reports' recordings
pnpm deploy:cloudflare                      # builds with ADAPTER=cloudflare and deploys
```

Set `ORIGIN` in `wrangler.jsonc` to the Worker's URL (or your domain). `DATABASE_URL` isn't used
there. To try it locally in Cloudflare's runtime: copy `.dev.vars.example` to `.dev.vars` and run
`pnpm dev:cloudflare` (wrangler keeps the object's data in `.wrangler/`).

The Worker has two Cron Triggers (`triggers.crons`, in the top level and in `env.staging`):
`0 4 * * *` runs the daily jobs, `*/15 * * * *` ticks the demo's simulations (see "The demo's
simulations"); `scheduled()` tells them apart by `controller.cron`, and has the object answer
`/_ops/daily` or `/_ops/tick` with the `OPS_TOKEN`.

A new object starts empty. Its data comes from a libsql database, through
`POST /_ops/import`, which replaces the data of every table in the export: to start, make the
first organization (or the demo data) in a local file and import that; to move from Turso, export
Turso's. Name the file store's folder after the database (`PHOTOS_DIR`, `.photos` by default) and
the export carries its files too (the orders' photos, the units' documents, the defects' photos),
which the import puts in the `PHOTOS` bucket under the same keys; files already there stay, and the
daily sweep skips files still referenced by live or kept rows. CI can import the demo data into staging so, with the
documents and photos the seed stores (`cloudflare/import.ts`). A database too large for one request goes
in parts: `OPS_TOKEN=… node cloudflare/upload-database.ts start.db .photos https://<worker>`.

```sh
DATABASE_URL=file:start.db pnpm db:migrate
DATABASE_URL=file:start.db pnpm run org:create -- --org "Acme Service" --slug acme --owner-email ada@acme.example --owner-name "Ada Lovelace"
node cloudflare/export-database.ts file:start.db .photos > export.json   # .photos: its files too, if any
curl -X POST https://<worker>/_ops/import -H "Authorization: Bearer $OPS_TOKEN" --data-binary @export.json
```

CI deploys `main` to the Worker above, and every push to `develop` to staging,
`fieldworks-staging` (`wrangler.jsonc`'s `staging` environment, https://fieldworks-staging.devign.workers.dev),
once the checks and tests pass (a push that only changes `docs/` runs and deploys nothing). Staging has a database of its own, which a
deploy keeps: it holds the demo organizations (see "Demo login") and My24Service's real ones. Running the
workflow by hand on `develop` with `reseed_staging` replaces all of it with the demo data. All its mail
goes to the address in its `MAIL_REDIRECT_TO` secret, without which CI doesn't deploy it; its login page has the
one-click demo sign-in (`DEMO_SIGN_IN` in its vars), production's hasn't. Its auth secret and its push
keys are made on the first deploy; its ops token anew on every deploy, used only by CI.

Cloudflare keeps 30 days of the object's history (point-in-time recovery).

#### A brand's server

CI deploys Fieldworks. For another brand, log in as above and replace `acme` below with its folder
name. Its `server` must be a custom domain in the account's Cloudflare zone or
`https://<id>.<account-subdomain>.workers.dev`. A dry run works on any branch, builds locally
and writes the ignored config used for setup. Check the names and account before continuing.

```sh
id=acme
pnpm deploy:brand "$id" --dry-run
config=".wrangler-brand-$id.json"
pnpm exec wrangler r2 bucket create "$id-bug-reports" --config "$config"
pnpm exec wrangler r2 bucket create "$id-photos" --config "$config"
pnpm exec wrangler secret put BETTER_AUTH_SECRET --config "$config"
pnpm exec wrangler secret put OPS_TOKEN --config "$config"
node scripts/push-keys.ts | pnpm exec wrangler secret put PUSH_KEYS --config "$config"
# With an iPhone app: its push notifications, from the brand's own Apple team (docs/agents/mobile.md)
node scripts/apple-push-key.ts AuthKey_….p8 --team <id> | pnpm exec wrangler secret put APPLE_PUSH_KEY --config "$config"
pnpm exec wrangler secret put SMTP_URL --config "$config"
```

Do this once. Accept Wrangler's offer to create the Worker on the first secret. Generate two
independent values with `openssl rand -base64 32` for the first two secrets and keep the ops token
for imports. Use STARTTLS on port 587 for the brand's sender (see below).

Run `pnpm deploy:brand "$id"` from a clean `main` matching `origin/main` now and after each release.
It checks all four secret names and both buckets before building. For the first organization, follow
the import example above with a fresh local database, the brand's server URL and its `OPS_TOKEN`.
Only do this on the empty server. Importing again replaces data.

#### Mail on Cloudflare

Invitations, maintenance reminders and bug reports' mails go out through `SMTP_URL`, with
nodemailer over the Worker's TCP sockets (`nodejs_compat`), from `MAIL_FROM` (in `wrangler.jsonc`'s
vars: `noreply@devign.nl`). Only STARTTLS works there: `smtp://…:587`, not `smtps://` on port 465.
Without `SMTP_URL`, mail is logged (`wrangler tail`, Workers Logs). Set it up once:

1. Make the sender's mailbox, `noreply@devign.nl` at TransIP (devign.nl's SPF already allows
   TransIP's servers), or use another SMTP service that may send for that address.
2. Set the secret on both Workers, with the user and password URL-encoded (`@` is `%40`):

   ```sh
   echo 'smtp://noreply%40devign.nl:<password>@smtp.transip.email:587' | wrangler secret put SMTP_URL
   echo 'smtp://noreply%40devign.nl:<password>@smtp.transip.email:587' | wrangler secret put SMTP_URL --env staging
   ```

3. Check it: on staging, record a bug report (the header's record button) as a demo user; the
   mail goes to `BUG_REPORT_EMAIL`. A failure is in Workers Logs as
   `[bug report] The mail about it couldn't be sent`.

Cloudflare's own Email Sending (a `send_email` binding) would need no secret, but it needs the
Workers Paid plan and the sender's domain on Cloudflare DNS; devign.nl's DNS is at TransIP.

#### Reading the logs

Workers Logs keeps what the Worker logs (`observability` in `wrangler.jsonc`, both environments),
and indexes the fields of a line that is a JSON object. The app logs three kinds
(`src/lib/server/logs/`), each with the app's `version`:

- `type = "error"`: an error the server caught (`side = "server"`, from `handleError` in
  `src/hooks.server.ts`: unknown errors and 5xx, not refusals such as a 404) or one a browser
  reported (`side = "client"`, `reportClientError`, with its `source`: `hook`,
  `boundary:<name>`, `error` or `unhandledrejection`). Both carry the `errorId` the user was shown
  ("Quote this code when you report it"), `message`, `stack`, `route`, the path (`url` on the
  server, `path` from the browser, without the query), the `remote` function (server), and the
  `userId` and `organizationId` of the session. Browser stacks are minified. A server error with
  a cause also has `causes`, outermost first: each one's `message`, and its `code` from SQLite
  (`SQLITE_BUSY`) where it has one, since drizzle's "Failed query" error keeps the driver's error
  there.
- `type = "timing"` (only with `TIMING_LOGS=1`, which staging has): one line per request with
  `route`, `url`, `remote`, `method`, `status`, `ms` (wall time), `transactions.count` and
  `transactions.ms` (the database's transactions: on Cloudflare each holds every other request of
  the Durable Object until it's done) and `queries` (statements); and one per live query when its
  stream closes (`live = true`, `ms` open). A Worker's clocks only move at I/O, so `ms` there is a
  lower bound; the counts are exact.
- `type = "no-tenant"`: a statement on a tenant's table that names no tenant, so it may reach other
  organizations' rows (`src/lib/server/db/tenant-check.ts`; development and the tests refuse it):
  its `tables` and its `query`, without the values. Each statement once per start of the Worker's
  object. Fix it, or add it to the exceptions there.

In the dashboard: Workers & Pages → the Worker → Observability → Events, with the query builder:

- **An error someone quotes**: filter `errorId` = the id. A client line and the server's own share
  it when the error came from the server.
- **The slowest remote functions**: filter `type` = `timing` and `remote` exists; group by
  `remote`; visualise P95 (or max) of `ms`, or of `transactions.ms`.
- **Requests that held up others**: filter `type` = `timing` and `transactions.count` > 0; sort by
  `transactions.ms`. Many `queries` in one request is a lead too.
- **Errors by kind**: filter `type` = `error`; group by `side`, `route` or `remote`.

`wrangler tail --format json` (add `--env staging`) shows the same lines live. Cloudflare's own
invocation logs and traces (each request, with its CPU and wall time, and the object's storage
calls) are under the same Observability tab.
