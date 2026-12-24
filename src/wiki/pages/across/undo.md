---
title: Undo
summary: What you can undo in the office and for how long, why some changes are final, and how a deleted record comes back.
section: across
order: 2.5
status: built
covers: []
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
	import UndoPlayground from "#wiki/widgets/undo/undo-playground.svelte";
	import UndoTimeline from "#wiki/widgets/undo/undo-timeline.svelte";
</script>

A slip is easy to make: the wrong status picked in a list, a card dropped on the wrong day, forty
orders given to the wrong engineer. In the office such a change is made at once, and its toast
offers **Undo** for up to 30 seconds. A ring on the button runs down with the time that's left.

## What you can undo

| You…                                                                                               | Undo puts back                                                   |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| change an order's status in the list, one or many at once                                          | the status, the completion date, and the stock that goes with it |
| assign orders to an engineer, or to nobody, from the list                                          | the engineer each order had                                      |
| plan or move an order on the [schedule](/wiki/modules/schedule)                                    | its engineer, date, time and status, also if it had no date      |
| change the status of units from the list                                                           | the status each unit had                                         |
| delete an order or a unit                                                                          | the record, with what was deleted along with it                  |
| delete a customer, an engineer, a service contract, a material, or a category of units or the shop | the record, with what was deleted along with it                  |

Deleting one order or one unit on its own page asks nothing first, since you can undo it. Deleting
from a list still asks, and so does deleting a customer or any of the others in the last row.

## How to undo

- **Press Undo in the toast**, or press **Ctrl+Z** (**⌘Z** on a Mac). The keys undo your newest
  change that can still be undone, unless you're in a field: there they undo your typing.
- **Closing the toast only hides it.** Ctrl+Z still works until the time is up.
- **You can go on working.** The offer stays when you open another page, and after a reload the
  office shows it again for the time that's left.
- **One press undoes a bulk action.** Records that can't be put back are skipped.
- **There's no redo.** Undone is undone; make the change again if you want it after all.

Try it on a made-up order. Give it a status and undo it, let your colleague change it in between, or
make it an order that the customer reported.

<UndoPlayground />

## What you can't undo

Some changes are final from the start. If you change many records at once, Undo covers those it can,
and the toast says how many that is and why the others can't be undone.

- **A new status, date or time for an order that a customer reported.** The customer can be mailed
  about these, so the app treats them as final. Giving the order to another engineer can be undone,
  as long as its status, date and time stay the same.
- **What you save in a record's form**: a new record, or an edit of one. Edit it again instead.
- **Accepting or rejecting a customer's report, and invoicing.**
- **Deleting a part of a record**, such as a site, a document or a photo.
- **What engineers and customers do in their portals.**
- **A change that caused another one.** If more was logged than the change itself, Undo isn't
  offered, since it would put back only half.

A bulk change on a very busy server can miss its Undo too: if it waits more than 30 seconds before
it starts, the time is up when its toast appears.

## When Undo is refused

Undo never overwrites a newer change. If it can't put a record back, it leaves the record as it is.
The toast says why, or only that the change can't be undone. In a bulk undo that record is skipped,
and the others are put back.

- **Someone changed the record since**, even in another field: "Changed by Anouk de Vries since".
  That can be you. Then undo your newer change first, and the older one after it. On an order, a
  change to its time entries, lines or checklists counts too, but a note or a photo doesn't.
- **Something it needs is gone**: the engineer is no longer active, or the stock the order held was
  used elsewhere.
- **A deleted record has no place to return to**: the customer it belonged to was deleted as well,
  or another unit got its serial number, or another category its name.
- **Other modules are on than when you made the change**, or you may no longer change the record.
- **The time is up**, or it isn't your change. You can only undo your own.

A draft invoice doesn't stop you. If a colleague has put your completed order on a draft, you can
still undo "completed". Sending that invoice is then refused, naming the order.

## Recently deleted

Open **Organization settings → Recently deleted**. Owners and admins have 30 days from deletion
to restore orders, units, customers, engineers, contracts, materials, unit categories and shop
categories, including those a colleague deleted. Sites, documents and photos deleted on their own
aren't listed. If a module is off, its records are hidden until you turn it back on. A planner
doesn't have this page.

Search by name or filter by kind. You see when each record was deleted, who deleted it (if known)
and how long you have to restore it. Choose **Restore** on one record or tick several and restore
them together. There's no confirmation. If one record comes back, the toast links to it.

In the first 30 seconds you can use this page or **Undo**. Once you use one, the other expires.

An order keeps its number, lines, notes, photos and sign-off. A unit keeps its documents and the
QR code on its label. A customer comes back with its sites. Contacts who still have an account
can use the portal again.

**If a record can't come back**, you see why. The others you ticked can still come back.

- Was the unit's customer or the order's engineer deleted too? Restore the customer or engineer
  first, or tick both records. If the customer is gone for good, or the unit's site has been
  deleted since, the unit can't come back.
- Another unit may have taken the serial number, there may be too little stock for the order,
  or another contract may cover the unit for overlapping dates. **Undo** checks these too.
- Occasionally an app update makes an old record impossible to restore.

**If something is missing**, a warning names the record that came back incomplete. A contract,
for example, comes back without a unit that's gone for good or now belongs to another customer.
**Undo** refuses the whole contract in that case. If the engineer is gone for good, either
method brings the order back unassigned.

**Delete for good** asks you to confirm. After that nobody can restore the record. After 30 days
the app deletes it for good automatically. In either case the photos and documents are deleted
within two days.

