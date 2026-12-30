# Undo

A wish of 23 October 2026, after grilling (Q1–Q11 below). Built on the `undo` branch, 24 October
2026: see "As built" at the end.

## Problem

In the office app a change takes effect at once: a status changed in its cell, a unit or an order
deleted, a bulk action on 40 rows. The toast says it's done, but a slip can't be taken back. For a
delete, a confirmation dialog stands in for undo, and it slows down every delete made on purpose.

The wish: the change shows at once, as now, and its toast offers **Undo** for 30 seconds.

## Decisions (grilling)

| #   | Decision                                                                                                                                                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | **Only your own changes** can be undone. Undoing a colleague's change from the history is a different feature, for later.                                                                                                                     |
| Q2  | **30 seconds for everything**: the toast, the server's check (plus a few seconds of grace), the purge of hidden records, and the delay of effects outside the app. One constant.                                                              |
| Q3  | **A single delete of a type with undo has no confirmation dialog**: the toast's Undo replaces it. Bulk deletes keep their dialog, and so do the deletes of types without undo.                                                                |
| Q4  | **Orders and units** get the hidden-then-purged delete in the first version. Every other type keeps its hard delete, without Undo and with its dialog.                                                                                        |
| Q5  | A hidden unit's **serial number stays taken** until the purge. Creating one with it within those seconds gets the existing "serial taken" refusal. Nothing to build.                                                                          |
| Q6  | **No redo.** The undo's own toast just says "Undone".                                                                                                                                                                                         |
| Q7  | **The history keeps every entry**: the original, marked undone, then an `"undone"` entry with the fields put back. One new activity action.                                                                                                   |
| Q8  | **Undo is opt-in per mutation**: a command returns an undo token only when its code says how it's undone. The first version opts in the orders' and units' edits, inline cells, status, assigning and deletes. Modules follow when they want. |
| Q9  | **The token lives in the toast only.** A reload or a closed tab ends it; client-side navigation keeps it.                                                                                                                                     |
| Q10 | **Ctrl/Cmd+Z** undoes the newest open toast's change, unless focus is in a text field.                                                                                                                                                        |
| Q11 | **Undo never navigates.** Undoing a delete made on a detail page leaves you on the list, where the record reappears.                                                                                                                          |

## Two ways considered

1. **Hold the request in the client** for 30 seconds and only send it when nobody pressed Undo.
   Rejected:
   - The tab has to stay open, or the page blocks closing it.
   - The toast says "deleted" before the server has checked anything. A refusal ("ORD-12 is
     invoiced") arrives 30 seconds later, when the user is elsewhere.
   - Colleagues, the live feeds and the bell see the old state for 30 seconds.
2. **Send it at once, and keep a reverse action.** Chosen, but the reverse is worked out **on the
   server, from the activity log**, not sent as a compensating command by the client. The client
   only holds a token.

## Design

### The log is the undo record

Every mutation already calls `recordActivity(tx, { action, subject, before, after })` in its
transaction (`src/lib/server/activity/log.ts`), and the entry stores each changed field's old and
new values (`ActivityChanges`). That's what an undo needs for an update.

- `recordActivity` returns the new entry's id. A command that wants undo returns an **undo token**:
  the entry's id, or for a bulk action (`bulkChange()`) a group id that its entries share (a new
  `activity.groupId` column).
- One server command, `undo({ token })`, gated `forMembers`. It checks:
  - the entries are this tenant's and this user's (Q1);
  - they're younger than the window (30 s, plus a few seconds for latency, checked on the server);
  - they weren't undone yet.

  Then it reverses them newest first, each in a transaction of its own (as `bulkChange()` does), so
  a record that's refused halfway (its status back, then a module refusing its stock) keeps nothing
  of it. It marks each original entry undone (a new `activity.undoneAt` column) and logs the undo
  itself as an entry with the new action `"undone"`, which lists the fields put back and points at
  the original (Q7). The live feeds and the record's history update as for any change.

- **Nothing is overwritten silently.** A field is only put back if it still has the value the entry
  set. If someone changed it since, the undo is refused for that record: "Changed by Anna since". In
  a bulk undo, that record is skipped with its reason (`BulkResult.skipped`), like a bulk action's
  skips.

### How each kind of change is undone

Undo is **opt-in** (Q8). A mutation offers it only when it says how it's undone, on the server, next
to the code that makes the change; only then does its command return an undo token. That way no
toast offers an undo that would be wrong: undoing only the logged fields of an order line whose
quantity moved stock would leave the stock wrong. The ways:

- **Field changes** (edits, inline cells, assigning an engineer): undone from the entry's changes.
  No code per mutation besides opting in.
- **Status changes of an order:** back through `transitionOrder()` with the status it had, so stock
  moves, completion dates and module hooks (`saveOrderParts`) reverse the normal way. If the
  lifecycle table (`#lib/orders/lifecycle.ts`) doesn't allow the move back, there's no undo. That
  covers completion with signatures and invoicing.
- **Creates:** undone as a delete, with the same checks as a delete by hand (`defineRemoval`'s
  blockers). Not in the first version: a create's form redirects to the new record's page.
