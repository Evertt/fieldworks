# Recently deleted: restoring for up to a month

**Goal:** a deleted order, unit, customer, engineer, contract, material or category can be put back for
30 days, by the organization's managers and by our customer service. Undo keeps its 30 seconds.

**Follows** [undo-groundwork.md](undo-groundwork.md), which keeps every deleted record as a `deletion`
with its rows. Background: [extras-fable.md](../reviews/undo/extras-fable.md),
[extras-astra.md](../reviews/undo/extras-astra.md).

**The goals, in order:** simple to maintain; other modules carry as little as possible; as capable as
those allow.

## Decided

- **No `deletedAt`.** Rows are kept apart, so no list, report or module has to leave them out.
- **30 days**, then gone for good. The existing daily run does it, files included.
- **The user's Undo stays 30 seconds.** The first to put a record back uses the deletion up.
- **A page "Recently deleted"** for managers (owners and admins), in their own tenant: what, who
  deleted it, when, until when it can come back. Restore, and Delete for good.
- **Customer service** (the developers, `forDevelopers`) can always do the same for any tenant, but
  must give a reason. The tenant's log shows who did it and why.
- **A contract isn't restored** when one of its units is covered by another contract in the same period.
  The refusal names the unit and that contract. This goes for Undo too. A material whose name is taken
  is refused the same way, as its form does.
- **Parts deleted on their own** (a site, a document, a photo, a component) come later. Parts deleted
  along with their record normally come back with it. If a contact's account is gone for good,
  a manager can restore the customer without that contact. Undo refuses an incomplete restore.

## What a restore does

It puts the rows back with the same ids. It's as close as today allows, not a trip back in time. Unlike
Undo, it doesn't mind that modules were switched on or off, or that something was logged since. No mail
is sent. It's refused, as a whole and with a reason, when:

- a serial number, SKU or other unique value is in use again;
- what it belongs to is gone. If that was deleted too, the message says to restore that first, by name;
- there's too little stock for an order's lines, which it takes at today's level;
- a migration changed its table so the kept row no longer fits;
- a module's own rule refuses it (the contract above).

**Optional links** (foreign keys that are `set null`) never block a restore:

