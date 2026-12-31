# Undo and Recently deleted

What's built, why it's built that way, and what is still wished for. How to add Undo to a change is in
[the kit](../agents/kit.md#undo); how it works for a user is in the wiki (`/wiki/across/undo`).

This file replaces five: the first design (hidden rows, an undo worked out from the log), the groundwork
that was built instead, "Recently deleted", and the two reversibility plans.

## Built

| Part             | What a user gets                                                                                                                         |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Undo             | 30 seconds on an order's status, engineer and appointment, a unit's status, and deleting orders, units, customers and other main records |
| Check on save    | An edit form can't overwrite someone else's change, and says which fields they changed                                                   |
| Recently deleted | Managers can put a deleted record back for 30 days, or delete it for good. Customer service can too, in any organization, with a reason  |

The code is in `src/lib/server/undo/`, `src/lib/undo/`, `src/lib/components/undo/` and
`src/lib/server/activity/version.ts`. The pages are `src/routes/(app)/settings/deleted/` and
`src/routes/(ops)/ops/deleted/`.

## Decided

- **Only your own changes**, for 30 seconds. The server accepts an undo until 35 seconds after the command
  finished. A step is deleted a minute after that, and one that never got an expiry after ten minutes.
- **No redo**, and **undo never navigates**.
- **The history keeps every entry**: the original, marked undone, and the undo itself.
- **Undo is opt-in for each change.** What can't be undone says so and why.
- **A single delete of an order or a unit has no confirmation dialog**: its Undo replaces it. Other deletes
  keep theirs.
- **Ctrl/Cmd+Z** undoes the newest open offer, but not while typing in a field.
- An offer survives a reload. The first design ended it there.
- **No undo in the engineer and customer portals.**

### Deletes are real, and the rows are kept aside

The `undo` branch hid a deleted row behind `deletedAt`. The tenancy helpers left it out, but 13
queries needed it by hand, with a guard spec, and child tables still leaked (materials counted a
hidden order's lines). The purge that followed could remove a record someone had just restored.

Here the delete happens at once. In the same transaction, `captureRows()` first follows the foreign
keys in the drizzle schema and copies what is about to go: the row, everything that cascades from
it (modules' tables too, whether or not the module is on), and the references that `set null` would
clear. Undo inserts them with the same ids, which `AUTOINCREMENT` never gives out again.

|                       | Hidden with `deletedAt`                | Kept aside in `deletion_row`                            |
| --------------------- | -------------------------------------- | ------------------------------------------------------- |
| Reads                 | Every query must filter                | Nothing changes                                         |
| A new module's table  | Must be checked for leaks              | Followed through its foreign key                        |
| After the window      | A purge that must succeed, on an alarm | Old copies are deleted whenever it suits                |
| Another type, later   | `deletedAt`, a migration, its reads    | One operation                                           |
| Undo can fail because | The record changed                     | Its customer went, its stock or serial number was taken |

A kept record is a `deletion` of the tenant, which the user's undo step refers to. It doesn't belong to
the step: that goes with the user's account and after a minute, while a deletion can be kept for a
month and restored by someone else. Whoever restores it first uses it up.

Costs, accepted:

- The materials hook returns an order's stock and unlinks its stock movements from it. After an undo
  the order takes its stock again; the sums are right, but its earlier movements stay unlinked. If materials were switched off
  and on while it was planned, so that it held no stock, the undo takes it for the first time, as any
  status change would.
- A deleted record's photo and document files stay as long as its rows are kept, and then until a daily
  sweep that finds them older than a day: usually the next one, for a fresh upload the one after. Today they go at once. In return the
  module extension point `equipment.removing` goes away.
- What points at a record without a foreign key (the log, a draft defect's checklist) is left alone,
  as a delete leaves it today, and is right again after an undo because the ids are the same.

### Status, engineer and appointment are one decision

`orders.status`, `orders.assign` and `orders.plan` share one state and one way back:

```ts
type OrderDecision = {
	status: ManualOrderStatus;
	completedAt: string | null; // ISO
	engineerId: number | null;
	scheduledFor: string | null; // ISO
};
```

So an undo restores the completion date exactly, and the board's undo can restore "no date" and
"quote", which `plan` can't.

### One rule for "changed since"

A form and an undo ask the same question of the log, with one difference:

|                | A form's save                       | An undo                                                   |
| -------------- | ----------------------------------- | --------------------------------------------------------- |
| Compares       | The newest entry when it was loaded | The entry the change made                                 |
| Undone changes | Count, with the undo itself         | Don't: if B's change on top of A's was undone, A may undo |
| Must be        | Equal, so an invented id fails      | Equal                                                     |

- **For an order**, entries about it or a part of it (a line, a checklist, its classification) count.
  Only the order's form saves modules' parts, and only its hooks read them. Notes (`note_added`) and
  photos don't count.
- **For a customer, an engineer or a unit**, only entries about the record itself count. A scored
  component or a new site doesn't stop anyone, and no module has to say so.

A new kind of part of an order blocks until core exempts it: a refusal too many, never a silent
overwrite.

### What isn't offered

- A manual status change or a new appointment on an order reported in the customer portal
  mails the reporter at once. Changing only its engineer can be undone.
- A change that logged anything besides its own entry. That catches a hook that does more than
  expected, not a write nobody logs; the round-trip specs are for those.
- The edit forms, creating, invoicing, modules' own commands, both portals.

A bulk action still offers Undo for the rows that can, and names the others: "Undo covers 39 of 40.
ORD-12 can't be undone: the customer reported it and is told of changes."

An undo is also refused when a module was switched on or off in between, because a restored order would
otherwise hold the wrong stock.

## Recently deleted

### What was decided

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

### What a restore does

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

### Measurements and decisions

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

## Still wished for

None of this is built.

- Redo.
- Undoing a colleague's change, or going back to an earlier state from the history.
- A window longer than 30 seconds.
- Undo on the edit forms, on creating a record, and on an order's lines. The log doesn't keep the price a
  line was quoted at, so an operation has to store it.
- Undo on one row of a bulk action, on an engineer's availability, on the engineer's **Start**, and on
  removing a unit's document.
- Undo on the modules' own commands. Only core can register operations today. A record's entries, its own and
  the modules', then have to go back together.
- Restoring parts that were deleted on their own: a site, a document, a photo, a component.
- Undo on a change the customer was told about, which needs the outbox below.
- Counting how often Undo is used, and how often it's refused.
- A catalogue that says for each change how far it can be taken back, so that Undo or a dialog is declared
  in one place, and the wiki's table can be read from it.

## Escrow, edit locks and the outbox

A design of November 2026, from an idea of Evert's. It isn't built and hasn't been discussed in detail. The
idea: a change made inline waits 30 seconds before anyone else sees it, a planner who edits a record holds it,
and mail waits until Undo is no longer possible.

The text below was written for the first undo. It names `undoable()`, `undoWay`, `transitionOrder()` as a way
back, `runLater()` and the purge, which the groundwork replaced or never took over. This table says what each
part would use now.

| Later                               | Uses from this plan                                                                            | Still to build                                                                                                                                                                |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A change that waits 30 seconds      | The operation: its name, its JSON input, `apply(tx, input)`                                    | An `escrow` table and `putInEscrow()`, which tries every waiting change and then this one, in a transaction it rolls back; the click's moment as an extra argument of `apply` |
| Making it real, as its author       | `runIn(tx, …)`, so applying, storing the step and deleting the waiting row are one transaction | `asMember()` beside `asSystem()`, which checks they may still; the timer and alarm, to copy from `undo-prototype`; an origin for `tellReporter()`, which reads the request    |
| One Undo button in two tiers        | `undoToken(token)`, the only entrance                                                          | Look in `escrow` first; if the row was just committed, go on to the steps                                                                                                     |
| Commit now                          | `UndoOffer`, which the toast reads                                                             | `waiting: true` on it, a button, a command that does what the timer does                                                                                                      |
| The door for a record that waits    | `type` and `input.id`: which record an operation is about, known before it runs                | The check, in `runIn()`, `beginOrderChange()`, the portals and jobs, with `recordActivity()` as backstop                                                                      |
| The author sees the waiting value   | Nothing                                                                                        | One expression per field, for the filter, sort, facets, page and buttons                                                                                                      |
| Edit locks                          | The pinned version and its check in the save's transaction, which a lock can't replace         | The lease table, renewing, taking over, the Edit button                                                                                                                       |
| The outbox                          | `undoable: "customer_told"`, and `tellReporter()` as the one place that mails                  | `hold()` with the rendered mail, cancelled per undone entry; then drop the exception for reported orders                                                                      |
| Modules' own undo                   | `operations()`, the one list; their deletes have it already                                    | A collector for their other operations, that also finds a switched-off module's; what to refresh per type                                                                     |
| A record's entries go back together | One step and one transaction per change                                                        | Several entries on a step, and marking them all                                                                                                                               |
| Undo on an order's lines            | `state`, which can hold the quoted prices the log lacks                                        | An operation for the lines or the form                                                                                                                                        |
| The catalogue                       | `operations()`, and `UndoableDeletion` for the dialogs                                         | A browser-safe list of what each action does to undo, per surface, checked against the handlers                                                                               |

Two parts stay hard and no groundwork changes that: the author's view, and waiting changes that
depend on each other. The reviews found two traps to settle in that plan: two tries can both pass
before either is stored, and "commit the waiting change first" inside a transaction that is then
refused takes the waiting change with it.

### Edit locks

A planner who opens a record's edit page holds it. Another planner's Edit button is off, and says
who has it.

**The lease.** A tenant table `edit_lease` (subject type and id, user, name, expires at), unique per
record. It's no change to the record, so it isn't logged.

- **Taken** when the edit page opens, on the four pages that show `ChangedElsewhere` (customers,
  engineers, orders, equipment). Modules' edit pages can follow.
- **Kept** by a renewal every 20 seconds while the tab is visible and was used in the last few
  minutes. A lease lasts a minute, so a closed laptop or a forgotten tab frees the record by itself.
- **Released** on save and when the page is left.
- **Taken over:** the other planner can press Take over, after a warning. The first planner's form
  says so, and its save is refused until they take it back. Leases sometimes outlive their holder.
- **Coming back:** a form whose lease ran out takes it again if it's free, and otherwise shows who
  has it.
- **Told live:** taking and releasing announce on the shell's feed (`announceChange()`, with no log
  entry), so the record's page updates its button. The bell reads the log, so it hears nothing.

**A status cell or bulk action on a leased record** is refused for other office users by the door
below, as for a record in escrow: a bulk action skips that row with the reason.

**A check on save** is built (`src/lib/server/activity/version.ts`), and a lock can't replace it: an engineer
can complete the order while a planner has its form open.

### Escrow

A change made inline in a list isn't made yet. It waits in a table, and is made for real after 30
seconds or when its author presses Commit now.

**Which changes:** those that are easy to make by accident, on one row.

| Change                                      | How                     | Why                                                               |
| ------------------------------------------- | ----------------------- | ----------------------------------------------------------------- |
| An order's status in the list's cell        | Escrow                  | A slip of the mouse, one field                                    |
| A delete                                    | At once, hidden, as now | Already out of sight for everyone until the purge; see question 6 |
| The edit form                               | At once, logged undo    | Deliberate, and guarded by the lease                              |
| Bulk actions                                | At once, logged undo    | They would hold many records at once                              |
| Assigning an engineer                       | At once, logged undo    | The engineer must see it now                                      |
| Creating a record                           | At once                 | Can't wait here (see "What escrow can't do")                      |
| Invoicing, sending                          | At once, with a dialog  | Numbers without gaps; outside effects                             |
| The engineer and customer portals, the jobs | At once                 | They can't wait, and can't be refused because of a planner        |

**The table** `escrow`: the token, the kind's name, the record (type, id, label), the input as JSON,
the author, when it was made and when it commits. A row is deleted when it's undone or committed, so
nothing of an undone change remains.

**A kind** says how its change is made, next to the code that makes it. Its name is stored, so it
never changes, as with a way:

```ts
export const orderStatusEscrow = defineEscrow(orderChanges.statusInList, {
	apply: (tx, { id, to, at }) => transitionOrder(tx, { verb: "set", id, to, at }),
	undoWay: orderStatusUndo,
});
```

`setOrderStatus` (`src/lib/orders/list/order-status.remote.ts:21`) then calls
`putInEscrow(orderStatusEscrow, { id, to: status })` where it now calls `undoable()`, and answers the same
`{ undo }` plus `escrow: true`, for the toast.

**Making a change wait:**

1. **It's tried at once.** In a transaction it rolls back, `putInEscrow()` applies every row in the tenant's
   escrow, oldest first, and then this one. So a refusal comes now, not 30 seconds later: not
   invoiced, a shortage of stock, a module's refusal. It runs in a transaction of its own, since the
   Durable Object has no savepoints (`records.ts:323`). This counts other planners' waiting takes of
   stock, and their returns too (see "What escrow can't do").
2. **The row goes in,** and `afterCommit` asks for a run at `commit at` (`purgeLater()`).
3. **The author's list refreshes,** as it does now.

**Committing:**

- `runLater()` commits the rows that are due before it purges, oldest first, each in a transaction
  of its own and as its author: a sibling of `asSystem()` (`src/lib/server/auth/system.ts:36`), which
  also finds out if they've left the tenant. `apply` runs the real change with the moment of the
  click (`set` gets an optional `at`), so a completion date isn't 30 seconds late. The change logs under the row's token with its
  way, and the row is deleted. From here on it's an ordinary change: feeds, the bell, stock, modules.
- **Commit now** on the toast does the same for that token, for the planner on the phone with an
  engineer.
- **A refusal at this point** deletes the row and logs one entry for its author, which a bell rule
  picks: "ORD-12 stayed Quote: not enough stock". That needs a new action
  ([database.md](../agents/database.md)).
- After a restart, the Durable Object's start-up query (`cloudflare/entry.ts:71`) and the Node
  process's catch-up also look for rows in escrow.

**Undo in two tiers,** with one button and one token. `undoChange()` looks in escrow first:

|                | In escrow                                         | Committed                                        |
| -------------- | ------------------------------------------------- | ------------------------------------------------ |
| How            | Deletes the row                                   | The change's way, as now                         |
| What remains   | Nothing: no entry, no feed, no bell               | Both in the history, the first marked "Undone"   |
| Who saw it     | Only the author                                   | Anyone, which is why the record has to stay      |
| Can be refused | Only if the author changed it again since, as now | Changed since, gone, or the lifecycle forbids it |

A click that arrives just after the commit finds the entry instead, so it's never lost. The toast's
ring and timer stay as they are, and Commit now leaves the Undo for the rest of the window, then
logged.

**Several changes by the author** to one order stack up as rows, and commit in order. Each has its
toast. Undoing an older one while a newer waits is refused with "You changed it since", as now.

**Who sees what while it waits:**

- **The author:** on the orders list and the order's page, the waiting status. A subquery on the
  author's newest row takes the place of `order.status` in `ordersSql()`'s filter, sort and facets
  and in the page's query, so the order also leaves their "Open" filter. The status cell's override
  covers the moment until the server answers. Their record page's buttons follow it, and using one
  commits the waiting change first (below).
- **Everyone else:** the record as it is, with no sign of it.
- **The author, everywhere else:** also the record as it is, until it commits. That's the dashboard,
  the schedule, stock, the completion date and what modules show. See "What escrow can't do".

Running the real change for each read and rolling it back would show everything, but the queries
read through `db`, which on libsql is another connection than a transaction's
(`src/lib/server/db/serialize.ts:11`), so they would not see it. Every query would have to take a
`tx`, and on the Durable Object each read would hold up every other request.

**The door.** A record in escrow belongs to its author until it commits. `transitionOrder()`,
`beginOrderChange()` and the order's removal ask first, and `recordActivity()`, which every mutation
passes with its subject and parent, is the backstop that rolls back whatever else a planner tries.

| Who changes the record              | What happens                                                                              |
| ----------------------------------- | ----------------------------------------------------------------------------------------- |
| Its author                          | The waiting change commits first, then this one runs                                      |
| Another office user                 | Refused: "Being changed by Anouk de Vries, free in 24 s"; a bulk action skips the row     |
| An engineer, a customer, the jobs   | The waiting change commits first, then theirs runs against it. The author's toast says so |
| An engineer's note, or another part | Goes ahead: it doesn't touch the status, so it passes `recordActivity()`                  |

Committing first keeps the order things happened in. If a planner cancels an order and the engineer
then presses Start, the engineer hears it's cancelled.

The try in `putInEscrow()` and the commits skip the door: they're the escrow's own work.

**With the outbox.** A change in escrow has done nothing yet, so its effects start at the commit,
and an undo has nothing to cancel. This also gives a change with an `atOnce` effect an Undo: while
it waits, its mail hasn't gone.

### The outbox

```ts
await hold(tx, entryId, { kind: "mail", to, subject, text });
```

- **In the transaction.** `hold()` writes a row of a tenant table `outbox` (the kind, its payload,
  the log entry it belongs to, not before, sent at, tries), so a rolled-back change sends nothing.
  This fits the rule to keep outside I/O out of transactions: the row is in, the sending isn't.
- **Waits out the window.** Inside `undoable()`, not before = now + `UNDO_KEPT_SECONDS`; outside it,
  now. `afterCommit(purgeLater)` asks for the run, as a delete does.
- **`runLater()` sends what's due**, as the system and outside any transaction, through a handler per
  kind. A kind that isn't due yet keeps the run waiting, as a hidden record does. On start-up, the
  Durable Object's query and the Node process's catch-up also look for unsent rows.
- **Undo cancels by entry, not by token.** `undoEntry()`'s transaction deletes the unsent rows of the
  entries it puts back, so a bulk undo that skips a record still sends that record's mail.
- **A kind that can't wait** says so (`atOnce`), and then counts as an entry with no way back: the
  change offers no logged Undo. This is where the registry's "internal or external" shows.
- **Language is fixed when it's held.** The run is the system's, in the fallback language (see
  above), so a payload holds its rendered text, or the locale for a handler that renders later.
- **Delivery is at least once.** A crash between sending and marking it sent can send twice. Failures
  retry a few times with a growing delay, then go to the error log.

The three `sendMail()` callers stay as they are: invitations come from better-auth's callback,
reminders from the daily job, bug reports from an upload. None can be undone, so moving them buys
only retries.

### What escrow can't do

It handles a change that meets four conditions: it changes one record that exists, it needs nothing
another waiting change produces, all its inputs fit in the row, and its author can be shown the
result without running it.

**Inherently out of reach.** These would turn the table into event sourcing:

- **Creating a record.** It has no id yet, and an author expects to open it and add lines to it.
  Everything built on it would need a pretend id and replaying later.
- **Chains across records.** Quote → Scheduled → Completed on one order stacks fine. As soon as a
  change needs what another produces (a new id, a number, a moved unit), the row can't say so.
- **Showing consequences early.** The author sees "Completed" at once, but the stock, the completion
  date and what modules do only at the commit. Showing them earlier means writing each twice.

**Possible, with a rule:**

- **A commit can fail after "saved".** Most is caught by the try, but in those 30 seconds the
  engineer can be deactivated, a module switched off, or the author's role taken away. It tells the
  author through the bell. Only locking everything a change reads would prevent it.
- **A waiting return counts as stock.** If Anna's waiting status gives stock back, Evert's take may
  rely on it, and if Anna undoes it, Evert's commit is refused. Rare, and the bell says so. Counting
  only takes would need the try to know what a module's stock does.
- **Colleagues lag.** A status from the list reaches them up to 30 seconds late. Commit now helps
  whoever knows it matters; the engineer's portal gets it at the commit.
- **Two paths to one change.** A status in the list waits and one from the form doesn't, so both
  stay tested. `apply` is the same `transitionOrder()`, which keeps that small.
- **More fields cost more.** Each field in escrow needs its subquery in the lists and pages that
  show it. Status and one or two more are fine; a general overlay isn't.
- **A deploy in the window.** A row's kind name and input outlive the code for up to 30 seconds, so
  a kind's input only changes compatibly, as with a way's name.

**The honest size.** Everything in this section is the price of one change's Undo leaving no trace
and of colleagues not seeing a slip. Edit locks don't carry any of it, which is why they come first.

### Not this

- **A second database, or a branch of it.** Undoing one change among others' would mean rebuilding
  the branch by replaying them, so it comes down to event sourcing.
- **Event sourcing.** It lifts the limits above, at the price of rewriting how every change is
  written. That's [the other plan](https://claude.ai/artifact/Wp9JQJm6eS7v94Ks6HFWBL).
- **Escrow for ten seconds under an Undo of thirty.** Less lag, but one button would do two things
  depending on when it's pressed. Assigning an engineer skips escrow instead, and Commit now covers
  the rest.
- **Leaving undone changes out of the history without escrow.** "It never happened" only holds if
  nobody saw it. A logged change was seen, so its undo stays marked.
- **A notice instead of a lock.** `ChangedElsewhere` stays, but it prevents nothing by itself.
- **Every mutation registered up front.** Saved views and settings gain nothing from it, and a list
  of 160 declarations drifts. If the map should become complete later, a guard spec can require an
  entry per subject type and action, as access rules have one per type.
- **Declarations in place of the run-time check.** What the change really logged stays the truth; a
  declaration only tells the interface what to expect.
- **Redo, undoing a colleague's change, or a longer window.** These are product decisions
  (see "Decided") that this plan neither needs nor makes easier by itself.

### Open questions

1. **Is opt-in enough?** The idea was that everything registers. Recommended: opt-in now, with the
   guard spec above as a later step if the complete map proves useful.
2. **When does the outbox come?** Recommended: with the first mail or webhook that has to wait.
3. **Is a change with an `atOnce` effect really without a logged Undo?** Recommended: yes. The
   alternative is undoing what can be undone and saying what was already sent, which is harder to
   explain in a toast.
4. **Do compensating steps get a place in the interface?** For example, a refused undo on an invoiced
   order that links to its credit note. Recommended: not in this plan.
5. **How soon does an idle edit lock let go?** Evert's first thought was 30 seconds of no activity.
   That frees a form while a planner reads it on the phone. Recommended: at once when the tab is
   hidden or closed (within a minute), and after a few minutes when it's visible but unused.
6. **Do deletes go through escrow too?** A row's delete from a list is the other inline action. It's
   already hidden and can be undone, but everyone sees it go and it's logged. Waiting would mean
   colleagues see it until the commit, and the author's view needs `inTenant()` to leave it out for
   them. Recommended: not at first, as a delete already asks for confirmation in a list.
7. **Does a change's Undo last past its commit?** Today's window is 30 seconds, all in escrow. A
   second window would mean a toast of a minute, or Undo on the history. Recommended: no.
8. **Is a record under a lease closed to others' inline changes too?** Recommended: yes for office
   users, since their change would meet the form's save anyway.
9. **What is the button called?** "Commit" is a developer's word. Perhaps "Save now" and in Dutch
   "Nu opslaan".
