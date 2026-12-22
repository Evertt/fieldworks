# Which undo should Fieldworks commit to? Fable's review

## Round 1

### The short version

Merge the undo that's built, after two fixes, and stop there for now. Of everything in the three
plans, only one piece has become necessary, and it became necessary on `develop`, not in a plan: a
status change now mails the customer, so an Undo that can't recall that mail is a promise the toast
can't keep. Build the outbox for that one mail. Do the check on save as its own piece of work,
because it fixes a real bug that has nothing to do with undo. Don't build escrow and don't start
event sourcing: both spend goals 1 and 2 almost entirely to buy "undo leaves no trace", which no
planner needs.

### What I checked, and what I'm assuming

Read in full: the four plans, `activity/{log,offer,undo,core-undo}.ts`, `records.ts`,
`auth/hidden.ts`, `jobs/later*.ts`, `orders/server/{lifecycle,order-changes,hooks}.ts`,
`order-status.remote.ts`, `(app)/undo.remote.ts`, `undo-toast.ts`, the materials', checklists' and
partner programme's save hooks, the branch's diff against `develop` for the infrastructure files,
and `develop`'s `lifecycle.ts` and `reporter-mail.ts`. I ran no tests. I did a dry-run merge
(`git merge-tree`), nothing else that writes.

