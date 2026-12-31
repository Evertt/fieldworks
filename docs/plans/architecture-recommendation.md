# What to do after the architecture reviews: five steps

26 December 2026. Claude and Astra each reviewed the whole codebase and agreed on seven refactors. Two fresh skeptics
(Opus and Astra) then asked of each one whether it's worth the trouble. Their
answer: do the fixes and a few small pieces, and none of the seven as a project now. Claude and Astra both came round to
that. This plan replaces the seven ideas, which are in git at `6b55607a`. The full
review, the skeptics' reports and Astra's own recommendation are in git history too (`docs/reviews/2026-12-26-architecture/`,
before 31 December 2026). This is the list to work from.

**In short: Fieldworks doesn't need a large refactoring.** It needs to be safe to move companies to, and then a real
company to learn from.

**Not decided yet: whether companies move one by one or all on one day.** One by one is more likely, so the plan assumes
that, and says what changes otherwise. Steps 1 to 3 are the same either way.

Codes such as H1 are the bugs in [the table below](#the-bugs-that-were-found). Steps 2 and 3 are built (30
December); steps 1, 4 and 5 are not. "Reproduced" means that a test made it happen; the rest was found by reading the code.

## Step 1. Before data moves again: a way back · open

**A restore procedure, tried once on staging.** The app's README counts on Cloudflare's 30 days of history, but no code
or document says how to use it (H16). All companies share one database, so a restore takes everyone back, and it
doesn't bring back files.
_Done when_ staging went back to an earlier moment and forward again, and the steps are written down.

## Step 2. Three fixes that can't wait · done

1. **A copied database remembers its highest numbers.** Now it forgets them, so a new order can get the internal id of a
   deleted one, and with it that order's history. Reproduced. This must be in before the next import.
2. **An open screen ends when the permission ends.** Someone removed from a company keeps seeing which records change, by
   whom, and counts, until their tab closes. Reproduced. Drop their streams, let them ask for access again, and limit how
   long a stream lives. With it: the office's browser forgets an answer that the server now refuses.
3. **Undoing an invoice is not finishing a job** (H1). Voiding one sets off "Completed" automations again, which can mail
   the customer. Several places each work out for themselves whether an order is newly done, and automations got it wrong.
   Give them one shared function, and put the name of the step (`complete`, `uninvoice`, …) in the change that modules
   already receive.

   With it, before anyone uses Partners: **a partner's evidence is taken after every module has saved its part.** The
   partner keeps the first copy of the parts for good, and today that copy is complete only because "materials" comes
   before "partners" in the alphabet. All these saves go through one function (`saveOrderParts()`), so it takes a second
   hook after the first, in the same transaction.
   _Done when_ completing, invoicing and voiding a job gives one "Completed", and a partner gets the final parts whatever
   the order of the modules. Stop there: the rest of how orders change stays as it is.

## Step 3. Two small guards · done

1. **A query without a tenant is noticed.** Every statement already passes one function (`parameterCheck` in
   `src/lib/server/db/index.ts`). Let it refuse, in tests and development, a statement on a tenant's table that names no
   tenant, and log it on staging and production. A short list names the exceptions. In the skeptic's trial, the server
   tests noticed 4 of 18 removed checks, and this rule noticed 14.
2. **A form may only replace what it loaded and let you edit.** The order form keeps this rule (`refuseOtherParts()`). Two
   others don't:
   - a component loses its checklist points when they failed to load (H14);
   - a parts-shop product loses them when Checklists is off, or when the points belong to a retired template.

   One shared way to do it, used by all three, with a test for each case.

## Step 4. One company goes first · open

Pick one, ideally one that plans engineers: in 15 days of My24Service logs, three did. Let it try Fieldworks on staging
first. That has the real data, and its mail goes to Evert, so no customer hears of it. Nothing done there is kept. Walk
through one imported job with its planner, an engineer and whoever bills.

**Before the trial**, because it would trip over these:

- the customers', engineers' and equipment lists notice orders changing (H11). That's four places: the planner's phone
  shows the customers too, and forgot the same. Put what refreshes such a list beside its query, so that every page that
  shows it gets it. Other lists follow when someone changes them; stop if that leaves two lists of types to keep;
- a colleague's checklist is recorded as theirs, not the lead engineer's (H10);
- an engineer who records only travel doesn't silently turn typed hours into zero (built since).

**Before it moves for real:**

- **the next company can be added to a database in use.** The documented transfer replaces the whole database
  ([import.md](my24service/import.md), section 4), so moving the second company would wipe the first one's
  work. Rehearse it: change something for company one, add company two, and check that the change, its history and its
  files are still there. Only if everyone moves on one day is this not needed, so that has to be decided by now;