Deleting a customer for good doesn't include their orders and units that were deleted earlier.
Those are separate records in this list, which go by themselves after their own 30 days, or sooner
if you delete them for good first. The activity log keeps its entries, also the contact details in
them.

Customer service can also restore records or delete them for good. They must give a reason.
Your organization's log shows who did it and why.

## What others see

A change is real at once, for everyone, and so is its undo. The record's history keeps both: the
change marked "Undone", and the undo after it. A notification about a change that was undone leaves
the bell.

An open list follows changes to its own kind of record. Other figures may need the page to be opened
again, such as the stock in the list of materials after you undo a change to an order.

<TryIt as="planner" />

<HowItWorks />

**An operation per change.** Each change that can be undone is an operation, made with
`defineOperation()`: a name, an `apply` and an `undo`. `apply` makes the change through the same
code as every other caller, and answers the state to go back to, or why the change is final. The
list of them is in <SourceLink path="src/lib/server/undo/operations.ts" line={5}>operations</SourceLink>.

**Running one.** `runOperation()` runs `apply` in a transaction. If the user can undo the change,
`undo_step` holds the operation's name, the previous state and the log entry. The steps of a bulk
action share a random token. Extra log entries rule out an offer, but a deleted record is still
kept for 30 days. See <SourceLink path="src/lib/server/undo/run.ts" line={95}>runOperation</SourceLink>.

**The toast.** The server's offer ends 30 seconds after the change was made, or after the bulk action
finished. The browser counts from when it sent the request, so time spent waiting to start or on the
way comes off it. The office shell asks for the open offers when it loads, which is how one survives
a reload. See <SourceLink path="src/lib/components/undo/undo-toast.ts" line={240}>toastChange</SourceLink>
and <SourceLink path="src/routes/(app)/undo.remote.ts" line={53}>getOpenOffers</SourceLink>.

**Undoing.** The command `undo` hands the token to `undoToken()`, which puts the steps back newest
first, each in a transaction of its own. A step is only for the user who made it, in their tenant,
with the same modules on, and while they may still change that kind of record. The change's entry
must still be the record's newest, leaving out what was undone. Then the operation's `undo` runs,
the entry is marked with `undoneAt`, and an `undone` entry is logged. See <SourceLink path="src/lib/server/undo/undo.ts" line={63}>undoToken</SourceLink>
and <SourceLink path="src/lib/server/activity/version.ts" line={165}>newestEntry</SourceLink>.

**Orders.** Status, engineer and appointment go back together, through `restoreDecision()`. It mails
nobody. See <SourceLink path="src/lib/orders/server/operations.ts" line={46}>orderStatus</SourceLink>
and <SourceLink path="src/lib/orders/server/lifecycle.ts" line={120}>restoreDecision</SourceLink>.

**Deletes are real.** The rows go at once, so no query has to leave out hidden ones. Just before
that, in the same transaction, `captureRows()` follows the foreign keys and copies to `deletion_row`
whatever is about to go or to lose a reference, in the modules' tables too. Undo inserts the rows
again with the ids they had, and links the records that stayed to them again, unless they have
another link by now. An order gives its stock back before the copy is made, so its earlier stock
movements stay without it. A removal made with `defineRemoval()` gets this by itself. See <SourceLink path="src/lib/server/undo/rows.ts" line={122}>captureRows</SourceLink>
and <SourceLink path="src/lib/server/records.ts" line={208}>defineRemoval</SourceLink>.

**Restoring.** At deletion time `deletion` records the operation and its deadline `keptUntil`.
The page uses `forManagers`. Both <SourceLink path="src/lib/server/undo/restore.ts" line={138}>restoreDeletion</SourceLink>
and <SourceLink path="src/lib/server/undo/restore.ts" line={168}>eraseDeletion</SourceLink>
consume the kept copy and its Undo step. Each record gets its own transaction. A refusal rolls
it back, leaving the copy in place.
Customer service runs the same actions in the chosen tenant with the required reason as `note`.

**Two deletions.** The database clears some links when their target is deleted (`set null`).
One example is a maintenance plan's link to its last order. If both records are deleted,
<SourceLink path="src/lib/server/undo/rows.ts" line={345}>restoreRows</SourceLink>
can restore them in either order. It keeps the link with the deleted order. When the order returns,
the plan gets its link back. If the plan has since been deleted again, the link goes into its
kept copy. A newer link stays in place. For other links, restore the target first. For example,
the engineer must come back before the order.

**Checking before commit.** Undo also calls
<SourceLink path="src/lib/server/undo/restore.ts" line={53}>putBack</SourceLink>.
Once the rows are back, enabled modules can still veto the transaction through
<SourceLink path="src/lib/undo/extensions.ts" line={24}>restoring</SourceLink>.
This runs the forms' checks for overlapping contracts and duplicate material names.

Slide the moment an undo arrives, counted from when the change was made, to see what the server does
with it.

<UndoTimeline />

**Cleaning up.** Expired steps and copies are deleted by the next change that can be undone, or by the
daily run. That run also sweeps the files: it deletes those older than a day that neither a row nor
a kept copy points to. See <SourceLink path="src/lib/server/undo/rows.ts" line={398}>deleteOldDeletions</SourceLink>
and <SourceLink path="src/lib/server/files/stored.ts" line={133}>sweepFiles</SourceLink>.

**Live pages.** Undo, restore and permanent deletion all go out on the
[feed](/wiki/across/live-updates). A list listens for its own type of record, the schedule for those
it shows, and the dashboard's own figures for all. A page that reads its records once, such as a
form with customers to choose from, has them again when it's reopened. The bell leaves out entries
that were undone.

<DocsPointer doc="docs/agents/kit.md" section="Server code" />