Assumed, not verified: that the Durable Object's request interleaving allows the purge race below
(on Node it follows from the code); that SQLite in the Durable Object supports triggers (only
matters for a design I don't recommend); how many planners a tenant has and how often they slip.

The plans' line numbers hold up. Their counts don't agree with each other: plan A says "160 or so
calls to `recordActivity()`", plan C "about 114 in 55 files". On this branch I count 119 lines in
55 non-test files. Plans A and B also disagree on whether your own later change refuses a save (A:
yes, B's test list: no).

### Three findings that change the picture

**1. The premise "no undoable change sends anything" is no longer true.** undo.md ("Delayed outside
effects were not built: none of the mutations that offer undo sends anything") and plan A ("Today no
change that offers undo sends anything") were right when written. Since 18 November, `develop` has
`src/lib/orders/server/reporter-mail.ts` (commit `5faedf98`, not in `undo`):
`transitionOrder()` and the order form call `tellCustomer()`, which mails the contact who reported
the order after the commit, for every verb including `set` (develop's `lifecycle.ts:127` and
`:218`, `reporter-mail.ts:66-78`). After a merge:

- A planner misclicks "Cancelled" in the list on a customer-reported order. The customer is mailed
  "cancelled" at once.
- The planner presses Undo. `orderStatusUndo` goes back through `set` (`lifecycle.ts:156`), which
  is a move to "scheduled", so the customer gets a second mail: "planned".

Without undo the planner would fix it by hand and the customer would get the same two mails, so undo
doesn't make it worse. But this is exactly the slip where Undo is worth the most, and both plans
A and B say the outbox comes "with the first change that sends something". That change exists.

**2. The purge can remove a record that was just restored.** `runLater()` lists the hidden rows
that are due (`later-run.ts:48-57`), then purges them one by one. `purge` is
`withHidden(() => db.transaction((tx) => forGood(tx, id)))` (`records.ts:345-346`), and `forGood`
finds the row by `idInTenant` (`order-changes.ts:29-33`), which inside `withHidden()` matches a row
whether or not `deletedAt` is still set. An undo that clears `deletedAt` between the listing and
that record's purge is followed by a hard delete of a visible record, with its cascades. The undo
and the purge use the same `UNDO_KEPT_SECONDS`, so both can pass their time check around the same
instant: the undo checks the window before it queues its transaction (`undo.ts:50-58`). It needs an
undo request arriving about 35 seconds after the delete and a run at that moment (another record
deleted a second earlier sets one up), so it's rare. It's also the worst failure undo has: the user
is told "Undone" and the record is gone for good. The fix is small: the purge's transaction
requires `deletedAt` set and older than the window, and skips otherwise. I read this, I didn't
reproduce it.

**3. The branch is drifting.** `undo` is 83 commits behind `develop` and the dry-run merge conflicts
in about 27 files: both migration streams, `records.ts`, `lifecycle.ts`, `order-changes.ts`,
`acceptance.ts`, `order.remote.ts`, `equipment.ts`, wiki pages. Undo changes `inTenant()` and
`transitionOrder()`, the two functions most new work touches. Every week of indecision makes the
merge more expensive, and the hidden-rows guard spec (`hidden.spec.ts`) will fail on code `develop`
added. The cost of not deciding is now higher than the cost of deciding slightly wrong.

### What's built, attacked

What's good, and worth protecting in any next step:

- **It fails closed.** A token is answered only when every committed entry named a way
  (`offer.ts:69`). A module that logs its part without a way takes Undo away; it can't cause a
  wrong one.
- **Status goes back through the same door.** `orderStatusUndo` calls `transitionOrder()` again, so
  stock, checklists' refusals and the completion date follow without any module knowing undo
  exists. Stock moves aren't logged as entries (`lines.ts:205`), so they don't block the token.
  This is the best idea in the design, and I come back to it under "A design that eases the
  tension".
- **Tenancy is tight.** The token is a random id looked up with `inTenant(activity)` and the user's
  id (`undo.ts:47`), re-checked in the entry's transaction (`undo.ts:86-91`).

What's weak:

- **It fails open when a module writes without logging.** The token's safety rests on "every
  mutation logs". A save hook that changes its table and logs nothing would leave Undo on offer,
  and the undo would put back the order's fields only. Nothing checks this. The three hooks that
  exist are fine (materials and the partner programme log; checklists' hook only refuses).
- **Hidden deletes are the expensive half.** Field and status undo are about 300 lines that touch
  nobody who doesn't opt in. Hidden deletes change `inTenant()` for everyone, and need a 186-line
  guard spec with four listed exceptions, `withHidden()` for number and serial checks,
  `heldByHidden()` in five parents' removals, a purge as the system, an alarm, raw SQL in the
  Durable Object's start-up that names the tables (`cloudflare/entry.ts:70-76`), and a change to
  the materials module (`stock.ts:94`). They also carry finding 2. A hidden order keeps its stock
  taken for 35 seconds, and a module's table that hangs off an order shows the hidden order's rows
  until the purge unless it joins the order (the guard spec checks reads of `order` and
  `equipment`, not of their children; I didn't look for a case).
- **Undo isn't exact.** A status undone away from completed and back gets a new completion date
  (undo.md says so). Acceptable, but it shows that "through the door" means "equivalent", not
  "identical".
- **Whether you get Undo looks arbitrary to the user.** An order edit offers it, unless you also
  touched the status, the units, a line or the classification. Correct, and unexplained on screen.
- **Modules can't opt in at all.** `coreUndoTypes` is a hard-coded list (`core-undo.ts:29-32`) and
  `undo.remote.ts:27-31` refreshes core's types by name.

### The plans, attacked

**Plan A (reversibility).** Its six steps are independent, which is its strength, so I judge them
one by one.

- _Entries go back by record, and modules' ways_ (steps 1 and 2). Sound and small. But step 2
  builds a collector for one way (the classification), and plan A doesn't mention that
  `undo.remote.ts` would need a module's refresh too. Worth doing when a module wants it.
- _Materials' lines_ (step 3). The honest price of "the order form always offers Undo": change what
  the entry stores, change its subject id, write a way through `saveLines()`. Lines keep their
  quoted price by material from the rows that exist (`lines.ts:139-161`), so a removed line that
  comes back gets today's price unless the way carries the old one. Get that wrong and an undo
  silently reprices a quote. High care, moderate value.
- _The catalogue_ (step 4). A second description of what the run-time check already knows, plus a
  spec to keep the two the same. It solves one real problem (a page passing `undoable` to a delete
  that isn't hidden) for two pages. It's the part of plan A that works against goal 1. Wait until
  there are enough ways that nobody can hold the list in their head.
- _The check on save_ (step 5). The best step in any plan, and it isn't about undo. Two planners
  overwriting each other is a data-loss bug today. Using the log's ids as the version is neat and
  needs no schema change. Its risk is refusing too much (any entry on any part refuses the save);
  plan A's open question 5 already has the answer. It should be its own branch off `develop`.
- _The outbox_ (step 6). Right design, and by finding 1 its trigger has fired. One gap: nothing
  stops a module from calling `sendMail()` directly inside an undoable change, which would fail
  open. A guard spec that allows `sendMail()` only in the outbox's handler and a short list of
  others closes it.

**Plan B (escrow and edit locks).** Edit locks are a presence feature: a lease table, a heartbeat,
taking over, feed announcements. They move a refusal from the save to the Edit button. Nice, not
needed once the save is checked, and unrelated to undo. Escrow is where I disagree most:

- **What it buys is nearly nothing over what's built.** The bell already skips undone entries and
  the undo itself (`notifications.ts:124-126` in the diff), and the history marks them. What's left
  is that colleagues' lists don't flicker and the history has no pair of entries for a slip.
- **What it costs the user.** Every status set from the list reaches colleagues and the engineer up
  to 30 seconds late. In a planning office, the list being current is the product.
- **What it costs modules (goal 2).** `recordActivity()` becomes a door that can refuse any
  module's change to a record someone else has in escrow. Every save hook must be safe to run
  speculatively and roll back, for all pending rows, on every put. Every hook must also run later
  "as its author" with no request: develop's `tellReporter()` reads `getRequestEvent()`
  (`reporter-mail.ts:69`), which is the kind of code that breaks there.
- **What it costs the design (goal 1).** Two paths to one change, an author's view by subquery per
  field per list, a commit that can fail after "saved" and reports through the bell, a
  compatibility rule for deploys within the window. Plan B says this itself under "The honest
  size". I agree with that section and conclude the opposite: don't.
- The harm escrow tries to prevent (a slip reaching people) is real only where the slip leaves the
  app. The outbox covers exactly that, with one path.

**Plan C (event sourcing).** It doesn't deliver what it seems to for undo:

- Tier 2 still needs `inverse(event, state)` per event type. Module authors write the same way
  back, in a different place.
- The author's view ("apply pending events in a transaction, run the query, roll back") collides
  with a fact plan B states and plan C doesn't: reads go through `db`, on libsql another connection
  than a transaction's (`serialize.ts:9-15`), so every query in the app would have to take a `tx`.
  On the Durable Object each such read holds the one writer.
- It asks the most of modules of any option: commands, events that may never change, pure
  projectors, upcasters, allocated ids, and no direct writes to their own tables.
- Two write paths for months, in a codebase where a guard spec already polices most conventions.

If event sourcing is wanted for audit, sync or offline work, decide it on those merits. As a route
to undo it is the most expensive way to get roughly what's built. I wouldn't run the spike for
undo's sake.

### Goal 2, concretely: what a module author writes and must know

Two authors: one with a new module that has its own table, one adding a part to the order form.

| Option | Own table                                                                                                                                                                                                                 | A part of the order form                                                                                                                        | When they forget                                                                                                                                |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Built  | Nothing. No Undo for their records, and no way to get one. If they read `order` or `equipment`, the hidden-rows guard spec tells them which helper to use.                                                                | Nothing. Their status-following work is undone for free. When their part changes in a save, that save has no Undo.                              | Forget to log: Undo is offered and half-undoes, silently. Otherwise nothing.                                                                    |
| Plan A | To opt in: a way next to the change, `undoWay` on the entry, `contribute(undoWays, …)`, `undoable()` round the command, `toastChange()` in the page, a catalogue entry. Deletes can't opt in. Mail goes through `hold()`. | To unblock the form's Undo: a way for their entry that runs in the order's transaction, and a subject id that tells their rows apart per order. | No way: as today. Way without catalogue entry: the spec fails. `sendMail()` instead of `hold()`: Undo is offered and the mail is out, silently. |
| Plan B | Plan A, plus: their changes can be refused by someone else's escrow or lease, and their edit page takes a lease if it wants one.                                                                                          | Plan A, plus: the hook runs speculatively and rolled back, and later with no request, as another user.                                          | A hook with an effect outside the transaction does it for a change that never happens. Found in production, not in CI.                          |
| Plan C | Commands, event types, projectors, validators, reactors, inverses, upcasters. No direct writes.                                                                                                                           | A validator, events on the order's stream, a projector and an inverse.                                                                          | Guard specs refuse the old form. The rest (an impure projector) shows when a rebuild differs.                                                   |

Cost per new feature: built, zero; plan A, zero unless the feature wants Undo, then a way and its
tests; plan B, a constraint on every hook whether or not it wants anything; plan C, the full
price always.

### A design that eases the tension

The plans mostly move along one line: more reach for more per-change code. Two ideas get reach
without that.

**Replay the previous input through the same door.** The status undo already works this way, and
it's why no module had to learn about it. The order form can too: its save replaces everything it
holds (fields, units, each module's part), so undoing a save is saving the form's previous state
again, through `saveOrder()` and the same hooks. Modules would need one thing, a function that
answers their part's current form value, and a generic spec can prove per module that change then
undo leaves their tables as they were. That would give order edits Undo with lines, units and
classification, without a way per module. It isn't free: there is no server-side loader for form
parts today (the slots load their own data), the quoted price has to ride along, and the conflict
check becomes coarse (any later entry on the order refuses). I'd spike it before plan A's step 3,
not before the merge. I haven't verified it beyond reading the save path.

**Record row images, not ways.** A journal of each touched row's before and after, written by
triggers, gives every mutation Undo with no module code. I looked at it and wouldn't: it puts rows
back without the domain's rules, refuses whenever a busy row (a material's stock) moved, and adds
generated triggers on 75 tables to two runtimes. Named so it's been considered.

What I'd change in what's built, cheaply, to ease goal 2 where it fails open: the guard for
`sendMail()` above. A check that a save hook that wrote also logged is possible but not obviously
worth it.

### What a field-service office needs

Taking back a misclicked status, assignment or delete: built. Not losing an edit to a colleague's
save: the check on save. Not mailing a customer by mistake: the outbox. A history that shows what
happened, including slips: built, and arguably better than a history that hides them. Nobody is
waiting for changes that arrive 30 seconds late or for a trace-free undo. That's taste, but it's
taste about what a planner would ask for, and I can't construct the request.

### Known, and taste

Known from the code: findings 1 to 3; the fail-closed token; the hidden-delete footprint; that
plans B and C put constraints on code that doesn't opt in; plan C's read-path problem.

Taste: whether hidden deletes earn their footprint (I'd keep them: built, tested, run in workerd,
and the dialog-free delete is the nicest thing a user sees; cutting them is the first thing I'd do
if goal 1 had to win); whether the catalogue is worth a second source of truth (I say not yet);
whether an undone slip should stay in the history (I say yes).

### Position after round 1

- **Recommendation:** Merge the built undo into `develop` now, with the purge fixed so it only
  removes rows that are still hidden and due, and with reporter mail handled: at the merge, a
  status move that would mail the customer offers no Undo (a few lines in the way's `offers`), then
  build the outbox for that mail as the first follow-up and give those moves their Undo back. Do the
  check on save as a separate branch. Treat the rest of plan A as a menu with triggers. Don't build
  escrow, and don't start event sourcing for undo's sake.
- **Do now:**
  - Fix the purge (`records.ts:345`): `deletedAt` set and older than the window, inside its
    transaction; a spec that undoes between the listing and the purge.
  - Merge `develop` into `undo`, resolve, run the suite, merge back.
  - Reporter mail: no Undo for a move that mails, until the outbox holds it; the undo's own move
    never mails.
  - The outbox for reporter mail (plan A's design), with a guard spec on `sendMail()`.
  - The check on save, on its own branch.
- **Do later, and on what trigger:**
  - Entries by record and modules' ways: when a module's own change wants Undo, or the missing Undo
    on order edits gets noticed.
  - Order-form Undo with lines: spike "replay the previous input" first; plan A's step 3 if that
    fails.
  - The catalogue: at a third undoable delete, or when the list of ways outgrows one screen.
  - Hidden deletes for modules: when a module asks.
  - Edit locks: when refused saves are reported as annoying.
- **Don't do:** escrow; event sourcing as a route to undo; registering every mutation; redo; a row
  journal.
- **Confidence:** High that escrow and event sourcing are wrong for these goals, and that findings
  1 and 3 are real. Medium on finding 2's reachability in the Durable Object, on deferring the
  catalogue and modules' ways, and on keeping hidden deletes. Low on the replay idea until spiked.
  What would change it: evidence that slips inside the app (not mail) do harm within 30 seconds,
  which would argue for holding more things in the outbox, still not for escrow; a reason for event
  sourcing other than undo; several modules wanting Undo at once, which would bring the collector
  and the catalogue forward; the purge race shown to be impossible, which only removes a fix.

## Round 2

I read Astra's round 1 and checked its claims in the code. Most hold, two of them against things I
wrote, and they move me on the biggest item I had filed under taste.

### What I concede, having checked it

**I cleared the checklists module wrongly.** In round 1 I wrote that the built undo fails open when
a module writes without logging, and then said the three hooks that exist are fine. Astra found the
case I missed. The order form calls `setOrderUnits()` on every save (`order.remote.ts`, in
`saveOrder()`), which runs `saveUnitParts()` (`units.ts:167`), which is the checklists' sync. That
sync reads the order's type, changes the kind of draft checklists, deletes the ones a type without
checklists no longer gets, and creates missing ones, all without an entry
(`checklists.ts:219-268`). `type` is an order column, so `orderFieldsUndo` offers Undo for a save
that changed only the type, and the undo writes the old type straight into the row
(`undo.ts:204-210`) without running any hook. The order is back to "inspection" and its checklists
aren't. No concurrency needed. So the weakness I described as hypothetical is a wrong undo in the
code as built.

**So `undoFields()` is only safe where the forward change runs no hooks.** Astra's rule, "the
operation that owns the write decides whether it can reverse that whole write", and my "go back
through the same door" are the same rule. The status undo follows it. The order form's undo
doesn't, and no check can make it: a guard would have to know what every hook writes. I withdraw
the idea of a guard and agree with Astra's default: an operation that calls saving hooks offers no
Undo until it has an inverse that calls them too.

**Hidden deletes: I change my position from "keep" to "leave out".** What changed it:

- Astra found the same purge race I did, independently, by the same path.
- The check and the hide are two transactions (`records.ts:328-343`), and the hide repeats none of
  the checks. An invoice made in between leaves an invoiced order hidden. Its purge is then
  refused, logged, and not asked for again: `runLater()` only reschedules for rows that aren't due
  yet (`later-run.ts:68-79`). I had read past "that should never happen".
- The history decides whether a record still exists by looking for any `deleted` entry
  (`feed.ts:127-155`, `subjects.ts:76`), with no look at `undoneAt`. A restored record's history
  links are dead. Verified.
- On `develop`, deleting an order now discards its photo files after the commit (develop's
  `order-changes.ts`, `discardPhotoFiles()`), and units have the same for documents. The built
  `defineHiding()` has no place for that: its trial run must not discard files, and its purge
  must, and survive a crash in between. Merging hidden deletes means redesigning them, not
  resolving conflicts.

Four defects and a redesign, for the one part of undo that changes `inTenant()` for everyone. In
round 1 I called cutting it "the first thing I'd do if goal 1 had to win". With this evidence it's
simply the right call: deletes keep their confirmation dialog, and recoverable deletion becomes a
project of its own if anyone misses it. That also removes the alarm, the purge, the start-up SQL,
the guard spec and most of the merge conflicts.

**The bulk equipment status logs a stale "before".** `bulkChange()` loads the rows first
(`bulk.ts:136-141`) and each row's transaction logs and compares that copy
(`equipment-list.remote.ts:155-166`). A colleague's change in between is overwritten and the undo
then restores the value from before the colleague. Narrow, real, and fixed by reading the row
inside its transaction. The orders' bulk actions already do (`transitionOrder()`, `assignOrder()`).

**The bulk window is wrong at the edges.** The server refuses the whole group once its oldest entry
is past the window (`undo.ts:51`), while the toast starts its 30 seconds when the answer arrives. A
bulk action can cover 500 records (`bulk-actions.ts:25`), so a slow one shows an Undo that's
already dead. Small fix, Astra's is fine.

**Not a wholesale merge.** Both branches used the same migration numbers for different changes, and
with hidden deletes out, most of what the branch touches outside `activity/` goes away. Carrying
the part we keep onto `develop` with fresh migrations is cleaner than merging and reverting. I
withdraw "merge the branch".

**The outbox can wait.** Astra's list of what it needs (one atomic choice between cancel and send,
the recipient's access rechecked at sending, order against later updates that send at once) makes
it bigger than I priced it. If a move that mails simply offers no Undo, nothing is wrong meanwhile.

**The check on save.** Astra's two refinements are right: compare for equality with the record's
newest entry instead of "greater than" a number the client sends, and remember that log ids only
work as a version where every writer logs, which the checklists case shows isn't everywhere.

### Where I still disagree

**1. The order's status belongs in the first slice.** Astra leaves it out because of the mail and
the completion date, and would start with bulk equipment status, which it admits "might see little
use". Both problems have a narrow, checkable exclusion, and Astra names the first itself:

- No Undo when the move tells the customer. `customerUpdate()` on develop answers that from the
  verb, the two statuses and whether the order was reported from the portal
  (`reporter-mail.ts:47-57`); an order made in the office mails nobody.
- No Undo when the status it had was a done one, since going back would stamp a new completion
  date (`lifecycle.ts:108`, `completion()`).

What's left is the common slip: a planner picks the wrong open status in the list, on one row or
forty. The inverse already goes through `transitionOrder()`, so stock and checklists' refusals
follow, and it has specs. A first slice without it is a feature Evert would hardly meet in use,
and "watch the usage before growing" doesn't work without usage. This is about what to build
first, not about the architecture.

**2. "Any later entry on the record refuses" is too coarse to start with.** Astra is right that
comparing values alone misses A→B→C→B and would erase a colleague's deliberate B. But refusing on
any later subject or parent entry, your own included, breaks the ordinary case: change two things
on one order within half a minute, and only the newest can be undone; an engineer's note refuses a
planner's undo. The middle is cheap: refuse when a later entry changed one of the same fields,
whatever the value is now. `changedSince()` already runs that query to name who did it
(`undo.ts:114-128`). It's sound for the operations in the slice, where every writer of those
fields logs.

**3. Assignment doesn't need a correction shown to the engineer first.** Astra wants a two-session
demonstration that the engineer sees the correction before assignment gets Undo. The bell dropping
both entries was decided in undo.md (Q7 and "As built"), and the feed already revokes the
engineer's access when the order leaves them (`log.ts:117-121`). An engineer acting on an
assignment within 30 seconds of it is not a case I'd hold the feature for. Astra's other condition
I accept: restore only an engineer who can still be assigned.

### Checked and unchanged

Astra's criticisms of plans B and C add to mine and I found nothing wrong in them. The point that
committing a planner's waiting cancellation inside an engineer's Start and then refusing the Start
rolls the cancellation back too is a better argument against escrow's "commit first" than any of
mine. Its point that plan A's grouping should follow the forward transaction, not the parent, is
right as well.

### Position after round 2

- **Recommendation:** On a fresh branch from `develop`, bring over the log-based undo for
  operations that go back through their own door: the order's status from the list cell and in
  bulk, bulk assigning, and bulk equipment status. Leave out hidden deletes and the order form's
  undo (the unit's edit form can come along: I found no hook in its save, by a search, not a full
  read). Status offers no Undo when the move mails the customer or leaves a done
  status. Do the check on save separately. Escrow and event sourcing: no.
- **Do now:**
  - The port, with fresh migrations for the activity columns only.
  - Read each row inside its transaction in the equipment bulk action.
  - Refuse an undo when a later entry changed the same fields; count the window from one clock.
  - A regression spec: an order save that changes only the type offers no Undo.
  - The check on save, on its own branch, by equality.
- **Do later, and on what trigger:**
  - Order-form Undo, by saving the previous state through `saveOrder()`: when the missing Undo on
    edits is noticed. Not `undoFields()`.
  - Modules' ways, grouped by forward transaction: at the first module operation that wants Undo.
  - The outbox: when Undo on a move that mails is wanted, which I expect to be the first request.
  - Recoverable deletes: as their own project, if confirmations prove a nuisance.
  - Edit locks: after refused saves have been counted.
- **Don't do:** merge the branch as it is; `undoFields()` on anything that runs hooks; escrow;
  event sourcing for undo; the catalogue for now; a row journal.
- **Confidence:** High on leaving out hidden deletes and form undo, on no escrow and no event
  sourcing. Medium on including order status first: a case where the two exclusions still leave a
  wrong undo would change it. Low on the replay idea until spiked.
- **Agreed:** immediate writes and a visible correction in the history; opt-in per operation, with
  the inverse sharing the forward operation's code; no offer by default where hooks run; deletes
  stay confirmed; no wholesale merge; fix the stale bulk read and the deadlines; plan A is the
  extension path, by trigger; the check on save is separate and worth doing; no escrow, no event
  sourcing.
- **Still disputed:**
  - Order status in the first slice. I say yes with two exclusions, because it's the slip that
    happens; Astra says later, after equipment and assignment.
  - The conflict rule. I say a later entry on the same fields; Astra says any later entry on the
    record or its parts.
  - Assignment. Astra wants the engineer shown a correction first; I'd ship it with the
    eligibility check only.
- **Converged: yes, except for** the order of the first slice and how coarse the conflict rule is.
  Neither changes what Evert should commit to.

## Round 3

### Which disputes are still open

We both moved in round 2 without seeing the other's move, so Astra's three "still disputed" points
answer my round 1, not my round 2. All three are closed:

| Astra's dispute after its round 2 | Where I stood after my round 2                 |
| --------------------------------- | ---------------------------------------------- |
| Merge scope and hidden deletes    | No wholesale merge, hidden deletes left out    |
| Reporter outbox timing            | Outbox later; a move that mails offers no Undo |
| Completion time recomputed        | No Undo when the status it had was a done one  |

My three from round 2 are what's left. Astra's round 2 moved on the first without knowing it was
disputed.

**1. The order's status in the first slice: settled, with a method instead of a list.** Astra now
puts a restricted status action in the first work: quote ↔ scheduled, on orders made in the
office. I had every manual status (`models.ts:116-122`: quote, scheduled, in progress, completed,
cancelled) minus moves that mail and moves out of a done status. The remaining difference is which
pairs, and a test can decide that: for each pair of manual statuses, with every module on and
stock on the order, move there and undo, and compare the business facts before and after (the
order's columns, completion date, net stock, checklists). A pair that passes is offered. Astra's
pair is where that starts and I expect most open-to-open pairs to pass. I accept that as the rule
and drop my list.

Two corrections to what I wrote, from Astra's round 2:

- I said the mail exclusion was "a few lines in the way's `offers`". It can't go there: `offers`
  gets the entry's changes only (`offer.ts:28`), not the order or whether it was reported. The
  decision belongs in `transitionOrder()`, next to the call that mails, which passes the way or
  doesn't.
- Astra wants core to compare the hooks that contribute to `orders.saving` with a reviewed set,
  and offer no status Undo when it meets one it doesn't know. I had assumed "the hooks run in both
  directions" was enough. It's enough for today's hooks. A future hook that makes something on
  the way to scheduled and doesn't take it away on the way back would break it, and its author
  shouldn't have to know. I accept the reviewed set. Its cost is real and I come back to it below.

**2. The conflict rule: settled, by tying it to what the inverse reads.** Astra's round 2 asks for
"an unchanged order and parts since the click" for the status undo. For that undo it's right and
my rule was wrong: the status inverse runs the hooks, and they read the lines. A line changed
after the click changes what the way back does to stock, though no later entry touched `status`.
For an inverse that writes one column and runs no hook (a unit's status, assigning), a later entry
on the same field is the whole of what it depends on. So: the conflict check covers what the
inverse reads. Any later entry on the record or its parts for an inverse that runs hooks; a later
entry on the same fields for one that doesn't. That's stricter than mine where it matters and
keeps stacked undos where it doesn't. If Astra still wants the coarse rule everywhere, the
evidence that decides is a case where a plain field inverse goes wrong after an unrelated entry. I
can't construct one.

**3. Assignment and the engineer: the smallest difference, not settled.** Astra requires an
engineer-facing correction before assignment gets Undo. I checked what the engineer gets today.
Unassigning by hand tells them: there's a rule for it (`rules.ts`, `orders.unassigned`). Unassigning
by Undo tells them nothing, because the bell drops every undone entry and the undo itself for
everyone (`notifications.ts:124-126`). So Undo is quieter than the same correction made by hand,
and Astra has a point I didn't credit. The difference between us is now one line of behaviour:

- Astra: show a correction.
- Me: the bell should hide an undone pair only from someone who hadn't seen the first entry. The
  bell already keeps each user's last seen entry (`notifications.ts:100-111`). An engineer who saw
  "assigned" then sees it taken back; one who didn't sees nothing, which is the point of hiding.

I think that is Astra's requirement met with the least machinery, and I'd accept its two-session
test as the proof. What I don't accept is holding assignment back for a new kind of notification.
If Astra means something more than this, that's the remaining dispute.

### Astra's round 2, checked

- The form reschedule mails with the status unchanged (develop's `lifecycle.ts:217-223`). Right,
  and one more reason the order form's undo stays out.
- `saveOrder()` opens its own transaction and its reference checks run before it
  (`order.remote.ts:195-201`). Right: replaying it inside an undo needs it split into a function
  that takes a transaction first. My replay idea costs more than I said.
- The template-drift case against replay: a draft checklist is rebuilt from the template as it is
  now (`checklists.ts:221-266`), so replaying the old input doesn't bring back the old points. I
  read the path and agree. Replay restores what the form holds, not what hooks derived from it.
  That weakens the idea I proposed in round 1 more than anything else has. See below.
- The tenancy note (the mark doesn't re-check the actor): true, and harmless as Astra says, since
  the entries it marks were selected by tenant, token and user in the same request.

### The design we now share, attacked

What we agree on: immediate writes; Undo from the toast for 30 seconds; only for operations whose
inverse goes through the operation's own door; a visible correction in the history; no offer where
an unknown hook, a mail or a done status is involved; deletes confirmed; form saves without Undo.

**The strongest objection: it keeps the cases where undo matters least and drops the ones where it
matters most.** A wrong status on one row is fixed by picking the old status again. Undo there is
Ctrl+Z as a convenience. What a planner can't fix by hand is a deleted record and a form saved
over values nobody remembers. Those are the two things we cut. The one place the shared design
gives something a hand can't is bulk: forty rows that each had a different value before, which is
where Astra started in round 1 and where I was slow to follow. I still think the cuts are right,
because a wrong undo is worse than none and both cut cases were wrong as built. But Evert should
see it plainly: the first slice is a good bulk undo plus a convenience, not the feature the wiki
page describes. That page, its playground and its Dutch twin describe dialog-free deletes and need
rewriting.

**Against goal 3 (flexible, powerful).** The design's reach is exactly the set of operations with
a symmetric door, and every step beyond it is a project with its own acceptance test:

- Order-form Undo needs more than replay. The template-drift case shows that anything a hook
  derives (checklist points, quoted prices) has to be captured when the change is made, not
  recomputed on the way back. Capturing state per module part is either an optional capture and
  restore pair per module (goal 2 pays) or generic row images (goal 1 pays). There is no third
  way that I can find, and I looked for one in round 1.
- So the tension Evert describes is real and this design doesn't dissolve it. It chooses goals 1
  and 2, and makes goal 3 something bought one operation at a time. The plans that promised more
  reach (escrow, event sourcing) paid with goals 1 and 2 and still needed an inverse per change.
  I'd rather the review said this than implied a clever design removes the trade.

**Against goal 1 (simple).** The engine is small, but the offer now depends on a pile of
conditions: the pair of statuses, whether the move mails, whether the order was done, which hooks
are on, what changed since. Each is defensible. Together they're where the bugs will be, and they
make Undo look arbitrary to the user: it's there on this row and not on the next, with no reason
shown. I'd keep every condition in one function per operation that answers "offered, or why not",
so the conditions can be tested as a table and the reason is available if the interface ever
wants to show it.

**Against goal 2 (modules carry little).** Ordinary modules pay nothing, which is the best result
of any option. The cost moved to core: the reviewed set of hooks is core naming modules' hooks,
in a codebase where core never imports a module. And it fails quietly. A module that adds a
saving hook switches status Undo off for every tenant that has it, and nobody is told. A spec
should fail when a contributor to `orders.saving` is neither in the set nor listed as left out on
purpose, so the review happens at the pull request and not in a tenant's office.

**What's most likely to be wrong.** In order:

1. The first slice is too small to be noticed, and it stalls there. Without deletes and forms it's
   easy to never build step two. If that's the likely outcome, it's still fine: what ships is
   correct and cheap to keep.
2. The round-trip test compares the facts we thought of. A hook's effect outside the compared
   tables passes it.
3. The assumption that a hand-set status going back by hand is "the same" as Undo. It's the same
   writes, but Undo also hides the pair from the bell, which is how point 3 above arose. Other
   differences of that kind may exist.

### How undo grows from here

Each step has a trigger and an acceptance test, and none needs the one after it.

| Step                                                                       | Trigger                                                      | What it must pass                                                                                                                                                     |
| -------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The slice: bulk equipment status, order status by tested pair, bulk assign | Now                                                          | Round trip per pair with modules on; stale read and deadline specs; two sessions for assignment                                                                       |
| Undo on moves that mail                                                    | The first time a planner cancels a reported order by mistake | Held mail cancelled by undo, in order with later mails that go at once, access rechecked at sending                                                                   |
| A module's own operation                                                   | A module asks                                                | Ways registered by the module, grouped by forward transaction, refused whole                                                                                          |
| The order form                                                             | Missing Undo on edits is noticed                             | Astra's template-drift and repricing cases, with captured state, through a save that takes a transaction                                                              |
| Recoverable deletes                                                        | Deletion mistakes, or the dialogs become a nuisance          | Designed as a visible trash, not a 30-second hidden state: one transaction to check and hide, a purge that claims what it removes, file cleanup that survives a crash |

The rule for admitting an operation, which I'd put in `docs/agents` so it outlives this review: it
has one door that runs forward and back; a round-trip spec compares business facts; its conflict
check covers what its inverse reads; it sends nothing out, or what it sends is held.

### Position after round 3

- **Recommendation:** On a fresh branch from `develop`, bring over the log-based undo for bulk
  equipment status, bulk assigning, and the order's status for the pairs a round-trip test passes,
  never for a move that mails or leaves a done status. Deletes stay confirmed and form saves get no
  Undo. Rewrite the wiki's undo page to match. Do the check on save separately. Grow by the table
  above, one operation at a time.
- **Do now:**
  - The port, with fresh migrations for the activity columns.
  - One "offered, or why not" function per operation, tested as a table.
  - The reviewed set of `orders.saving` contributors, with a spec that fails on an unlisted one.
  - Conflict checks by what the inverse reads; rows read inside their transaction; one clock for
    the window.
  - The bell hides an undone pair only from those who hadn't seen it; a two-session test.
  - The check on save, on its own branch.
- **Do later, and on what trigger:** as in the table.
- **Don't do:** merge the branch as it is; `undoFields()` on anything that runs hooks; replay of a
  form without captured state; escrow; event sourcing for undo; the catalogue; a row journal.
- **Confidence:** High on the shape and on what's left out. Medium that the slice is worth
  shipping on its own rather than waiting for a second step; a planner saying "I'd never use
  that" would lower it, and it wouldn't change the architecture. Low on any estimate for the
  order form.
- **Agreed:** everything in "the design we now share"; the reviewed set of hooks; the test
  deciding which status pairs; the conflict rule for the status undo; outbox, form undo and
  recoverable deletes as later projects with Astra's acceptance tests; no escrow, no event
  sourcing.
- **Still disputed:**
  - Assignment: whether "hide the undone pair only from those who hadn't seen it" is enough of a
    correction for the engineer. I say yes; Astra hasn't seen the proposal.
  - Possibly the conflict rule for plain field inverses, if Astra wants "any later entry" there
    too. I say the same fields are enough, for want of a counterexample.
- **Converged: yes, except for** the form of the engineer's correction. Astra's "no" after round 2
  was against my round 1 position, which I had already left.

## Round 4

Closing position. I checked Astra's round 3 in the code; everything I could check holds.

### What the evidence settled

**The scheduling counterexample: Astra is right, I concede.** In round 3 I said a later entry on
the same fields is enough for an inverse that runs no hooks, "for want of a counterexample". Astra
gave one. A planner bulk-assigns an order to an engineer; the engineer presses Start. Start
changes the status and leaves the engineer alone (`lifecycle.ts:176-178`: no columns), so no later
entry touches `engineerId`. `orderFieldsUndo` only refuses when `set` isn't allowed
(`order-changes.ts:104-105`), and it is for an order in progress. My rule would take a job away
from the person doing it. Astra's first case (a status set, then planned by a colleague without
the status changing) my round 3 rule already refused, but for a cruder reason.

So the rule, shared now: for orders, status, engineer and appointment are one scheduling decision.
An undo of either operation is refused when a later entry touched any of the three, whoever made
it and whatever the values are now. A later note passes. The status undo is also refused when a
later entry changed a part its hooks read (the lines). A unit's status stands alone.

**The unit form: out.** I suggested it could come along because its save runs no hook. Astra's
objections hold. The form reads its "before" outside the transaction and logs that copy
(`equipment.remote.ts:255-258`, `:276`), the same stale read as the bulk action, and the form's
cross-field checks (`checkUnit()`, `:259`) don't run on the way back. I confirmed both mechanisms;
I didn't trace the warranty example itself. A hook-free form isn't a safe form. Fix the stale read
in that form whether or not it ever gets Undo.

**Assignment: settled, and smaller than either of us had it.** Astra withdrew the extra
notification, on the evidence that the engineer's open page already says the order was taken away
and goes back to the list. Then my bell change isn't needed either, and I withdraw it. The bell
stays as built. Astra's other point is right and I'd missed it: the engineer's eligibility is
checked once before the loop (`order-bulk.remote.ts:41-44`), and belongs in each row's
transaction, on the way there and on the way back.

**Mail in both directions.** Astra is right that a silent forward move can have a reverse that
mails (scheduled to in progress says nothing; back says "planned"). I'd make the rule simpler than
Astra's symmetric check: an order reported from the portal gets no status Undo in the first
release. One condition, easy to say to a user, and it goes when mail can be held.

**A module switched off in between.** The way back would run a different set of hooks and can
leave stock taken. Rare within 30 seconds, cheap to refuse: no undo when the tenant's modules
changed since the entry.

### Where I differ on the attack

Not on substance. Astra says the likeliest disappointment is a feature that's unpredictable to
use; I said the same about a pile of conditions in round 3. Two notes:

- **Mixed batches.** Astra is right that the built offer is all-or-none (`offer.ts:69`): one
  reported order among forty takes Undo from the other 39, while a later conflict skips one row.
  "40 changed, Undo 39" is the right behaviour. It needs one guard: if any single transaction
  logged both an entry with a way and one without, no token at all, so one save is never half
  undone. If that guard isn't in the first release, keep all-or-none and say why there's no Undo.
- **Growth.** Astra's next step, undo on the schedule board that restores engineer, appointment
  and status together, is a better second step than any I listed. It exercises the same
  scheduling decision and is where planners work. I'd put it ahead of mail, modules and forms.

The trade I stated in round 3 stands and Astra's round 3 doesn't contradict it: this design
chooses goals 1 and 2, and buys goal 3 one operation at a time.

### The first release, exactly

A fresh branch from `develop`. From `undo` it takes `activity/{offer,undo}.ts`, the log's undo
columns with new migrations, the `undone` action, the toast, ring and Ctrl/Cmd+Z, the history
badge, the bell's filter, and the specs that still apply. It doesn't take `hidden.ts`,
`defineHiding()`, the purge, the alarm, or the changes to `inTenant()`.

| Operation                                 | In or out | Undo is offered when                                                                                                                                                          | Undo is refused when                                                                                                                         |
| ----------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Order status, list cell and bulk          | In        | The order wasn't reported from the portal; the status it had wasn't a done one; the pair passed the round-trip test; every `orders.saving` contributor is in the reviewed set | A later entry touched status, engineer or appointment, or a line; the tenant's modules changed; the lifecycle or a hook refuses the way back |
| Bulk assigning                            | In        | The row's own transaction found the engineer eligible                                                                                                                         | A later entry touched status, engineer or appointment; the previous engineer can't be assigned now                                           |
| Bulk equipment status                     | In        | The row was read in its own transaction                                                                                                                                       | A later entry changed the status                                                                                                             |
| Deleting an order or a unit               | Out       | Confirmation dialog, as on `develop`                                                                                                                                          |                                                                                                                                              |
| The order's edit form                     | Out       |                                                                                                                                                                               |                                                                                                                                              |
| The unit's edit form                      | Out       |                                                                                                                                                                               |                                                                                                                                              |
| Planning on the schedule board            | Out, next |                                                                                                                                                                               |                                                                                                                                              |
| Creates, modules' operations, the portals | Out       |                                                                                                                                                                               |                                                                                                                                              |

For all three: your own changes only, in your tenant, within the window counted from one clock; a
bulk undo skips a refused row with its reason; the change and its undo both stay in the history.
With it: the wiki's undo page and its Dutch twin rewritten to this scope, and one rule in
`docs/agents` for admitting an operation later (one door forward and back, a round-trip spec on
business facts, a conflict check on what the inverse depends on, nothing sent out or what's sent
is held).

Separately, not part of undo: the check on save, and the stale "before" in the unit form.

### Position after round 4

- **Recommendation:** Build the first release in the table above on a fresh branch from `develop`,
  and retire the `undo` branch once its reusable parts are carried over. Don't merge the branch,
  don't build escrow, and don't start event sourcing for undo. Grow by one operation at a time,
  the schedule board first. Do the check on save on its own.
- **Do now:** the port; the three operations with their conditions; row reads and eligibility
  inside each transaction; the scheduling conflict rule; the reviewed hook set with a spec that
  fails on an unlisted contributor; the round-trip test per status pair; the two dispatch races,
  the module toggle and a mixed batch as specs; the wiki page.
- **Do later, and on what trigger:**
  - Undo on the schedule board: when the first release is in use.
  - Held mail, then Undo for reported orders: the first mistaken cancellation of one.
  - A module's own operation: when a module asks.
  - The order form, with captured state: when the missing Undo on edits is noticed.
  - Recoverable deletes, as a visible trash: on evidence of costly deletion mistakes.
  - Edit locks: after refused saves have been counted.
- **Don't do:** merge `undo` as it is; hidden deletes as built; `undoFields()` on a form; infer
  safety from a matching value, a complete log or a hook-free save; escrow; event sourcing for
  undo; a catalogue; a row journal.
- **Confidence:** High on the scope, the exclusions and the conflict rule. Medium on whether the
  first release alone will feel like enough, which doesn't change what to build first. What would
  change the scope: planners saying Undo should override later dispatch (Astra's two cases), a
  status pair failing the round trip, or mixed batches turning out to be the common case.
- **Agreed:** everything in the table and the lists above; plans B and C out for this wish; plan A
  as the source of later steps (grouping by forward transaction, modules' ways, the outbox), each
  on its trigger; the check on save as separate work.
- **Still disputed:** nothing of substance. Open as design choices, not disagreements: whether a
  mixed batch shows "Undo 39" in the first release or stays all-or-none with a reason, and whether
  reported orders are excluded outright (mine) or only when either direction would mail (Astra's).
- **Converged: yes.**