- **finished work keeps its rates**, if you decide so. On completion, store the hourly rate, the service charges and the
  contract's level that applied. The price uses them when they're there. Older orders have none and work as today, so
  nothing has to be migrated, and no rates are made up for imported orders. This can't wait for billing: by then the rates
  of the day may have changed;
- an interrupted invitation can be repaired, by hand if need be (H12);
- times in mail are Dutch times (H3): Amsterdam for everyone for now, a setting when the first company elsewhere comes;
- what isn't fixed is off: go through "What waits" below and the missing parts in
  [parity.md](my24service/parity.md), such as a real Android phone, and settle what this
  company gets switched on;
- the move is rehearsed with a fresh export and the server's complete folder of files, and timed: the company can't work in
  My24Service meanwhile. Agree until when it can go back; what it did in Fieldworks by then would have to be typed over.

What this company runs into decides what comes next.

## Step 5. Before that company bills · open

1. **A job that My24Service already billed isn't offered again.** The import leaves definitive invoices in the archive, and
   their orders arrive as "completed". A new invoice starts with all of a customer's completed orders ticked that aren't on
   an invoice in Fieldworks, so also those. The billing start date, which [import.md](my24service/import.md)
   advises against this, covers only other items, such as contract fees. Mark those orders as billed on import, or let the
   start date cover orders too, and correct that advice.
   _Done when_ an imported order with a definitive invoice can't be put on a new one by accident, and the open orders were
   compared with the old ledger.
2. **An invoice is issued and mailed as shown** (H9). The confirmation carries the version and the recipient that were on
   the screen, as quotations already do.

**If everyone moves on one day**, all of steps 4 and 5 is due before that day, for every company at once, and the trial on
staging is the only chance to learn from real use first.

## What only you can decide

| Decision                                                                                       | Needed for                         |
| ---------------------------------------------------------------------------------------------- | ---------------------------------- |
| Do companies move one by one (more likely), or all on one day?                                 | step 4, before the first one moves |
| Which company goes first?                                                                      | step 4, before the trial           |
| Are typed hours an estimate, or an agreement?                                                  | step 4, before the trial           |
| Does finished work keep the rates of the day it was done? Claude and Astra would               | step 4, before the first one moves |
| Is a quotation's discount a promise about the invoice? Now the order gets the full prices (H5) | step 5                             |

## What waits, and for what

- **A visit as a person and a period.** Until the old data shows how many coming jobs need it (the importer already reports
  individual schedules and collapsed assignments), or a planner asks for it more than once. Count it per company before you
  choose the first one.
- **The tenant added by the database layer.** Until the guard catches real mistakes more than once or twice, or its
  exceptions keep growing. An experiment showed that it can be done, not that it's
  better than today's checks.
- **`db` inside a transaction being that transaction, on Node too.** Until someone works in that code. Production already
  does this; it would make tests behave the same.
- **More of "an order says what happened to it"** than step 2. Until another listener gets it wrong.
- **A test that compares a list's subscriptions with what it reads.** Until the guard of step 3 is in: it sees the same
  statements. Try it then, and stop if it gives many false alarms.
- **A record of each attempt to send a document.** Until a company places orders with suppliers by mail alone, or the
  first "we never got it".
- **Automatic planning and its repeated orders** (H2). Until someone wants it. Keep it off until it's fixed.
- **Stock kept for an order that was cancelled while Materials was off.** Until someone switches Materials on again.
- **The parts shop offering stock that is in vans** (H15). Until a company uses the shop.
- **Undo that is offered and then refused** (H7), and **the work order check that keeps an old judgement.** Until someone is
  bothered by it.
- **A site's report about what happened there, or about its units now.** Until a customer asks which it is.

**Not at all:** one definition per record type as a project (it saves about 5 to 7 of the 42 to 60 files that a new type
touches), Undo everywhere from recorded rows, event sourcing, one rule engine.

## Where the reviewers still differ

- **A query without a tenant.** Astra would try a warning first. Claude would let tests fail on it, as step 3 says, because
  a warning is easily ignored.
- **Orders and lists.** The Opus skeptic would do less than steps 2 and 4: a test for the partner's parts, and only the
  missing types in the lists. Claude thought so too, until it turned out how small Astra's versions are.

## Known limits

- "It never hurt" rests on commit messages, and what companies use rests on two weeks in September.
- The guard was tried on a third of the server tests, and with 18 removed checks. It only sees statements that run.
- Nobody counted split assignments in the real data yet. That count could move visits forward.

