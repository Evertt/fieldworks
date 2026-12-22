# Reversibility: what a change can be taken back by

Plan of 4 November 2026, from an idea of Evert's: every part of the app that changes something
registers what it can change and whether that can be reversed, outside effects such as mail too, so
undo gets cleaner and more powerful. Design only, not grilled yet: nothing here is built. Line
numbers are from the `undo` branch at `4c7e3bd5`, and it builds on [undo.md](undo.md).

## In short

Build the idea as four additions to what undo already has, not as a new system:

1. **Modules register their ways back**, and a record's entries are undone together. This is what
   makes undo reach further today.
2. **A catalogue of changes** says how far each can be taken back, readable in the browser, so Undo
   or a confirmation dialog is declared in one place.
3. **A check on save** refuses an edit form whose record changed while it was open, so two planners
   can't overwrite each other. Added on 12 November 2026, from
   [reversibility-escrow.md](reversibility-escrow.md).
4. **An outbox** holds outside effects until the window has passed, so a change that sends something
   can still be undone. Built when the first change needs it, not before.

Registering every one of the app's mutations up front is left out: most gain nothing from it. So are
edit locks and escrow (see "Not this").

## What exists

| Part of the idea                 | What's there                                                                                                                                   |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| A record of what changed         | The activity log: every mutation logs its fields before and after (`recordActivity()`, `src/lib/server/activity/log.ts:129`)                   |
| A central list of ways back      | `coreUndoTypes` (`src/lib/server/activity/core-undo.ts:29`), with each way next to the change it undoes; core only                             |
| Knowing whether undo is possible | At run time: `undoable()` answers a token only if every committed entry has a way (`src/lib/server/activity/offer.ts:65`)                      |
| Effects that wait out the window | Deletes only: hidden, then purged by `runLater()` (`src/lib/server/jobs/later-run.ts:42`)                                                      |
| Undo or a confirmation dialog    | By hand per place: `DeleteDialog`'s `undoable` prop on two pages (`src/lib/components/form/delete-dialog.svelte`), the bulk actions' own lists |
| Someone else changed this record | A notice with a reload button (`src/lib/components/activity/changed-elsewhere.svelte`), on record pages and the four edit pages                |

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

## Design

### How far a change can be taken back