- its target is gone for good (a note's author whose account was removed): the link comes back empty;
- its target is itself kept: the link comes back empty, and is kept with the target's deletion, so it
  returns when the target does;
- the record that pointed to it is itself kept: the link is put into that kept row.

A pair linked this way can come back in either order. This lives in `restoreRows()`, from the
schema. No module does anything for it.

**Delete for good** deletes the `deletion` with its rows at once. Its files go with the daily sweep, as
for any deleted record: within two days, which the dialog says.

**The log.** Two new actions: `restored` and `erased`. A restore marks the deletion's entry with
`undoneAt`, as Undo does, so the record counts as there again. Both can carry a note: customer
service's reason.

## Measurements and decisions

The seed measurements count only the JSON in `deletion_row.values`.

| Record   | Median rows |   Median JSON | Large example                              |
| -------- | ----------: | ------------: | ------------------------------------------ |
| Order    |      2 to 4 | 0.6 to 2.6 kB | 183 rows, 37 kB with signatures            |
| Unit     |      2 to 3 | 0.4 to 0.9 kB | 27 rows, 6.5 kB                            |
| Customer |      4 to 9 |   1 to 1.9 kB | 27,725 rows, 2.6 MB, mostly meter readings |

In a separate test one tenant had 5,000 unexpired deletions and 100,000 kept rows (5,000 orders,
5,000 photos and 90,000 readings). At about 250 bytes per row that's roughly 25 MB of JSON, before columns and indexes.

Times in milliseconds are medians of nine warm runs on SQLite 3.55.0 in memory. They cover
only SQL, excluding the live number scan, driver, network and app. The last column used
experimental expression indexes with fixed JSON paths and number offsets.

| Query                                           | Indexes in 0043 | Experimental |
| ----------------------------------------------- | --------------: | -----------: |
| Check for expired deletions, none due           |           0.002 |        0.002 |
| Find the highest kept order number              |            2.01 |        0.002 |
| Check two file keys                             |            2.16 |        0.007 |
| Look up a missing order id                      |           27.61 |         1.57 |
| Look up a missing reading id (stress test only) |           56.96 |         1.73 |

We left these cases as they are:

- **5. Modules switched off.** Restoring an order with Materials off skips stock checks.
  Restoring a unit with Contracts off skips the overlap check. Switching the module back on
  doesn't fix stock or coverage. Its rules run again at the next relevant change.
- **6. Three rare cases need manual correction.** A restore can commit between a form's check
  and its save, leaving duplicate material names or overlapping contracts. If the only quote
  using a material is deleted, changing metres to pieces can turn 0.5 m into half a piece on
  restore. If two successive last orders of a maintenance plan are both deleted, the first one
  restored becomes the plan's last order.
- **7. No extra indexes.** At this size the kept rows add about 2 ms per number and checking for a
  missing order takes about 28 ms. Repeated misses can hold up other writes. The current
  queries would also need changes to use the experimental indexes.
- **8. A unit changed customers.** Leave it out of the old customer's restored contract.
  Refusing the whole contract could prevent it from ever coming back. The warning names the
  incomplete contract without identifying the missing unit.
- **9. Delete for good takes one record.** A customer's orders and units that were deleted earlier stay
  until their own 30 days are over, or until they're deleted for good themselves. The activity log
  keeps its entries, old contact details included, as it did before.
- **10. A second order for a critical unit.** If its open order is deleted, condition's daily run can
  plan a new one. Restoring the old order then leaves two open.
- **11. The daily run needs `OPS_TOKEN`.** Without it nothing goes for good on time, files included.
- **12. A restored completed order tells its engineer it was assigned to them.** The restore's entry
  doesn't record the order's status, so the notification's rule can't tell.

## Tasks

Global constraints: `CLAUDE.md` and `docs/agents/`. Every task has its tests, English and Dutch texts,
and ends with `pnpm run check` and `pnpm knip` clean and a commit.

### Task 1: keep for 30 days, restore and erase (server)

Files: `src/lib/server/undo/` (a new `restore.ts`, `rows.ts`, `run.ts`), `schema/undo.ts` with a
migration in both streams, `src/lib/activity/undo.ts`, `src/lib/models.ts`, the contracts' and
materials' `server/`.

- `deletion` gets `operation` (text, not null): which operation puts it back. The migration fills it:
  `orders.delete` for orders, `record.delete` for the rest.
- `KEPT_FOR` becomes 30 days (in hours: an `Instant` adds no days). What says ten minutes changes too.
- `restoreDeletion(id, operations, { note }?): Promise<{ subject: Subject, leftOut: boolean }>` and
  `eraseDeletion(id, { note }?): Promise<Subject>`,
  each in one transaction. An empty optional link doesn't set `leftOut`. Both return a 404 for
  another tenant's deletion, an expired or used one, and a type the viewer may not change or whose
  module is off.
- `restoreRows()` handles optional links as above, and names the kept record to restore first. Look links
  up only when a foreign key refuses or a relink finds no live row, so the usual restore costs no more.
- An extension point, a vote asked after the rows are back in the same transaction, by Undo and restore
  alike: `{ tx, type, id }` answers a refusal or none. Contracts and materials answer it with the check
  their form uses. Use the extension system's own kind of point.
- A spec that every table with files is known: a schema column that holds a stored file's key is named
  `object_key`, or the spec fails.
- Tests: each refusal; each optional-link case in both orders; a restore after modules changed; the round
  trip for all eight kinds (`tenantDump()`) through `restoreDeletion()`; South can't restore or erase
  North's; an expired one is a 404; a restored record links again in the log; the sweep deletes an erased
  record's files and leaves a kept one's.
- Measure what a deleted order, unit and customer from the seed take in `deletion_row`, and write it here.

### Task 2: the managers' page

`src/routes/(app)/settings/deleted/`, linked from the settings page, `forManagers`. A list with the
kit's server-side table (`docs/agents/lists.md`): kind, name, deleted by, deleted on, kept until, newest
first; search by name, filter by kind; Restore and Delete for good, for one and for many. Restore asks
nothing. The toast links to the record when one comes back. Delete for good takes only explicit
selections, asks for confirmation and says it's final and that files follow within two days.
The page gives the 30-day limit and follows the feed.

- e2e: restore an order and find it in the list; a refusal is shown; restore several, with one refused;
  erase one; a planner gets a 403; one page and one tampered form for South against North.

### Task 3: customer service's page

`src/routes/(ops)/ops/deleted/`, `forDevelopers`: choose an organization, the same list and actions, with
a required reason. The work runs in that tenant as the developer (their name in the log), with the reason
as the entry's note, starting with "Customer service:" in the tenant's log. Shares Task 2's server code
and components rather than repeating them.

- Tests: a non-developer gets a 404; without a reason it's refused; the log entry names the developer and
  the reason; the chosen organization's records only.

### Task 4: docs

The wiki's undo page and its Dutch twin get a section on "Recently deleted", and lose what's no longer
true (contract overlap, the ten minutes). The settings page's wiki too. `kit.md`: the new point, and that
`defineRemoval()` brings all this along. `database.md`: a migration that renames or drops a column, or
adds a required one, makes kept rows of that table impossible to restore unless it converts
`deletion_row` too.

## Order

Task 1 first. Then 2 and 3, 3 once 2's shared parts are there. Then 4.