## The questions for the owner from the full review

Besides the decisions above, which come first:

1. May "Scheduled" without a day disappear as a status?
2. Is the transport module a demo or a product?
3. Is condition sold separately from checklists?
4. Should an issued invoice keep the names and address it was issued with? The wiki now says to keep the PDF; worth asking
   the accountant.
5. Where is Undo offered, once it can be everywhere? See [undo.md](undo.md).

## The bugs that were found

As of 26 December 2026, by reading the code; ✔ means that a second reviewer followed it too. Paths start in `src/modules/`,
or `src/lib/` for `orders/`. Check the code before you start on one.

**Fixed since:** H1 and H14. **Seen again in the code on 31 December:** H10 and H11. The others weren't checked again.

| #   | Bug                                                                                                                                                                                                                                                                                        | Where                                                                            |     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- | --- |
| H1  | **Voiding a sent invoice sets off "Completed" automations again**, mail to the customer included                                                                                                                                                                                           | `orders/server/lifecycle.ts` `moveInvoiced()` → `automations/server/index.ts:37` | ✔   |
| H2  | **Automatic planning of critical units can make a new order every day**: an expired inspection leads to a _maintenance_ order, whose completion sets no validity. Only with automatic planning on (off by default)                                                                         | `condition/server/automatic.ts:138`, `checklists/server/field.ts:178`            | ✔   |
| H3  | **Automation mail tells times in UTC in production**: 09:00 reads 07:00 in summer. CI sets `TZ=Europe/Amsterdam` and no test looks at the time in the mail                                                                                                                                 | `automations/server/engine.ts:167`, `mail.ts:75`                                 | ✔   |
| H4  | A quotation closes at midnight UTC, one or two hours after the Dutch day it was valid until. _Corrected:_ too late only if the Dutch day was meant                                                                                                                                         | `quotations/server/offers.ts:37,47`                                              | ✔   |
| H5  | A quotation's discount doesn't reach the order's parts. _Corrected:_ a test expects the full price and the docs keep an offer and its bill apart, so it's a question for the owner, not a bug                                                                                              | `quotations/server/offers.ts:40,312`                                             | ✔   |
| H6  | A stock count books parts twice when parts for planned jobs still lie on the shelf and are counted along. _Corrected:_ it's right if they were set aside; nothing tells the counter which is meant                                                                                         | `materials/detail/stock.remote.ts:46`                                            | ✔   |
| H7  | **Undo of a status change is always refused when an automation answers it** with a status or an alert, though the toast offers it. One that only mails can be undone after the mail went out                                                                                               | `automations/server/progress.ts:67`, `activity.ts:43`                            | ✔   |
| H8  | A refused edit of a contract or material offers no button to load the latest version. _Corrected:_ opening the page again does it                                                                                                                                                          | their `edit/+page.svelte` lack `EditedRecord`                                    | ✔   |
| H9  | An invoice can be issued, or mailed, other than as shown                                                                                                                                                                                                                                   | `invoices/invoice-status.remote.ts:15`                                           | ✔   |
| H10 | A checklist completed by a colleague is recorded as the lead engineer's                                                                                                                                                                                                                    | `checklists/server/field.ts:170`                                                 | ✔   |
| H11 | Customers', engineers' and equipment lists don't notice orders changing. _Corrected:_ equipment was missing here                                                                                                                                                                           | their `+page.svelte:10`, `equipment-table.svelte:68`                             | ✔   |
| H12 | **An interrupted acceptance of an invitation can't be repaired from the app**                                                                                                                                                                                                              | `invite.remote.ts:86-95`                                                         | ✔   |
| H13 | Energy's asset register shows made-up power to tenants without a simulation (a chip says it's a demo)                                                                                                                                                                                      | `energy/routes/(app)/[site]/assets/+page.svelte:43`                              | ✔   |
| H14 | A failed read of checklists while a component's dialog loads can clear its points on save                                                                                                                                                                                                  | `condition/components.remote.ts:88`                                              | ✔   |
| H15 | An energy alert whose order was deleted can only be resolved, not ordered again; maintenance's site summary is off by a day; the parts shop offers stock that is in vans; engineers' open orders are counted differently on two pages; premium contracts also cover travel since `charges` | sections 7 and 9 of the assets, commerce and planning slices                     |     |
| H16 | No restore procedure in the repository: the README counts on 30-day recovery, but no code or document says how. _Corrected:_ that doesn't mean it's impossible                                                                                                                             | `cloudflare/`                                                                    |     |
