# Reversibility with escrow and edit locks

Plan of 4 November 2026: a second version of [reversibility.md](reversibility.md), with what Evert
and Claude worked out afterwards: changes that wait 30 seconds before anyone else sees them, and
edit locks. Design only, not grilled yet: nothing here is built. Line numbers are from the `undo`
branch at `7a5bbe61`, and it builds on [undo.md](undo.md).

## In short

Everything in [reversibility.md](reversibility.md), plus two additions:

1. **Modules register their ways back**, and a record's entries are undone together.
2. **A catalogue of changes** says how far each can be taken back.
3. **An outbox** holds outside effects until the window has passed, built when the first change
   needs it.
4. **Edit locks:** a planner on a record's edit page holds it, and a save checks that nothing changed
   underneath it. New, and worth having whatever else is chosen.
5. **Escrow:** a change made inline in a list waits 30 seconds in a small table. Until then only its
   author sees it, and Undo removes it without a trace. New, and it starts with one change: an order's
   status in the list's cell.

The three plans side by side:

|                                  | [reversibility.md](reversibility.md) | This plan                  | [Event sourcing](https://claude.ai/artifact/Wp9JQJm6eS7v94Ks6HFWBL) |
| -------------------------------- | ------------------------------------ | -------------------------- | ------------------------------------------------------------------- |
| Undo leaves no trace             | No                                   | For changes in escrow      | For changes in escrow                                               |
| Two planners on one edit form    | A notice                             | Refused by a lock          | Refused by a lock                                                   |
| Colleagues see a change          | At once                              | After 30 s, inline changes | After 30 s, for the commands chosen                                 |
| Which changes can wait in escrow | None                                 | One field, existing record | Any command, new records too                                        |
| How changes are written          | Unchanged                            | Unchanged, one new path    | All rewritten                                                       |

## What exists

| Part of the idea                 | What's there                                                                                                                                   |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| A record of what changed         | The activity log: every mutation logs its fields before and after (`recordActivity()`, `src/lib/server/activity/log.ts:129`)                   |
| A central list of ways back      | `coreUndoTypes` (`src/lib/server/activity/core-undo.ts:29`), with each way next to the change it undoes; core only                             |
| Knowing whether undo is possible | At run time: `undoable()` answers a token only if every committed entry has a way (`src/lib/server/activity/offer.ts:65`)                      |
| Effects that wait out the window | Deletes only: hidden, then purged by `runLater()` (`src/lib/server/jobs/later-run.ts:42`)                                                      |
| Undo or a confirmation dialog    | By hand per place: `DeleteDialog`'s `undoable` prop on two pages (`src/lib/components/form/delete-dialog.svelte`), the bulk actions' own lists |
| Trying a change without keeping  | A delete's check runs the deletion in a transaction it rolls back (`defineHiding()`, `src/lib/server/records.ts:290`)                          |
| A change shown before it's in    | The status cell's override, until the server answers (`showing()`, `src/lib/orders/list/status-cell.svelte:70`)                                |
| Someone else changed this record | A notice with a reload button (`src/lib/components/activity/changed-elsewhere.svelte`), on record pages and the four edit pages                |
| Doors every status change passes | `transitionOrder()` (`src/lib/orders/server/lifecycle.ts:87`) and `beginOrderChange()` (`lifecycle.ts:219`)                                    |

The run-time check stays. It looks at what was really logged, so it can't drift from the code the
way a declaration can.

## What's missing, found in the code

- **A module's part takes undo away from the whole save.** An order edit in which the partner
  programme logs a classification offers none (`src/lib/orders/order.remote.ts:247`). `core-undo.ts`
  already says modules would come through an extension point, later.
- **A record's entries aren't undone together.** `undoEntry()` gives each entry a transaction of its
  own (`src/lib/server/activity/undo.ts:80`). That's right between the records of a bulk action. But
  an order and its classification are one change: if modules had ways today, the order could go back
  and its classification be refused, which leaves half an undo.
- **The log isn't always enough for a way back.** An order line's entry stores its quantity by
  material (`src/modules/materials/server/lines.ts:111`), not the price it was quoted at, so a
  removed line can't be restored from it. Its subject id is the material's too, so `changedSince()`
  (`undo.ts:109`) would match the same material on other orders.
- **A dialog's absence rests on memory.** A page that passes `undoable` to a form that deletes for
  good would delete with no dialog and no Undo. The two pages that pass it are right, and e2e covers
  them, but nothing stops a third.
- **Nothing can make an outside effect wait.** Today no change that offers undo sends anything: mail
  goes from invitations, bug reports and the maintenance reminders, none of them undoable. That ends
  with the first change that does, such as [service-report-pdf.md](service-report-pdf.md)'s report on
  completion, since a completion by hand can be undone.
- **Two planners can overwrite each other.** `ChangedElsewhere` tells the second planner, but a save
  isn't checked: the form's values win, also over what it never showed. `order` has no `updatedAt`
  or version to compare.
- **A misclicked status reaches everyone.** Colleagues, the engineer's portal and the bell see it
  at once. Undo then leaves two entries in the history for what was a slip.

## Design

### How far a change can be taken back

| Kind         | Means                                                               | Example                                      | The user gets            |
| ------------ | ------------------------------------------------------------------- | -------------------------------------------- | ------------------------ |
| `escrow`     | Nobody else has seen it; it can vanish without a trace              | An order's status in the list's cell         | Undo, Commit now         |
| `put back`   | The old state is restored, or refused if it changed since           | A field, a status                            | Undo                     |
| `held`       | It takes effect for good only after the window; until then it's off | A delete; later, a mail in the outbox        | Undo                     |
| `compensate` | It stays, and a new step cancels its effect                         | An invoice and its credit note               | A dialog; the step later |
| `final`      | No way back                                                         | A call to an outside service that can't wait | A dialog                 |

A change made of several parts is as reversible as its least reversible part. The run-time check
already works that way.

### Modules register their ways

A collector, as for access rules (`src/lib/access/extensions.ts`):

```ts
contribute(undoWays, () => [classificationUndo]);
```

`undoWays()` asks the modules that are on, with the core's list. A module switched off within the
window has no way any more, so its undo is refused, which `undoEntry()` does already for an unknown
way.

Modules get **ways only, not hidings**. The purge reads `hidings()` across every tenant, whether or
not a module is on, and the Durable Object's start-up names the hiding tables in its own SQL
(`cloudflare/entry.ts:71`). A collector that asks the tenant's modules can't answer that, so a
module's hidden delete needs a generated list. It waits until a module wants one.

### A record's entries go back together

`undoChange()` groups a token's entries by their record, `parent` or else `subject`, and gives each
group one transaction, newest entry first. A refusal in a group rolls back that group only, so a
bulk undo still skips one record with its reason and puts the others back. It reports one record per
group, not one per entry.

### The catalogue

Isomorphic, per domain or module, so the browser can read it:

```ts
// #lib/orders/changes.ts
export const orderChanges = defineChanges("order", {
	status: { back: "put back", way: "order.status" },
	statusInList: { back: "escrow", then: "status" },
	deleted: { back: "held", way: "order.deleted" },
});
```

- `defineUndo()`, `defineHiding()` and `defineEscrow()` take a catalogue entry instead of a string,
  so a way's name has one home and can't be misspelled.
- `DeleteDialog`'s `undoable` takes an entry that must be `held`, which types can check. The bulk
  actions' `undoUpdates` follow the same way.
- A server spec checks both directions: each entry that promises Undo has a way (and a `held` delete
  a hiding, and an `escrow` entry a kind), and each way has an entry.
- **It's opt-in, like undo.** A change that isn't listed has no Undo and keeps its dialog. Nothing
  has to list the rest of the 160 or so calls to `recordActivity()`.
- The declaration promises what's possible, and the token still decides for each change. An order
  edit that changed its status is declared undoable in its fields, and answers no token.
- The wiki's "what you can undo" table can then read from the catalogue, like the wiki's other
  widgets fed by the code's data.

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

**A check on save.** A lock can't stop everyone: an engineer can complete the order while a planner
has its form open. So a save checks too, and for that the log's ids serve as the version, since they
only grow (see `notificationSeen` in `schema/infra.ts`). The form holds the newest entry of the
record, as subject or parent, from when it loaded. A save that finds a later entry by someone else
is refused with `changedSince()`'s words ("Changed by Jan de Boer since"), and `ChangedElsewhere`
offers the reload. No schema change.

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
- **Language is fixed when it's held.** The run is the system's, in the fallback language (undo.md,
  "As built"), so a payload holds its rendered text, or the locale for a handler that renders later.
- **Delivery is at least once.** A crash between sending and marking it sent can send twice. Failures
  retry a few times with a growing delay, then go to the error log.

The three `sendMail()` callers stay as they are: invitations come from better-auth's callback,
reminders from the daily job, bug reports from an upload. None can be undone, so moving them buys
only retries.

## What escrow can't do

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

## Not this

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
  ([undo.md](undo.md), Q1, Q2 and Q6) that this plan neither needs nor makes easier by itself.

## Steps

1. **Entries go back by record.** The grouping in `undoChange()`, with a bulk undo still skipping
   per record. No behaviour changes for today's single-entry changes.
2. **Modules' ways.** The collector, then the partner programme's classification as the first: plain
   fields on one row, logged against the order. An order edit that changes it now offers Undo.
3. **Materials' lines.** Add the quoted price to the entry and tell its subject apart per order, then
   a way through `saveLines()`, so stock follows. Refusals: not enough stock, the line changed since.
4. **The catalogue.** `defineChanges()`, the core's and the two modules' entries, the typed
   `undoable`, the spec. Then the wiki's table.
5. **The check on save.** The newest entry in the four edit forms, refused with `changedSince()`.
6. **Edit locks.** The table, taking, renewing, releasing, taking over, the Edit button, the feed, a
   refusal for others' inline changes.
7. **Escrow,** for the order's status in the list only: the table, `defineEscrow()`, `putInEscrow()`, the
   commit in `runLater()`, Undo's first tier, Commit now, the door, the author's view on the list and
   the order's page, the refusal in the bell, the start-up query.
8. **The outbox**, with the first change that sends something, and in that change's branch. Not before:
   a table and a run with no user would be untested in practice and easy to get wrong.

Steps 1 and 2 are worth doing on their own, and so are 5 and 6. Step 6 builds on 5, since a lock
alone can't stop an engineer; steps 4, 7 and 8 stand alone. After step 6 is a good moment to look again:
whether accidental clicks in the list are still a problem decides whether step 7 is worth its price.
The wiki's undo page and its Dutch twin follow steps 5, 6 and 7, and its playground can show escrow.

## Tests

- Server specs of the undo: a refusal in a module's way leaves the order as it was changed, not half
  put back; a bulk undo skips one record and puts back the others; a module that's off refuses its
  entries; South can't undo North's module entry, also with a tampered token.
- Materials: undoing an edit restores the line at its quoted price and returns the stock; a shortage
  refuses it; a change to the same material on another order doesn't.
- The catalogue spec, in both directions.
- The check on save: someone else's entry refuses it, naming them, also one on a part of the record;
  your own doesn't.
- Edit locks: a second planner can't open the form; a lease runs out by itself; taking over refuses
  the first planner's save; a planner's status cell on a leased record is refused, an engineer's move
  isn't; South can't take or see North's lease, also with a tampered id.
- Escrow:
  - a waiting status isn't visible to another user, in the list, the page, the feed or the log;
  - the author's list filters, sorts and counts by it;
  - undo leaves no row and no entry, and no stock moved;
  - a refusal comes at once, also a shortage caused by another planner's waiting take;
  - after the window the change is made as its author, with its entry, its token and the click's
    moment, and a late click undoes it through its way;
  - Commit now does the same at once;
  - another office user is refused, and an engineer's move commits it first, in that order;
  - a commit that's refused tells the author through the bell;
  - a restart catches up; in workerd too (`pnpm dev:cloudflare`), as with the purge;
  - South can't undo or commit North's row, also with a tampered token.
- The outbox: nothing is sent within the window; undo cancels; a rolled-back change holds nothing; a
  bulk undo with a skip sends only that record's; `atOnce` offers no token; a restart catches up; a
  failure retries. In workerd too.
- E2e: change a classification on an order's form, press Undo, see it back. Two planners: the second
  sees the Edit button off, and the name. Change a status in the list, see it in a second user's list
  only after Commit now; change one, press Undo, find nothing in the history.

## Open questions

1. **Is opt-in enough?** The idea was that everything registers. Recommended: opt-in now, with the
   guard spec above as a later step if the complete map proves useful.
2. **When does the outbox come?** Recommended: with the service report or the first webhook.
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
   second window would mean a toast of a minute, or Undo on the history. Recommended: no; see
   [undo.md](undo.md), Q2.
8. **Is a record under a lease closed to others' inline changes too?** Recommended: yes for office
   users, since their change would meet the form's save anyway.
9. **What is the button called?** "Commit" is a developer's word. Perhaps "Save now" and in Dutch
   "Nu opslaan".