- **Deletes:** see below.
- **Everything else** (sending something, invoicing, sign-off, and every mutation that hasn't opted
  in): no Undo button, and its confirmation dialog stays.

The first version opts in, for orders and units: their edit forms, their inline cells, an order's
status, assigning an engineer, the bulk actions on those fields, and their deletes. Modules opt in
their own mutations when they want.

### Deletes: hidden first, removed later

Deletes are hard today (`deleteAndLog()` in `src/lib/server/records.ts`). Rebuilding an order from
a snapshot, with its lines, notes, units, stock moves and module records, is the fragile part, so we
don't:

- A delete of a record type that offers undo sets `deletedAt` on its row, and only on that row. Its
  children stay as they are. In the first version: orders and units (Q4).
- A **single** delete of such a type has no confirmation dialog any more; the toast's Undo replaces
  it. Bulk deletes keep theirs, since they say how many records and which are skipped (Q3).
- A **purge** removes the rows for real once the window has passed. It runs as a Durable Object
  alarm on Cloudflare and a timer on Node, and also catches up on start for any it missed. It runs
  `defineRemoval`'s delete path, so cascades and module cleanup run as they do today, only later.
- Undo clears `deletedAt`.
- **Hiding:** for the tables that have `deletedAt`, `inTenant()`, `idInTenant()`, `idsInTenant()`
  and `tenantJoin()` add `deletedAt IS NULL`. Almost every query goes through them, so this is one
  change. A guard spec checks that each table with the column is read only through them.
- Refusals stay as they are: `blockers` are checked when the user deletes, not when the purge runs.
  If the purge is refused anyway (a reference made in the meantime), the row stays deleted-hidden.
  The error log says so; that should never happen.
- **Unique keys:** a hidden unit's serial number stays taken until the purge, about 30 seconds.
  Creating a unit with it meanwhile gets the existing "serial taken" refusal (Q5). Order numbers are
  never reused, so they don't clash.

### Effects outside the app wait out the window

Whatever a change sends out of the app (mail, webhooks, later the PDF report from
[service-report-pdf.md](service-report-pdf.md)) is queued with a delay of the window. It's skipped
if its entry was undone by then. On Cloudflare that's a Queue message with `delaySeconds`, or the
same alarm as the purge.

The bell's notifications are picked from log entries, so a rule skips entries that were undone, and
the tray drops them. Live feeds need nothing: the undo is a change like any other.

### The client

- The command helpers that toast (`submitted()` in `#lib/components/form/submitted.ts`, the bulk
  actions' run) read the undo token from the result. If there is one, the success toast gets an
  **Undo** action and lasts 30 seconds. `svelte-sonner` supports both.
- Undo calls `undo({ token })` and refreshes what the original command refreshed (`.updates(...)`).
  The optimistic update reverses at once, and the server's answer settles it. The undo's own toast
  says "Undone", without a Redo (Q6).
- **Undo never navigates** (Q11). A delete on a detail page goes to the list, as now. Undo there
  makes the record reappear in the list, and you stay on it.
- One toast per change. A second change doesn't cancel the first one's Undo.
- **Ctrl/Cmd+Z** undoes the newest open toast's change, unless focus is in a text field (an input,
  a textarea, a contenteditable) (Q10).
- **The token lives in the toast only** (Q9): client-side navigation keeps the toast, a reload or a
  closed tab ends it. The change then simply stays.
- No undo in the engineer and customer portals for now.

## Out of scope

- Undoing other people's changes, or reverting from the history (Q1).
- Redo (Q6).
- Undo after a reload, in another tab, or from a list of recent changes (Q9).
- Undo in the engineer and customer portals.
- Hidden-then-purged deletes for customers, engineers and the other types (Q4); each is a column, a
  migration and opting in, later.
- Undo of creates.

## Steps

1. The opt-in, the token and the `undo` command, for field changes of orders and units:
   `recordActivity` returns the entry id; `activity.undoneAt`; the `"undone"` action with its labels
   (en and nl); the "changed since" check. The Undo action in `submitted()`'s toast, for the edit
   forms and inline cells. Ctrl/Cmd+Z.
2. Order status: undo through `transitionOrder()`, only where the lifecycle allows the move back.
   Assigning an engineer.
3. Bulk actions: `activity.groupId`, one token per action, skips in the undo's result.
4. Hidden-then-purged deletes for orders and units: `deletedAt`, the scoping helpers, the purge, the
   guard spec, undo for their deletes, and their single deletes without a dialog.
5. Delayed outside effects, and the bell skipping undone entries.

## Tests

- Server specs of `undo`:
  - an update is reversed;
  - a field changed since is refused;
  - a token older than the window is refused;
  - another user's token is refused;
  - South's token is refused for a North user, also when tampered with;
  - a bulk undo skips with reasons;
  - a status undo goes through the lifecycle;
  - a mutation that hasn't opted in returns no token;
  - the original entry is marked undone and an `"undone"` entry follows it;
  - a hidden record can't be read through any scoping helper;
  - the purge removes it with its children.
