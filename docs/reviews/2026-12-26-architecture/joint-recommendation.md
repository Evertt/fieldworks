# What to do after the architecture reviews: five steps

26 December 2026. Claude and Astra each reviewed the whole codebase and agreed on seven refactors. Two fresh skeptics
([Opus](skeptics/opus.md), [Astra](skeptics/astra.md)) then asked of each one whether it's worth the trouble. Their
answer: do the fixes and a few small pieces, and none of the seven as a project now. Claude and Astra both came round to
that; where they still differ is at the end. This plan replaces the seven ideas, which are in git at `6b55607a`.

**In short: Fieldworks doesn't need a large refactoring.** It needs to be safe to move companies to, and then a real
company to learn from.

Codes such as H1 are the bugs in [section H of the long report](README.md#h-bugs-met-on-the-way). Nothing here has been
built. "Reproduced" means that a test made it happen; the rest was found by reading the code.

## Step 1. Before data moves again: a way back, and a way in for company two

1. **A restore procedure, tried once on staging.** The app's README counts on Cloudflare's 30 days of history, but no code
   or document says how to use it (H16). All companies share one database, so a restore takes everyone back, and it
   doesn't bring back files.
   _Done when_ staging went back to an earlier moment and forward again, and the steps are written down.
2. **A way to move the second company.** The documented transfer replaces the whole database
   ([import.md](../../plans/my24service/import.md), section 4). Once the first company works in Fieldworks, that would
   wipe its work. So either all companies move at once, or one company can be added to a database in use.
   _Done when_ you chose, and the chosen way was rehearsed.

## Step 2. Three fixes that can't wait

1. **A copied database remembers its highest numbers.** Now it forgets them, so a new order can get the internal id of a
   deleted one, and with it that order's history. Reproduced. This must be in before the next import.
2. **An open screen ends when the permission ends.** Someone removed from a company keeps seeing which records change, by
   whom, and counts, until their tab closes. Reproduced. Drop their streams, let them ask for access again, and limit how
   long a stream lives. With it: the office's browser forgets an answer that the server now refuses.
3. **Undoing an invoice is not finishing a job** (H1). Voiding one sets off "Completed" automations again, which can mail
   the customer. Several places each work out for themselves whether an order is newly done, and automations got it wrong.
   Give them one shared function, and put the name of the step (`complete`, `uninvoice`, …) in the change that modules
   already receive. Add a test that completes a partner's order _with materials on it_: today that works only because
   "materials" comes before "partners" in the alphabet.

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

## Step 4. One pilot company

Pick one company, ideally one that plans engineers: in 15 days of My24Service logs, three did. Done before it starts:

- an interrupted invitation can be repaired, by hand if need be (H12);
- times in mail are Dutch times (H3): Amsterdam for everyone for now, a setting when the first company elsewhere comes;
- a colleague's checklist is recorded as theirs, not the lead engineer's (H10);
- the customers', engineers' and equipment lists notice orders changing (H11);
- an engineer who records only travel doesn't silently turn typed hours into zero.

What this company runs into decides what comes next. Walk through one imported job with its planner, an engineer and
whoever bills.

## Step 5. Before that company bills

1. **Finished work keeps its rates**, if you decide so. On completion, store the hourly rate, the service charges and the
   contract's level that applied. The price uses them when they're there. Older orders have none and work as today, so
   nothing has to be migrated, and no rates are made up for imported orders.
2. **An invoice is issued and mailed as shown** (H9). The confirmation carries the version and the recipient that were on
   the screen, as quotations already do.

## What only you can decide

| Decision                                                                                       | Needed for |
| ---------------------------------------------------------------------------------------------- | ---------- |
| Do all companies move at once, or one by one?                                                  | step 1     |
| Which company goes first?                                                                      | step 4     |
| Are typed hours an estimate, or an agreement?                                                  | step 4     |
| Does finished work keep the rates of the day it was done? Claude and Astra would               | step 5     |
| Is a quotation's discount a promise about the invoice? Now the order gets the full prices (H5) | step 5     |

## What waits, and for what

- **A visit as a person and a period.** Until the old data shows how many coming jobs need it (the importer already reports
  individual schedules and collapsed assignments), or a planner asks for it more than once.
- **The tenant added by the database layer.** Until the guard catches real mistakes more than once or twice, or its
  exceptions keep growing. [The experiment](slices/tenant-handle-experiment.md) shows that it can be done, not that it's
  better than today's checks.
- **`db` inside a transaction being that transaction, on Node too.** Until someone works in that code. Production already
  does this; it would make tests behave the same.
- **More of "an order says what happened to it".** Until another listener gets it wrong, or a second module needs the
  finished parts.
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

- **Orders.** Astra would go further than step 2 and give orders a fixed moment, after all parts are saved, at which a
  partner's evidence is taken. Its skeptic wants that sure before a company uses Partners. The Opus skeptic and Claude
  think the test of step 2 is enough until a second module needs it.
- **Lists.** Astra would move each list's subscriptions next to its query, bit by bit. The others would only fix the three
  that are wrong.

## Known limits

- "It never hurt" rests on commit messages, and what companies use rests on two weeks in September.
- The guard was tried on a third of the server tests, and with 18 removed checks. It only sees statements that run.
- Nobody counted split assignments in the real data yet. That count could move visits forward.
