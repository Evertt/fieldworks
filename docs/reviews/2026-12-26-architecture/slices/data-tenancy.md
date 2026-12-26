# Data foundation and tenancy

Reviewer `data-tenancy`, `develop` at f29e6e3c, 2026-12-26. Observations carry `path:line`; what I infer is marked **(inferred)**. Counts are from app code without tests, seeds and generated files, made with the scripts in this folder (`counts.sh`, `fks.mjs`, `unscoped.mjs`, `subj.sh`). Prototypes ran on a copy of the local demo database in this folder, brought up to migration 0074 (3,843 orders, 5 tenants). Nothing in the repository was touched.

## 1. How the slice really works

```
request ─► Worker ─► the one Durable Object "app" (cloudflare/entry.ts:144)
                       │  durableRequests (ALS): storage, buckets, waitUntil
                       ▼
            SvelteKit: hooks.server.ts
              locale (Paraglide ALS) · time zone (ALS, from the browser's cookie)
              session + user + tenant ─► event.locals (loadTenant)
                       ▼
            gated set: gate() ─► asAdmitted(audience) (ALS)
                       ▼
            handler ─► currentTenant() = currentRun() (ALS) ?? event.locals.tenant
                       ▼
            and(inTenant(t), …) on every statement ─► db (Proxy)
                                                       ├─ Cloudflare: storage.sql, storage.transaction()
                                                       └─ Node: libsql client behind a queue (ALS)
                       ▼
            recordActivity(tx) ─ afterCommit (ALS) ─► announceChange() ─► Maps in memory ─► every open feed ─► push
```

**What shapes it**

- One SQLite database holds every tenant and the auth tables: 130 tables, 1,163 columns, 124 with `organization_id`. Ids are global (one autoincrement across tenants), so an id from the client says nothing about whose it is.
- Tenancy is a **convention per statement**, backed by composite foreign keys per write. Reads have no second line: `docs/agents/tenancy.md:75` says a bare `eq(table.id, id)` "then stands out in review". The guards refuse other _spellings_ of a scope (`hand-written.spec.ts`, "tenant scoping") and portal files that scope by tenant alone (`access.spec.ts`, rule 4). Nothing refuses an office query without any scope.
- Who is working is ambient and composed of five stores: `event.locals`, `runs`, `admitted`, the time zone and the locale.
- The same code runs on two engines with different drivers, transactions, limits and migrations. Production is only ever the Durable Object (no Vercel or Turso any more).
- The memory model is one process: live changes, "last changed" times and push rounds are Maps (`changes.ts:57-81`, `push/deliver.ts:108`).

**Workflows traced**

1. _A contact accepts an invitation, interrupted halfway._ `/invite/[key]` → `accept()` → better-auth's `acceptInvitation` commits a `member` (`invite.remote.ts:86`) → a separate statement links `portal_contact.userId` (`:95`) → a separate transaction logs it (`:113`). Stop the object between `:86` and `:95` (a deploy, an eviction): the invitation is `accepted`, the membership exists, the contact isn't linked. The contact gets a 403 (`session.ts:193-201`). The office sees "expired" (`portal-access.remote.ts:79-83`); inviting again refuses "already a member" (`:147`); revoking skips the membership, because the contact has no `userId` and the invitation isn't pending (`:211-234`), and deletes only the contact. The members page leaves customers out (`members.remote.ts:58`). **No page can repair it.** The window is small; the point is that the app cannot make this atomic while it doesn't own the tables.
2. _An office order reaches an engineer's phone._ Form → `forMembers` → service → `createOrders(tx)` checks references with `idsInTenant` → `nextNumber(tx)` → insert → `recordActivity(tx)` → commit → `afterCommit` → `announceChange(organizationId, …)` → the engineer's `liveFeed` → `feedFor()` asks `readable()` _inside the original request_ through `inThisRequest()` (`db/index.ts:74`) → the page refreshes. Clean; the only awkward part is that a live query's later answers live outside the request, so `awaitingAcceptance(organizationId)` takes the tenant as an argument where everything else reads it.
3. _The daily run._ Cron → `/_ops/daily` → `inServerZone(runDaily)` → per organization `tenantOf(id, { roles: [] })` + `asSystem()` → modules' jobs → automations' mail. In production "server zone" is UTC, so the mail tells customers a time in UTC (section 7).
4. _Work sent to a partner company._ `send()` (`partners/server/shares.ts:15`) opens one transaction, reads the local order, switches tenant with `across(tx, peer)`, creates a customer, site and order **in the other tenant**, gets its number back, and writes both sides. `withdrawPair()` recurses over onward partners A→B→C in one transaction.