| Kind         | Means                                                               | Example                                      | The user gets            |
| ------------ | ------------------------------------------------------------------- | -------------------------------------------- | ------------------------ |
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
	deleted: { back: "held", way: "order.deleted" },
});
```

- `defineUndo()` and `defineHiding()` take a catalogue entry instead of a string, so a way's name
  has one home and can't be misspelled.
- `DeleteDialog`'s `undoable` takes an entry that must be `held`, which types can check. The bulk
  actions' `undoUpdates` follow the same way.
- A server spec checks both directions: each entry that promises Undo has a way (and a `held` delete
  a hiding), and each way has an entry.
- **It's opt-in, like undo.** A change that isn't listed has no Undo and keeps its dialog. Nothing
  has to list the rest of the 160 or so calls to `recordActivity()`.
- The declaration promises what's possible, and the token still decides for each change. An order
  edit that changed its status is declared undoable in its fields, and answers no token.
- The wiki's "what you can undo" table can then read from the catalogue, like the wiki's other
  widgets fed by the code's data.

### A check on save

An edit form's save is refused when its record changed after the form loaded. The log's ids serve as
the version: they only grow, and a change that alters nothing logs nothing (`recordActivity()`,
`log.ts:141`). No schema change.

- **What the form holds.** The id of the record's newest entry, as subject or parent, from when it
  loaded: a hidden field `seen`, 0 for a record with no entries. The page reads it before it reads
  the record, so it's never newer than the values shown. At worst that refuses a save it could have
  let through.
- **The check.** One helper, `unchangedSince(tx, subject, seen)`, called first in the save's
  transaction on the four pages that show `ChangedElsewhere` (customers, engineers, orders,
  equipment; for orders in `saveOrder()`, `src/lib/orders/order.remote.ts:195`). It looks for an
  entry of the record, as subject or parent, with a higher id. Writes are serialised on both
  runtimes, so nothing slips in between the check and the save.
- **A part counts.** An entry whose parent is the record refuses the save too: the order's form
  saves its lines and units, so a line someone else changed would be overwritten.
- **Your own change counts.** A status set from the list in another tab would be overwritten as
  well, since the form sends every field. The refusal then says "You changed it since".
- **The refusal** uses `changedSince()`'s words ("Changed by Jan de Boer since") and leaves the form
  as typed. `ChangedElsewhere` offers the reload, which starts the form afresh, as now. For the
  user's own change the notice doesn't show, so the refusal carries the reload itself.
- **A new record** has nothing to compare, and the portals' forms aren't checked: they change parts,
  not the record's own form.
- **Modules' edit pages** can follow with the same helper.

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
  change offers no Undo. This is where the registry's "internal or external" shows.
- **Language is fixed when it's held.** The run is the system's, in the fallback language (undo.md,
  "As built"), so a payload holds its rendered text, or the locale for a handler that renders later.
- **Delivery is at least once.** A crash between sending and marking it sent can send twice. Failures
  retry a few times with a growing delay, then go to the error log.

The three `sendMail()` callers stay as they are: invitations come from better-auth's callback,
reminders from the daily job, bug reports from an upload. None can be undone, so moving them buys
only retries.

## Not this

- **Every mutation registered up front.** Saved views and settings gain nothing from it, and a list
  of 160 declarations drifts. If the map should become complete later, a guard spec can require an
  entry per subject type and action, as access rules have one per type.
- **Declarations in place of the run-time check.** What the change really logged stays the truth; a
  declaration only tells the interface what to expect.
- **Event sourcing, or a command object per mutation.** Both give undo by construction, at the price
  of rewriting how every change is written. The log and the ways already do the part we need, and
  reversal needs its conflict checks either way ("Changed by Anna since").
- **Edit locks and escrow.** [reversibility-escrow.md](reversibility-escrow.md) adds both. The check
  on save already prevents the lost work; a lock only moves the refusal to before the typing, and can
  follow if refusals at save prove annoying. Escrow makes every status from the list reach colleagues
  30 seconds late, to hide a rare slip, and adds a second place where a change lives.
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
5. **The check on save.** `unchangedSince()`, the `seen` field in the four edit forms, the refusal
   with its reload.
6. **The outbox**, with the first change that sends something, and in that change's branch. Not before:
   a table and a run with no user would be untested in practice and easy to get wrong.

Steps 1 and 2 are worth doing on their own, and so is step 5, which depends on nothing here. Step 4
doesn't depend on the others, and step 6 depends only on the window and the run that exist.

## Tests

- Server specs of the undo: a refusal in a module's way leaves the order as it was changed, not half
  put back; a bulk undo skips one record and puts back the others; a module that's off refuses its
  entries; South can't undo North's module entry, also with a tampered token.
- Materials: undoing an edit restores the line at its quoted price and returns the stock; a shortage
  refuses it; a change to the same material on another order doesn't.
- The catalogue spec, in both directions.
- The check on save: someone else's entry refuses it, naming them, also one on a part of the record;
  your own from elsewhere refuses it too; a save with nothing changed since goes through, and so does
  the next save of the same form after a reload; South's `seen` can't pass North's record.
- The outbox: nothing is sent within the window; undo cancels; a rolled-back change holds nothing; a
  bulk undo with a skip sends only that record's; `atOnce` offers no token; a restart catches up; a
  failure retries. In workerd too (`pnpm dev:cloudflare`), as with the purge.
- E2e: change a classification on an order's form, press Undo, see it back. Two planners on one
  order's form: the second's save is refused with the first's name, and goes through after a reload.

## Open questions

1. **Is opt-in enough?** The idea was that everything registers. Recommended: opt-in now, with the
   guard spec above as a later step if the complete map proves useful.
2. **When does the outbox come?** Recommended: with the service report or the first webhook.
3. **Is a change with an `atOnce` effect really without Undo?** Recommended: yes. The alternative is
   undoing what can be undone and saying what was already sent, which is harder to explain in a toast.
4. **Do compensating steps get a place in the interface?** For example, a refused undo on an invoiced
   order that links to its credit note. Recommended: not in this plan.
5. **Does every part's change refuse the form's save?** An engineer's note is logged against the
   order, but the form doesn't save notes, so nothing would be overwritten. Recommended: yes at
   first, as one rule is easier to explain; narrow it to the parts a form saves if it refuses too
   often.
6. **Does a refused save offer "Save anyway"?** It would keep what was typed, at the price of the
   overwrite the check exists to prevent. Recommended: no.
