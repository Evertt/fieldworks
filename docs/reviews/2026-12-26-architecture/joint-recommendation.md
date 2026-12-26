# What to do after the architecture reviews: five steps

26 December 2026. Claude and Astra each reviewed the whole codebase and agreed on seven refactors. Two fresh skeptics
([Opus](skeptics/opus.md), [Astra](skeptics/astra.md)) then asked of each one whether it's worth the trouble. Their
answer: do the fixes and a few small pieces, and none of the seven as a project now. Claude and Astra both came round to
that. This plan replaces the seven ideas, which are in git at `6b55607a`. It includes what
[Astra's own recommendation](astra-recommendation.md) adds to it; that text is background, this is the list to work from.

**In short: Fieldworks doesn't need a large refactoring.** It needs a real company that tries it, and then a safe day on
which everyone moves.

**Decided by Evert on 26 December: all companies move on one day.** The skeptics and Astra wrote before that, and assume
one company at a time. So nothing is built to add a company to a database in use, and a company that misses the day can't
follow later without that.

Codes such as H1 are the bugs in [section H of the long report](README.md#h-bugs-met-on-the-way). Nothing here has been
built. "Reproduced" means that a test made it happen; the rest was found by reading the code.

## Step 1. Before data moves again: a way back

**A restore procedure, tried once on staging.** The app's README counts on Cloudflare's 30 days of history, but no code
or document says how to use it (H16). All companies share one database, so a restore takes everyone back, and it
doesn't bring back files.
_Done when_ staging went back to an earlier moment and forward again, and the steps are written down.

## Step 2. Three fixes that can't wait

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

## Step 3. Two small guards

1. **A query without a tenant is noticed.** Every statement already passes one function (`parameterCheck` in
   `src/lib/server/db/index.ts`). Let it refuse, in tests and development, a statement on a tenant's table that names no
   tenant, and log it on staging and production. A short list names the exceptions. In the skeptic's trial, the server
   tests noticed 4 of 18 removed checks, and this rule noticed 14.
2. **A form may only replace what it loaded and let you edit.** The order form keeps this rule (`refuseOtherParts()`). Two
   others don't:
   - a component loses its checklist points when they failed to load (H14);
   - a parts-shop product loses them when Checklists is off, or when the points belong to a retired template.

   One shared way to do it, used by all three, with a test for each case.

## Step 4. One company tries it on staging

Not as its real work: that stays in My24Service, because moving everyone replaces the whole database. Staging already has
the real data, and its mail goes to Evert, so no customer hears of it; he passes on the invitations. Pick one company,
ideally one that plans engineers: in 15 days of My24Service logs, three did. Done before it starts, because it would trip
over these:

- the customers', engineers' and equipment lists notice orders changing (H11). That's four places: the planner's phone
  shows the customers too, and forgot the same. Put what refreshes such a list beside its query, so that every page that
  shows it gets it. Other lists follow when someone changes them; stop if that leaves two lists of types to keep;
- a colleague's checklist is recorded as theirs, not the lead engineer's (H10);
- an engineer who records only travel doesn't silently turn typed hours into zero.

Walk through one imported job with its planner, an engineer and whoever bills, up to the invoice. What they run into decides
what else must be in before step 5. This is the only chance to learn from real use before everyone depends on it.

## Step 5. Before the day everyone moves

From that day every company can plan, complete and bill, so all of this has to be in:

1. **A job that My24Service already billed isn't offered again.** The import leaves definitive invoices in the archive, and
   their orders arrive as "completed". A new invoice starts with all of a customer's completed orders ticked that aren't on
   an invoice in Fieldworks, so also those. The billing start date, which [import.md](../../plans/my24service/import.md)
   advises against this, covers only other items, such as contract fees. Mark those orders as billed on import, or let the
   start date cover orders too, and correct that advice.
   _Done when_ an imported order with a definitive invoice can't be put on a new one by accident, and the open orders were
   compared with the old ledger.
2. **An invoice is issued and mailed as shown** (H9). The confirmation carries the version and the recipient that were on
   the screen, as quotations already do.
3. **Finished work keeps its rates**, if you decide so. On completion, store the hourly rate, the service charges and the
   contract's level that applied. The price uses them when they're there. Older orders have none and work as today, so
   nothing has to be migrated, and no rates are made up for imported orders. It can't wait for the first invoice: by then
   the rates of the day may have changed.
4. **An interrupted invitation can be repaired**, by hand if need be (H12). Many go out at once that day.
5. **Times in mail are Dutch times** (H3): Amsterdam for everyone for now, a setting when the first company elsewhere comes.
6. **What isn't fixed is off.** Go through "What waits" below and the missing parts in
   [parity.md](../../plans/my24service/parity.md), such as push messages and a real Android phone, and settle per company
   what is switched on.
7. **The whole move is rehearsed**, with a fresh export and the server's complete folder of files, and timed: My24Service
   stands still meanwhile. The database it goes into must hold nothing worth keeping.
   _Done when_ the reports were checked per company, you know how long it takes, and it's agreed when you'd go back to
   My24Service and until when that's possible. Whatever was done in Fieldworks by then would have to be typed over.

## What only you can decide

| Decision                                                                                       | Needed for |
| ---------------------------------------------------------------------------------------------- | ---------- |
| Which company tries it first?                                                                  | step 4     |
| Are typed hours an estimate, or an agreement?                                                  | step 4     |
| Does finished work keep the rates of the day it was done? Claude and Astra would               | step 5     |
| Is a quotation's discount a promise about the invoice? Now the order gets the full prices (H5) | step 5     |
| Which day is it, and until when can everyone go back to My24Service?                           | step 5     |

## What waits, and for what

- **A visit as a person and a period.** Until the old data shows how many coming jobs need it (the importer already reports
  individual schedules and collapsed assignments), or a planner asks for it more than once. Count it before the move:
  after it, every company that needs it would find out on the same day.
- **The tenant added by the database layer.** Until the guard catches real mistakes more than once or twice, or its
  exceptions keep growing. [The experiment](slices/tenant-handle-experiment.md) shows that it can be done, not that it's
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