- E2e, per section that offers it:
  - change a status inline, press Undo and see it back;
  - delete a unit from its page (no dialog), press Undo on the list and find it there;
  - Ctrl/Cmd+Z undoes, but not while typing in a field;
  - one tampered `undo` call with a foreign token.

## As built

All five steps, one commit each. Where it differs from the design above:

- **The token is always a group id.** Every entry a mutation that offers undo logs gets the same
  random id (`activity.groupId`, from step 1 on), a single change's too; `undo({ token })` puts
  back all of them. The entry stores how it's undone (`activity.undoWay`, a name) and an `undone`
  entry points at the original (`activity.undoesId`).
- **The opt-in** is `undoable(work)` around the mutation (`#lib/server/activity/offer.ts`) plus an
  `undoWay` on each entry it logs (`recordActivity(tx, { …, undoWay })`): `undoFields()` for a
  record's own columns, `orderStatusUndo` (back through `transitionOrder()`'s `set`), and each
  `defineHiding()`'s undo of a delete. A token is answered only when every entry the mutation
  committed has a way, so an order edit in which a module logged its part offers none. The ways
  and the deletions that can be undone are listed per record type in
  `#lib/server/activity/core-undo.ts`, which the undo and the purge read (specs check it's
  complete, and that the Durable Object's start-up query names each hiding table); a module would
  add its own through an extension point, not built yet. The `undo` command is the office shell's
  (`src/routes/office/undo.remote.ts`, which refreshes the records it put back), handed to the
  toasts by its layout (`provideUndo()`), so `#lib/components/undo/` names no domain.
- **Forms that redirect** can't carry a token, so the undoable ones answer `{ location, undo }`
  (`doneAt()`, `#lib/server/forms.ts`, which still redirects when there's no token) and
  `RecordForm`/`DeleteDialog` go there themselves. The toast is `toastChange()`/`undoOptions()`
  (`#lib/components/undo/undo-toast.ts`), called by `RecordForm`, the status cell, the bulk
  action bar and `DeleteDialog`, not inside `submitted()`, which toasts only failures.
- **An order's edit form** offers undo only when its status and units stay: a status changed
  there, or its units, aren't undone (the modules' parts follow those). The way decides
  (`UndoWay.offers()`, asked as the change is logged): `orderFieldsUndo` puts back the order's
  columns but its status, and the units are none of them. The list's status cell
  and the bulk status do offer it. Assigning an engineer exists only as the bulk action (the
  schedule module's planning didn't opt in).
- **Undoing a status move** goes through `set`, whose completion date follows the status: a move
  away from completed, undone, gets the moment of the undo as its completion date, not the old one.
- **Deletes** check their refusals by making the deletion in a transaction they roll back, then
  hide the row (`defineHiding()`, `#lib/server/records.ts`). `sameTenant()` leaves hidden rows out
  too, `notHidden()` covers the engineer scope's literal-tenant SQL and a customer's units
  (relational load), and order numbers and serial numbers are checked `withHidden()`, so a hidden
  record keeps them. The guard spec is `src/tests/unit/lib/server/auth/hidden.spec.ts`. A hidden
  row still holds its parents (the database's keys see it): deleting a customer, site, location,
  category or engineer whose last unit or order was just deleted is refused until the purge
  (`heldByHidden()`). A deletion that can be undone refuses to run inside another transaction: its
  rolled-back check would stay in the Durable Object, which has no savepoints.
- **The purge** (`runLater()`, `#lib/server/jobs/later-run.ts`, `POST /_ops/later`) runs as the
  system, through the old deletion path without logging again. On Node it's a timer set in the
  deleting request's context, plus one after a process's first request; on Cloudflare the Durable
  Object's alarm, also set when the object starts and finds hidden rows. As the system, what it
  writes is in the fallback language (a returned stock movement's note), and the materials module
  now stores no user for the system's stock movements (they failed the user key before).
- **Delayed outside effects were not built**: none of the mutations that offer undo sends
  anything out of the app (mail goes only from the daily jobs and invitations). `runLater()` is
  where such an effect would wait, e.g. the service report PDF.
- **The history** marks an undone change with an "Undone" badge, and the undo refreshes the
  record's history card.
- **The toast's Undo button** has a ring that runs down the window (`UndoRing`), and the toast
  goes by the clock when the window ends, not by svelte-sonner's timer, which pauses under the
  pointer. The Cloudflare alarm and its start-up catch-up were run in workerd
  (`pnpm dev:cloudflare`) on 24 October 2026: both purged as they should.
- **The wiki** explains it at `/wiki/across/undo` (`src/wiki/pages/across/undo.md` and its Dutch
  twin), with a playground and a timeline (`src/wiki/widgets/undo/`).

Open:

- Undoing a unit's edit that changed its serial number, made on its page, leaves the page on the
  serial number that's gone (Q11: undo never navigates): it shows the 404.
- The modules' undo ways (an extension point) and their mutations.
- `orders.live.test.ts`'s "opens no live query's stream…" failed once (a catch-up of one record)
  and passed on the two runs after; worth a look if it recurs.
