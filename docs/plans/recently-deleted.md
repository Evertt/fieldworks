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
  along with their record come back with it.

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

So two records restored separately end the same in either order. This lives in `restoreRows()`, from the
schema. No module does anything for it.

**Delete for good** deletes the `deletion` with its rows at once. Its files go with the daily sweep, as
for any deleted record: within two days, which the dialog says.

**The log.** Two new actions: `restored` and `erased`. A restore marks the deletion's entry with
`undoneAt`, as Undo does, so the record counts as there again. Both can carry a note: customer
service's reason.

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
- `restoreDeletion(id, { note }?): Promise<Subject>` and `eraseDeletion(id, { note }?): Promise<Subject>`,
  each in one transaction. A 404 for another tenant's, an expired or a used one, and for a type the
  viewer may not change or whose module is off.
- `restoreRows()` handles optional links as above, and names the kept record to restore first. Look links
  up only when a foreign key refuses or a relink finds no live row, so the usual restore costs no more.
- An extension point, a vote asked after the rows are back in the same transaction, by Undo and restore
  alike: `{ tx, type, id }` answers a refusal or none. Contracts and materials answer it with the check
  their form uses. Use the extension system's own kind of point.
- A spec that every table with files is known: a schema column that holds a stored file's key is named
  `object_key`, or the spec fails.
- Tests: each refusal; each optional-link case in both orders; a restore after modules changed; the round
  trip for all seven kinds (`tenantDump()`) through `restoreDeletion()`; South can't restore or erase
  North's; an expired one is a 404; a restored record links again in the log; the sweep deletes an erased
  record's files and leaves a kept one's.
- Measure what a deleted order, unit and customer from the seed take in `deletion_row`, and write it here.
  Measured (the JSON in `values`, without the row's own columns): the median order takes 2 to 4 rows
  and 0.6 to 2.6 kB (the largest 183 rows, 37 kB: signatures), a unit 2 to 3 rows and 0.4 to 0.9 kB
  (27 rows, 6.5 kB), a customer 4 to 9 rows and 1 to 1.9 kB. A customer with energy meters is the
  exception: one of the seed's would take 27,725 rows and 2.6 MB, nearly all of it readings.

### Task 2: the managers' page

`src/routes/(app)/settings/deleted/`, linked from the settings page, `forManagers`. A list with the
kit's server-side table (`docs/agents/lists.md`): kind, name, deleted by, deleted on, kept until, newest
first; search by name, filter by kind; Restore and Delete for good, for one and for many. Restore asks
nothing, toasts with a link to the record. Delete for good asks, and says it's final and that files
follow within two days. Says that it keeps records for 30 days. Follows the feed.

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
