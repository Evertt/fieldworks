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
  change to its lines or its checklists counts too, but a note or a photo doesn't.
- **Something it needs is gone**: the engineer is no longer active, or the stock the order held was
  used elsewhere.
- **A deleted record has no place to return to**: the customer it belonged to was deleted as well,
  or another unit got its serial number, or another category its name.
- **Other modules are on than when you made the change**, or you may no longer change the record.
- **The time is up**, or it isn't your change. You can only undo your own.

A draft invoice doesn't stop you. If a colleague has put your completed order on a draft, you can
still undo "completed". Sending that invoice is then refused, naming the order.

## When a deleted record comes back

It's the same record, not a copy of it: an order keeps its number, its lines, notes, photos and
sign-off, a unit keeps its documents and the QR code on its label, and a customer its sites and its
contacts' portal access. What the modules deleted along with it returns too. An order that held
stock takes it again; if there's too little left, the undo is refused. A record that stayed keeps a
newer link: a dock that was given another door meanwhile keeps that door.

What only a form checks isn't checked again. Say you delete a service contract, make a new one for
the same unit with overlapping dates, and then undo: both contracts cover that unit, which the form
would have refused. Correct one of them by hand.

You stay on the page you're on. If one record came back, the toast has a link to where you find it.

The files of a deleted record, its photos and documents, aren't erased at once: that's how they can
come back. Once the record can't return any more, the daily clean-up deletes them, usually the next
time it runs. A file less than a day old waits for the run after that.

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

**Running one.** `runOperation()` runs `apply` in a transaction and stores an `undo_step` with it:
the operation's name, the state, and the log entry the change made. It answers an offer with a
random token; a bulk action's steps share one. If the log got any entry besides the change's own, no
step is stored and the change is final. See <SourceLink path="src/lib/server/undo/run.ts" line={95}>runOperation</SourceLink>.

**The toast.** The server's offer ends 30 seconds after the change was made, or after the bulk action
finished. The browser counts from when it sent the request, so time spent waiting to start or on the
way comes off it. The office shell asks for the open offers when it loads, which is how one survives
a reload. See <SourceLink path="src/lib/components/undo/undo-toast.ts" line={240}>toastChange</SourceLink>
and <SourceLink path="src/routes/(app)/undo.remote.ts" line={53}>getOpenOffers</SourceLink>.

**Undoing.** The command `undo` hands the token to `undoToken()`, which puts the steps back newest
first, each in a transaction of its own. A step is only for the user who made it, in their tenant,
with the same modules on, and while they may still change that kind of record. The change's entry
must still be the record's newest, leaving out what was undone. Then the operation's `undo` runs,
the entry is marked with `undoneAt`, and an `undone` entry is logged. See <SourceLink path="src/lib/server/undo/undo.ts" line={59}>undoToken</SourceLink>
and <SourceLink path="src/lib/server/activity/version.ts" line={152}>newestEntry</SourceLink>.

**Orders.** Status, engineer and appointment go back together, through `restoreDecision()`. It mails
nobody. See <SourceLink path="src/lib/orders/server/operations.ts" line={45}>orderStatus</SourceLink>
and <SourceLink path="src/lib/orders/server/lifecycle.ts" line={108}>restoreDecision</SourceLink>.

**Deletes are real.** The rows go at once, so no query has to leave out hidden ones. Just before
that, in the same transaction, `captureRows()` follows the foreign keys and copies to `deletion_row`
whatever is about to go or to lose a reference, in the modules' tables too. Undo inserts the rows
again with the ids they had, and links the records that stayed to them again, unless they have
another link by now. An order gives its stock back before the copy is made, so its earlier stock
movements stay without it. A removal made with `defineRemoval()` gets this by itself. See <SourceLink path="src/lib/server/undo/rows.ts" line={115}>captureRows</SourceLink>
and <SourceLink path="src/lib/server/records.ts" line={202}>defineRemoval</SourceLink>.

Slide the moment an undo arrives, counted from when the change was made, to see what the server does
with it.

<UndoTimeline />

**Cleaning up.** Old steps and copies are deleted by the next change that can be undone, or by the
daily run. That run also sweeps the files: it deletes those older than a day that neither a row nor
a kept copy points to. See <SourceLink path="src/lib/server/undo/rows.ts" line={322}>deleteOldDeletions</SourceLink>
and <SourceLink path="src/lib/server/files/stored.ts" line={133}>sweepFiles</SourceLink>.

**Live pages.** An undo is logged like any change, so it goes out on the
[feed](/wiki/across/live-updates). A list listens for its own type of record, the schedule for those
it shows, and the dashboard's own figures for all. A page that reads its records once, such as a
form with customers to choose from, has them again when it's reopened. The bell leaves out entries
that were undone.

<DocsPointer doc="docs/agents/kit.md" section="Server code" />