## 2. Repeated solutions

| Problem                              | Implementations                                                                                                                                                                                             | Shared                                  | Must stay different                         | Share instead (owner)                                       | Goes away                                                             | Risk                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------- |
| Keep a statement in the tenant       | `inTenant` 624, `idInTenant` 258, `idsInTenant` 36, `tenantJoin` 265, `sameTenant` 58 = **1,241 calls in 259 files**; explicit `eq(x.organizationId, …)` 22; raw SQL 5                                      | one equality                            | about a dozen deliberate cross-tenant reads | the `db` handle (`db/tenant.ts`)                            | the calls; about 1,565 lines mention them, 213 lines are nothing else | the handle is security code: needs its own spec |
| Give a new row its tenant            | about 109 insert sites, 178 `currentTenant()` mostly for this                                                                                                                                               | same value                              | none                                        | the handle's `insert`                                       | the lines                                                             | none found                                      |
| Someone in the tenant                | `engineer.user_id`, `portal_contact.user_id`, `customer_manager.member_id`, 23 more `user_id`-like columns; about 18 business joins to `user` for a name                                                    | "a person here, with a name and a role" | the log keeps the name as it was            | a `person` table per tenant (section 3, 2)                  | joins to auth; hand-made cleanup on leaving                           | migration of 26 keys                            |
| Invite someone                       | better-auth's plugin (4 calls), `ops/organizations.server.ts` `invite()`/`replaceInvitation()` by hand, the My24 import by hand                                                                             | insert, log, mail                       | who may, what it links to                   | `invitePerson(tx, …)`                                       | two of three; `asUser()` twice; `recordActivityAfter` (6 uses)        | none                                            |
| Become the system in a tenant        | `daily.ts:54`, `simulation.ts:58` and `:112`, `integrations.ts:159` + `modules/hooks.ts:64`, `access/index.ts:95`, `partners/bridge.ts:22`, `automations/engine.ts:165` (this one keeps the member's roles) | load tenant, no roles, `asSystem`       | why (cron, token, partner)                  | `asSystemIn(organizationId, cause, work)`                   | six copies                                                            | none                                            |
| Whose clock is it                    | the browser's cookie; `inServerZone` (UTC in production, 4 callers); `partnerZone = "Europe/Amsterdam"` (`partners/server/records.ts:15`); `energy_site.time_zone`                                          | the tenant's working day                | a site can have its own                     | a time zone and language on the tenant                      | `inServerZone`, `partnerZone`                                         | a setting to fill                               |
| Identity of the current work         | `locals` + `runs` + `admitted` + zone + locale; about 27 functions read parts of it                                                                                                                         | one answer: who, where, as what         | –                                           | one `Actor`                                                 | four stores                                                           | see section 3, 4                                |
| Make tenant rows unique per tenant   | 49 `<table>_organization_id` indexes, 145 composite keys, 10 `*_organization_id` shadow columns with checks                                                                                                 | the tenant is part of every key         | –                                           | only a database per tenant removes it                       | see section 3, 5                                                      | –                                               |
| Transactions take turns              | `createQueue()` (`serialize.ts:17`), `storage.transaction()` (`durable.ts:70`)                                                                                                                              | the same promise                        | none wanted                                 | one storage contract                                        | one of them                                                           | section 3, 3                                    |
| Find the row or tenant from a secret | QR token, integration token hash, invitation key, push endpoint, partner code                                                                                                                               | lookup before the tenant is known       | what it proves                              | an explicit `platform` handle; keys that carry their tenant | implicit exceptions                                                   | –                                               |

## 3. Major opportunities

### 1. The database handle is the tenant (confidence: high)

**Observation.** 881 chains read or write a tenant table (651 `select`, 101 relational, 89 `update`, 40 `delete`). All depend on someone writing the scope. In 124 of them (14%) the scope arrives in a variable, so no text guard could check them. I read about 30 of those and found no leak: the discipline holds, at the cost of 1,241 calls. The cost also shows elsewhere:

- `engineer.ts:87-93` writes the tenant in as a literal, because bound it "put a unit's read near the 100 a Durable Object takes" (commit 775c1f09: 96 values became 26).
- `status-sql.ts:53-57` scopes to "the component's tenant, not its unit's, as SQLite can't look two queries out".
- `figures.ts:227-232` needs `zoneTable` because `organization_id` is ambiguous in a subquery.

**Root cause.** Tenancy is modelled as a property of each query. It is a property of the connection.

**Design.** Every statement already passes one place (`parameterCheck`, `db/index.ts:17`). Put the scope there. In SQLite a CTE shadows a table of the same name, so the door puts the tenant's rows in front of every statement:

```sql
with "order" as not materialized (select * from main."order" where organization_id = 'org-north'),
     "customer" as not materialized (select * from main."customer" where organization_id = 'org-north')
select … from "order" inner join "customer" on "order"."customer_id" = "customer"."id" …
```

Any tenant table named anywhere in the text, raw SQL and nested subqueries included, _is_ the tenant's. A superfluous CTE is harmless, so finding the names may over-approximate. That makes it safe by construction for reads.

```ts
// db/tenant.ts, the only file that turns a storage into a database
export const db = facade(() => handleOf(storage(), actor().tenant));  // resolved when a query starts
export const platform = facade(() => handleOf(storage(), null));      // every tenant's; allowed in ~12 files

// writes: a CTE can't be the target of an update, so the builder adds what the CTE can't
update(t).set(v).where(w)  →  where(and(t.organizationId = tenant, w))   // also without a where
delete(t).where(w)         →  the same
insert(t).values(v)        →  { organizationId: tenant, ...v }           // another tenant's id throws
```

A statement that names a tenant table while no tenant is known throws. An `update` or `delete` text on a tenant table without the condition throws. `tx` resolves the same way.

**Tried** (`handle.mjs`, `try.mjs`, `hard.mjs`, `writes.mjs`, `probes.mjs`; the app's real schema, drizzle, `node:sqlite` 3.54):

| Shape                                                                                     | Rows equal to today's, 4 tenants | Plan                                                    |
| ----------------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------- |
| list with joins, by id, by number, counts, log, relational `with`                         | yes                              | same indexes                                            |
| engineer's orders (raw `exists` on colleagues); a site-limited contact's (three `exists`) | yes                              | same                                                    |
| energy: aggregates per zone, `cross join` on 20,531 readings                              | yes                              | same; 1.93 → 1.75 ms and 5.02 → 4.92 ms                 |
| condition status, three levels deep, in select, sort and filter                           | yes                              | same, one subquery no longer correlated; 27.8 → 24.7 ms |
| unscoped `count(*)` on orders                                                             | 320 of 3,843                     | –                                                       |
| update/delete of another tenant's row by id                                               | 0 rows                           | –                                                       |
| update without any `where`                                                                | 320 rows, the tenant's           | –                                                       |
| insert pointing at another tenant's order                                                 | foreign key refuses              | –                                                       |

Cost: preparing a statement goes from about 7–10 to 20–29 µs; rewriting is under 1 µs (cached by text); a handle takes 0.4 ms, once per tenant. Bound values drop (6 → 1 for the contact's orders).

**Before and after**, a card with a unit's open orders:

```ts
// today: five things to remember
db.select({ … }).from(order)
  .innerJoin(...tenantJoin(customer, order.customerId))
  .innerJoin(orderUnit, and(eq(orderUnit.orderId, order.id), sameTenant(orderUnit, order)))
  .where(and(inTenant(order), eq(orderUnit.equipmentId, id)))
// after: the question
db.select({ … }).from(order)
  .innerJoin(customer, eq(order.customerId, customer.id))
  .innerJoin(orderUnit, eq(orderUnit.orderId, order.id))
  .where(eq(orderUnit.equipmentId, id))
```

**The least convenient cases**

- _Partners_ write in two tenants in one `tx`. It works, because `db` and `tx` resolve the tenant when a query starts, so inside `across()` they are the peer's. A handle fixed when the transaction opened would break here.
- _A lazy query returned from `asSystem(tenant, () => db.select()…)`_ is executed after the run ended. The tenant must therefore be taken when the builder is made, not when it executes. The facade does that.
- _Undo's `captureRows()`_ asks up to 100 `exists` in one statement: 64 probes prepared in 0.53 instead of 0.19 ms, same answer. Its raw insert and update (`undo/values.ts:27`, `undo/rows.ts:317`) are the only raw writes in the app.
- _`push_subscription`_ has a globally unique `endpoint` and takes a browser over from another tenant (`subscriptions.ts:25-45`). It isn't tenant data: declare it a platform table.
- _`contract_equipment`_ is the one business table without the column. Add it; the door then has no exceptions.
- _`member` and `invitation`_ have the column but better-auth reads them without a tenant. The door scopes what `tenantTable()` declared, so they stay outside until opportunity 2.

**What disappears.** The five helpers and their 1,241 calls; about 109 tenant lines on inserts; the two tenant-scoping guards; the literal, `zoneTable` and "two queries out" workarounds; the rule itself in `AGENTS.md`. The composite keys stay as the guard on writes.

**Migration.** Scoping twice is harmless. Turn the door on first with every `inTenant()` still there and run the whole suite: that proves equivalence. Then a codemod removes the calls, section by section.

**Trade-offs.** Logged SQL is longer. The door is small but critical, and needs a spec of its own with the shapes above. Someone reading a query must know that `db` is the tenant's; the import name could say so.

**Rejected.** _Row-level security for audiences too_ (the access registry's `visible()` as the CTE's condition): the portals legitimately read across it, a customer sees the first name of an engineer whose record they can't read, an engineer reads colleagues' finished work (`doneAtCustomerOf()`). Tenant crossings are a dozen; audience crossings are everywhere. _TEMP views with a "current tenant" row_: state on the one connection all requests share. _A table prefix per tenant_: 124 tables × 27 tenants. _Injecting the condition in drizzle's builders only_: misses 68 raw `from`/`join` lines in 35 files. _A checker that only refuses unscoped statements_: a good first day, keeps all 1,241 calls.

**What would raise confidence.** One run on workerd: that its authorizer accepts `main."order"` inside a CTE. I couldn't test that without starting a server.

### 2. The tenant's people are the tenant's records; identity is a small directory (confidence: medium-high)

**Observation.** Business tables point at auth 28 times besides `organization`: 26 columns to `user`, one to `member` (`customer_manager`), one to `session` (`push_subscription`). Almost every join behind them asks one thing: what is this person called here? Leaving the organization is handled three ways: `customer_manager` clears itself because it references the _membership_; `portal_contact` is deleted by hand; `engineer.user_id`, saved views, table memory and notification marks stay, and each reader checks membership again.

Meanwhile better-auth's organization plugin contributes 13 calls in 5 files. Its HTTP endpoints are blocked (`hooks.server.ts`), its rules are written again in `lib/auth/members.ts` (its header says so), its messages are English only, and it commits outside the app's transactions. Hence `recordActivityAfter()`, `asUser()` twice, the compensation at `invite.remote.ts:105-111` and the dead end in workflow 1.

**Root cause.** "A user" and "a person in this company" are one concept in the code because a library owns both.

**Design.**

```ts
export const person = tenantTable("person", {            // replaces member
  userId: text("user_id"),                                // null until they accept
  name: text().notNull(), email: text().notNull(),        // as this company knows them
  roles: json<MemberRole[]>().notNull(),                  // no more parseRoles("owner,engineer")
  invitedUntil: moment(), leftAt: moment(),               // invited → here → left, one row
}, …, { referenced: true });

acceptInvitation(key, user) = db.transaction(async (tx) => {
  const who = await claim(tx, key);       // pending, not expired, this address: else Refused
  await linkContact(tx, who, user);       // same transaction
  await recordActivity(tx, { action: "accepted", … });
});
```

better-auth keeps what it is good at: `user`, `account`, `session`, `verification`, passwords, cookies. Notes, photos, sign-offs and movements reference `person`; managers, engineers and contacts are a `person` with a role and a link.

**One change, before and after:** "someone who leaves loses their engineer link and their devices". Today: `removeMember` in the plugin, then find each `user_id` holder and decide. After: one transaction sets `leftAt`, and the keys' own actions do the rest, logged and undoable like any record.

**What disappears.** 13 plugin calls, `recordActivityAfter`, both `asUser`, comma-separated roles and their `like '%,customer,%'` SQL (`members.remote.ts:34`), about 18 joins to `user`, the unrepairable state.

**Trade-offs.** A migration over 26 columns, two of the largest tables included. A name change on the account must reach each company's `person`, or deliberately not: today an engineer's name already differs from their account's (`session.remote.ts:35`). That is a **product decision**. Active organization on the session becomes our own field.

**Rejected.** Keeping the plugin with its adapter inside our transaction: its `accept` still knows nothing of a contact.

### 3. One database runtime: the Durable Object's storage, also on Node (confidence: high)

**Observation.** The split costs: two migration streams (75 and 67 files, 21 MB and 20 MB with snapshots; 8 shared migrations differ, some rewritten by hand); `migrations.spec.ts` (959 lines) holding both; `serialize.ts` beside `durable.ts`; a cast that types one driver as the other (`db/index.ts:55`); error matching by code _or_ message (`db/errors.ts`); an export, an upload and an import to cross over; 28 test files that call `db.$client`. Semantics differ as well: a nested `db.transaction` is part of the outer one in production and a second connection waiting for a lock on Node. There are no nested ones today, but nothing says so. And a query is shaped around a wrong answer of the _test_ engine: `undo/rows.ts:88`, "SQLite 3.45 seeks the covering index with the wrong column".

The written reason: "committed migrations aren't edited; so `cloudflare/migrations/` starts from a baseline" (`docs/plans/cloudflare.md`). The spike had recommended the opposite: "switch to `dialect: sqlite` and squash to a baseline, so one migration stream runs on both" (commit db8ce912). Nothing has to be edited: production only ever ran the second stream, and libsql's is now a development convenience.

**Design.** `DurableStorage` (`durable.ts:25`) already asks for just three things. Implement it on Node's own SQLite:

```ts
nodeStorage(path): DurableStorage = { sql: { exec }, transactionSync, transaction }   // ~40 lines, node:sqlite
```

**Tried** (`node-storage.mjs`): the app's unmodified `drizzleDurable()` with the unmodified production migrations made all 132 tables in 132 ms; a throw after an `await` rolled back; five concurrent "pick the next number" transactions gave 1–5; relational queries work.

**What disappears.** `@libsql/client`, `drizzle/`, `db-generate.ts`'s second pass, `drizzleQueued`, the cast, the libsql half of the migrations spec, the rule "check and commit both". The export becomes a copy of a file.

**The least convenient case.** On Cloudflare the input gate keeps other requests out of an open transaction. On Node a second request can run between two awaits, and with one connection it would write _inside_ the first one's transaction. So Node needs what the queue does now: code outside the transaction reads on a second connection (WAL, committed data only), and its bare writes wait or fail. That is the one real piece of design left.

**Trade-offs.** Self-hosting on Turso would end (nothing uses it; **label: product decision, small**). The tests still don't run on workerd; two or three smoke tests on `wrangler dev` would cover what only it has.

### 4. One actor (confidence: medium-high)

**Observation.** Is the ambient state one coherent model? Nearly: every reader goes through `requireUser()`, `requireTenant()` or `viewer()`, and `runs.ts` is guarded. But the answer to "who is this work for?" is spread over five stores with precedence rules: `currentRun() ?? locals` (`session.ts:119-129`), `systemTenant()` before `admitted` before the roles (`viewer.ts:48-51`), `currentRun() ?? getRequestEvent()` (`per-request.ts:10`). Entering other work sets some and inherits the rest: `asDeveloperIn` sets two, `asSubscriber` two, `asSystem` one. Zone and language are always inherited, unless the caller remembers. `setModules` patches `locals.tenant.modules` by hand (`settings.remote.ts:117`).

The omission has a cost: a tenant has no time zone or language of its own. The system works in the server's, UTC in production, and writes that in customers' mail (section 7). CI sets `TZ=Europe/Amsterdam` (`ci.yml:36,61`), so the tests can't see it.

**Design.**

```ts
interface Actor {
	tenant: Tenant | null; // with its timeZone and locale
	who: Member | Developer | { system: "daily" | "automation" | "integration" | "partner" };
	as: Audience;
	zone: string;
	locale: Locale; // a browser's, else the tenant's: never the server's
}
runAs(actor, work); // the one AsyncLocalStorage; a gate, a cron, a token, a push all make an Actor
```

`perRequest` keys on the actor. `currentTenant()`, `viewer()`, `getTimeZone()` and `getLocale()` read it. The storage and the transaction's callbacks stay apart: they are about the database, not about who.

**What disappears.** Four stores, `inServerZone`, `partnerZone`, six hand-made ways of becoming the system, `asAdmitted` inside `startRun`. Opportunity 1 then has one source for its tenant.

**Trade-offs.** SvelteKit owns `getRequestEvent()`, so the hook must open the actor and the gate narrow it. A tenant's zone and language are two new settings (**product decision**: sensible defaults are Amsterdam and Dutch).

**Rejected.** Passing a context argument through 178 callers: honest, but it buys nothing here.

### 5. One object per tenant: yes, later, and not for simplicity (confidence: high on the order, medium on the moment)

**What crosses.** 122 keys to `organization` (they vanish), 26 to `user`, 1 to `member`, 1 to `session`. After opportunity 2 only the push subscription and the bug report still do. The stated blocker, "the auth tables are joined and referenced by the business tables", is real but small.

**The directory** (one small object): `user`, `account`, `session`, `verification`; `organization` (id, slug, name); an index `(user_id, organization_id)`; integration token hashes with their tenant; push subscriptions (they belong to a session); bug reports. Less than expected:

- _QR codes_ need no index. Whoever scans must be signed in and a member (`qr.ts:70-90`), so ask their own one to three tenants for the token. Old My24 labels work the same way.
- _Invitations_ need no index. The key is signed already (`invitation-key.ts`); sign the tenant into it. Old links live seven days.

**Features**

| Feature                                              | How                                                                                                                                                                                             |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Request                                              | the Worker asks the directory who and where, then hands the request to that tenant's object. The object checks its own `person`, so a removal works at once even if the index lags              |
| Membership change                                    | tenant's transaction first, then an outbox line updates the index; repeating is harmless                                                                                                        |
| Daily jobs, ticks                                    | the Worker lists tenants and calls each object. Isolated failures, own CPU allowance                                                                                                            |
| Developers                                           | `asDeveloperIn(id, () => …)` takes a closure, which can't cross objects. Route the _request_ to that object with the developer's identity instead. `/ops/organizations` fans out for its counts |
| Contacts of several companies, switching, mobile app | the session's active organization picks the object, as it picks the tenant now                                                                                                                  |
| Live changes                                         | natural: the Maps lose their organization key. `changes.ts` still describes itself that way                                                                                                     |
| Migrations                                           | already per object, at start (`entry.ts:49`). A sleeping tenant migrates on its next visit, so migrations must stay runnable from any older state                                               |
| Backups                                              | recovery is per object and in place (Cloudflare's docs). Today restoring one tenant means restoring all. No code calls it in either design                                                      |
| Import                                               | today's import unchanged: it replaces one object's tables, which is then one tenant                                                                                                             |
| Development, tests                                   | a file per tenant and one for the directory, on opportunity 3's storage                                                                                                                         |

**The least convenient case is the partners module.** `send`, `decide`, `withdraw`, `revise`, `report` and the hours each write two tenants in one transaction, and `withdrawPair` a chain. Two objects have no shared transaction, and awaiting one from inside the other's would hold both and can deadlock. The model is halfway there: each side has its own row and snapshot, and `revise()` is a three-way merge. It would need an outbox with idempotent messages and two new states, "sending" and "withdrawing": a withdrawal can cross with the partner starting work. That is a **product decision**. Keeping linked companies in one object is the alternative.

**What would disappear on top of opportunity 1.** 124 columns and 10 shadow columns; 145 composite keys become plain; 49 helper indexes; the first column of 235 indexes; `tenantRef`, `optionalTenantRef`, `withTenantRefs`, `tenantOne`; most of the 82 tests titled for isolation. **What appears:** routing, the directory's interface, two outboxes, fan-outs, version skew between objects. I expect the code to come out about even **(inferred)**.

**The queue is not the reason.** Statements are synchronous and I/O is kept out of transactions, so a transaction holds others for about its own CPU time. The shared resource is the object itself: one thread renders every tenant's pages, makes every PDF and hashes every password, and one crash or restart drops everyone's streams.

**So is it worth it?** For simplicity, no: opportunity 1 gives most of that without moving a byte. For operations, yes, when one of these is true: a customer needs their data restored, exported or erased alone; staging's timing lines show tenants slowing each other; the database nears a few GB; or tenants move over one by one. The last is close. The My24 import guide warns "Never use it to merge one tenant into a populated object" (`import.md:116`), and a production dump there has 27 tenants. If that is the _only_ driver, there is a cheaper way: raise `sqlite_sequence` in the offline file to a free range before importing, then append that tenant's rows. Imported people are invitations, not users, so little else can collide **(inferred, not tried)**.

**Order:** 3 → 1 → 4 → 2 → the directory as a module with today's tables behind it → partner messages → split. Each step pays for itself, and after 1, 2 and the directory no feature code knows how many databases there are.

**Rejected halfway designs.** _SvelteKit in the Worker, database in the object_: every query is a round trip again, which is what the move away from Turso solved. _Big tenants in their own object, the rest together_: possible after the split's preparation, and the natural first use of it.

### Can the schema be the source for more than tables?

It already is, twice, and both are among the best code here: undo walks the foreign keys to know what goes with a record (`undo/rows.ts:42-75`), and the wiki draws the data model from the snapshot. Beyond that:

- **Yes, server facts.** 41 `rows(table, table.id)` and 16 `partOf(parent, table, column)` restate a table's id and its cascading parent. `tenantTable(…, { record: "contract", label: "number" })` could give the access registry, `versionsOf`, `saveAndLog` and `deleteAndLog` the type, label and parent, leaving only the audiences to write.
- **Partly, the log.** 66 `ref`s mostly follow a foreign key, and `day`/`moment` formats a column type. But subject types run in the browser and the schema doesn't, so it takes generation, and money, percent and count are all `integer`. Nouns, pages and verbs (75 types) are real information.
- **No, validation.** A form's fields aren't its columns: day and time become one moment, a window becomes two.

Worth doing with the record definition another reviewer may propose, not on its own. Confidence: medium.

## 4. What is excellent

- **Composite foreign keys with the tenant** (`columns.ts`). They refused my forged insert when everything else was switched off. Keep them until each tenant has its own file.
- **Gated sets as the only way to make a remote function**: the right idea, at the right place. Opportunity 1 applies it to the database.
- **The log inside the transaction, announced after commit** (`log.ts`, `serialize.ts`): one mechanism gives history, live pages, bells and push, and a rollback tells nobody.
- **`checkParameters` on every statement everywhere**: a production limit made a development error. It is the proof that a statement door works.
- **`runs.ts`**: small, guarded, and the seed of the actor.
- **The access registry**: one rule per type answers "may I?" and "which ones?".
- **Undo from the schema**, and the import parents-first.
- **The comments.** They state reasons and measurements, which is why this review could test them.

## 5. The radical question

Built from scratch, nothing below the edge would know about tenants, engines or requests. The edge makes an **actor**; the actor opens a **database**; the database is the tenant's. Everything else asks plain questions.

The problem treated as given is _remembering_: whose data (1,241 times), which engine (two streams, two drivers), whose clock (four answers), who left (three ways). Each is context known once, at the edge, and rebuilt at every use.

If only one change: opportunity 1. It turns the app's most important guarantee from a habit into a property, removes the most code, and makes "one database or many?" a deployment question.

## 6. What I read and didn't

**Read in full:** `src/lib/server/db/` except seeds, `auth/`, `access/`, `changes.ts`, `live.ts`, `simulation.ts`, `jobs/`, `records.ts`, `save.ts`, `numbering.ts`, `activity/log.ts`, `push/deliver.ts`, `subscriber.ts`, `subscriptions.ts`; `src/lib/auth/`; `hooks.server.ts`; `cloudflare/entry.ts`, `import.ts`; the partners module's server; invitation, members, portal access, engineer accounts, account managers, QR and `/ops` code; the four documents and the October spike (db8ce912).

**In part:** automations, energy, condition, quotations, undo, the test harness, the My24 import guide.

**Not:** most modules' queries beyond the automated scan, the seeds, the mobile app's code, the migrations' SQL, `scripts/my24`. No test, server or workerd was run. The prototypes used `node:sqlite` 3.54, not Cloudflare's build.

## 7. Real bugs met

1. **Automation mail tells customers and engineers UTC times in production.** `engine.ts:167` and `_ops/daily/+server.ts:13` run in `inServerZone()`; `mail.ts:75-76` formats `{{date}}` and `{{time}}` with `getTimeZone()`; README:278 says the server's zone is "UTC on Cloudflare". A visit at 09:00 in Amsterdam reads 07:00 in summer, 08:00 in winter, and an appointment just after midnight gets the wrong date. `automations.spec.ts:202` expects "09:00" and passes because CI sets `TZ`. Verified by reading the whole path, not by sending a mail.
2. **A quotation stays open one or two hours too long in production**: `quotations/server/offers.ts:37,47` and `list-sql.ts:27` compare with the UTC day. Same cause.
3. **An interrupted acceptance can't be repaired from the app** (workflow 1). Verified by reading each branch.
4. **No restore path.** The README counts on 30 days of recovery, but recovery needs code in the object (`getBookmarkForTime`, `onNextSessionRestoreBookmark`), and `cloudflare/` has none.

---

## Appendix: the prototype of the scoping handle

Ran with `node` on a copy of the local demo database, brought up to the newest migration (`local.db`
beside the script; `repo` is the checkout).

```js
// Prototype: one door for every statement, which scopes it to a tenant.
import "<checkout>/node_modules/temporal-polyfill/global.js";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
const repo = "<checkout>/";
const req = createRequire(repo + "package.json");
const imp = async (n) => import(req.resolve(n));
export const orm = await imp("drizzle-orm");
const { drizzle } = await imp("drizzle-orm/sqlite-proxy");
export const schema = {
	...(await import(repo + "src/lib/server/db/schema.ts")),
	...(await import(repo + "src/lib/server/db/modules.gen.ts")),
};
export const lite = new DatabaseSync(new URL("./local.db", import.meta.url).pathname, {
	readOnly: false,
});
const names = new Set(
	lite
		.prepare(
			"select m.name from sqlite_master m where m.type='table' and exists (select 1 from pragma_table_info(m.name) where name='organization_id')",
		)
		.all()
		.map((r) => r.name),
);
const cache = new Map();
const quote = (id) => `'${id.replace(/'/g, "''")}'`;
/** Every tenant table the statement names, as the tenant's rows of it. */
export function scoped(sql, org) {
	let used = cache.get(sql);
	if (!used) {
		const bare = sql.replace(/'(?:[^']|'')*'/g, "''");
		used = [
			...new Set(
				[...bare.matchAll(/"([^"]+)"|\b([a-z_]+)\b/g)]
					.map((m) => m[1] ?? m[2])
					.filter((n) => names.has(n)),
			),
		];
		cache.set(sql, used);
	}
	if (!used.length) return sql;
	const ctes = used
		.map(
			(n) =>
				`"${n}" as not materialized (select * from main."${n}" where organization_id = ${quote(org)})`,
		)
		.join(", ");
	const own = /^\s*with\s+(recursive\s+)?/i.exec(sql);
	return own ? `with ${own[1] ?? ""}${ctes}, ${sql.slice(own[0].length)}` : `with ${ctes} ${sql}`;
}
export const log = [];
export const tenantDb = (org) =>
	drizzle(
		async (sql, params, method) => {
			const text = org ? scoped(sql, org) : sql;
			log.push({ text, params });
			const st = lite.prepare(text);
			st.setReturnArrays(true);
			if (method === "run") return { rows: [], ...st.run(...params) };
			const rows = st.all(...params);
			return { rows: method === "get" ? rows[0] : rows };
		},
		{ schema },
	);
export const plan = (text, params) =>
	lite
		.prepare("explain query plan " + text)
		.all(...params)
		.map((r) => r.detail);
```
