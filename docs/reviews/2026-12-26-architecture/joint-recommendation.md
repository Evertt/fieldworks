# What Claude and Astra recommend together

26 December 2026. Claude and Astra each reviewed the whole codebase, then each other's report, and tried to break each
other's strongest ideas. This is what is left: the ideas that together would do the most for Fieldworks.

The sources: [Claude's report](README.md), Astra's report and its second look (in its Codex session), and the two
reviews of each other ([Claude's of Astra](review-of-astra.md)). Where a claim was tested, it says so.

Astra read the draft and answered "Agreed with these changes. No remaining fundamental disagreement." Those changes are
all in this text.

## The idea behind all of it

**A fact is said once, by whoever knows it, at the moment it becomes true.** Almost everything below is that sentence
applied to one question:

| Question                          | Who knows              | Who has to say it today                                    |
| --------------------------------- | ---------------------- | ---------------------------------------------------------- |
| Whose data is this?               | the database layer     | about 1,240 calls                                          |
| What just happened to this order? | the order              | each listener works it out from "before" and "after"       |
| What was this work worth?         | the moment it was done | every screen, again, from today's rates                    |
| When is this screen out of date?  | the query              | the page, from memory                                      |
| Who goes when?                    | the planner's decision | six places combine an order, its crew, its days, its stops |
| May this person still see this?   | the membership         | the check at the moment the screen was opened              |

## The seven ideas, in order

### 1. The database layer owns the tenant and the transaction

A query without a tenant can't exist: the layer adds it, and refuses what it can't add it to. Crossing tenants on
purpose goes through one visible door. And `db` inside a transaction _is_ that transaction, as it already is in
production.

- **What it buys.** The most important guarantee of the app stops depending on memory. About 1,240 calls and the first
  rule of `CLAUDE.md` can go, in time.
- **Tested.** Astra rejected the first version and named what would convince it. With the old checks silenced, 346
  tests of real server functions fail; with the layer on, nine do, on both databases: four cross companies on purpose,
  three concern the login library's tables, which still need their existing checks, and two are about the tests
  themselves ([the experiment](slices/tenant-handle-experiment.md)).
- **How.** The transaction part first; it doesn't wait for the rest. Then the layer beside the old checks, and then
  section by section. The conditions, in Astra's words: "Remove a section's old checks only after the new layer passes
  its isolation tests alone, on Node and the actual Worker. It must reject unsupported statements, prevent inserts and
  updates from choosing another tenant, and constrain every conflict update. Cross-tenant operations must be
  individually named and reviewed. Keep composite foreign keys and representative isolation tests for every section."
  And compare the query plans of the heavy screens first.

### 2. An order says what happened to it, when its parts are ready

One result for every step: its name (`planned`, `completed`, `billed`, `unbilled`), before, after, and whether someone
should hear of it. And a second moment, still inside the transaction, at which the parts, hours and signature are
final.

- **What it buys.** Mail, bells, automations, Undo, the partner's copy and the checklists stop each working out what
  happened. Voiding an invoice can no longer look like finishing a job. What a partner company keeps as evidence no
  longer depends on "materials" coming before "partners" in the alphabet.
- **How.** The planner's move and the partner's completion first. It replaces hooks; it isn't added to them. Mail and
  other messages still go out after the commit.

### 3. Finished work becomes a fact

Open work is an estimate. When it's done, what it was worth is written down with what it was based on: which hours,
which rates, at which site. A later correction uses that same basis, or says openly that it doesn't.

- **What it buys.** The recorded value of past work stops moving when rates change, December's work isn't silently
  billed at January's rates, and a unit that moves doesn't take its old repairs along to another site's report. Much
  of the code that compares a draft invoice with "the price now" goes. Imported agreements, amounts the office kept on
  purpose and earlier versions of a price stay.
- **First.** Say what hours mean: estimated, worked, or agreed. Today an engineer who records only travel replaces
  four typed hours by zero.

### 4. A query says what it depends on, and a test checks it

The list of what makes a screen old moves from the page to the query, and the test harness compares it with what the
query really read. An edit form starts from one snapshot of all its parts. After a conflict you can carry your own
changes over, once you confirm them and may still make them, instead of starting again.

- **What it buys.** A test catches a list that forgets what it depends on, on every path it exercises; three lists are
  wrong today. Midnight and a lost connection count as reasons to ask again too. No half-loaded form can erase what it
  didn't show.

### 5. A visit is a person and a period

One reader for "who is where on this day", for the board, the planner, the map and the phone. Then store what the
planner decides: this person, from then until then. A job of three days by one engineer is still one row. And work
that starts from a finding, a due date or an alarm keeps the reason and which time it was, so one inspection can't
make two orders, and next year's still makes its own.

- **What it buys.** "Jan instead of Erik on Tuesday" can be said. If you want it (decision 3), each engineer departs
  and finishes for themselves.

### 6. What we showed and what we sent is on record

Issuing or mailing a document refers to the version, and the recipient, you were looking at. A quotation or purchase
order that was sent has a record of the attempt: not started, unclear, accepted or refused by the mail server (which
isn't proof that it arrived). No automatic second try.

### 7. A record type has one definition, and modules ask each other directly

One place with a record's name, table, link, number and rule, for the mechanisms that now each keep their own list. A
module that needs one answer from another calls it, through that module's small public door, and can tell "it's off",
"there are none" and "it failed" apart. Choices that several modules share stay as they are, who depends on whom stays
written down, and the database half of a definition stays on the server.

## How they help each other

1 gives a safe floor to change everything else on. 2 supplies the moment that 3 needs to write a price down and that 6
needs to queue a mail. 5 gives 2 its steps per person and 3 its site and hours. 4 makes the screens follow all of it.
7 is done along the way, one record type or pair of modules at a time.

**If you do only two: 1 and 2.** One is the largest simplification of the code, the other of the domain. They don't
wait for each other.

## Before all that: fix these

Mostly small, traced in the code, and right whatever is decided about the rest. Only 1 and 2 were reproduced with the
app's own code; 12 in a small test database.

1. **An open screen outlives its permission.** Someone removed from the company keeps receiving which records change,
   by whom, and counts, until their tab closes. Reproduced; not the records themselves. Drop their streams, answers
   already on their way included, and let them ask for access again.
2. **A copied database can give a new order the history of a deleted one**, as the copy forgets the highest number
   ever used. Reproduced. Fix before the next import, also into an empty database: it goes wrong at the first new
   order.
3. **A failed read can erase a component's checklist points** at the next save (H14).
4. **Voiding an invoice sets off matching "Completed" automations again**, which can mail the customer a second time
   (H1).
5. **An invoice can be issued or mailed other than as shown** (H9).
6. **A colleague's checklist is recorded as the lead engineer's** (H10).
7. **An expired inspection leads to a new order each time the last one is closed**, with automatic planning on (H2).
8. **Undo is offered and then refused** after an automation answered with a status or an alert (H7).
9. **An interrupted invitation can't be repaired from the app** (H12).
10. **Automation mail tells the server's time, UTC on Cloudflare** (H3): give each company a time zone.
11. **Three lists don't notice orders changing**: customers, engineers, equipment (H11).
12. **Stock stays reserved for an order that was cancelled while Materials was off.** Settle it when the module is
    switched on.
13. **The parts shop offers stock that is in vans, and then refuses the order** (H15).
14. Smaller: the office's browser keeps an answer that the server now refuses; the check of a work order keeps its old
    judgement when a finding changes.

## What we dropped

| Idea                                                                    | Whose  | Why                                                                                                                                                                                          |
| ----------------------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Undo everywhere, from recorded rows                                     | Claude | Astra broke it in a small test database: undoing a new record deleted a child added later, and swapped positions couldn't be put back. What stays: steps of one decision are undone together |
| Working out at run time what a screen depends on                        | Claude | declaring it and testing it gives nearly the same for much less                                                                                                                              |
| Any module may import any other                                         | Claude | the tests that guard modules don't see direct calls                                                                                                                                          |
| One database driver everywhere; one module for checklists and condition | Claude | too much for too little; the second is a product question                                                                                                                                    |
| Permissions looked up before every live answer                          | Astra  | put off: announce that a permission ended, drop the streams it concerns, limit how long one lives, and forget saved answers the server refuses                                               |
| Fitting every planning decision into today's days per engineer          | Astra  | who goes when is a decision that needs its own record; what a day looks like is still derived from it                                                                                        |
| Reorganising the whole price comparison on draft invoices               | Astra  | idea 3 removes the needless comparisons; the commercial exceptions stay explicit                                                                                                             |
| Event sourcing, one rule engine; a database per company for now         | –      | both advised against them from the start                                                                                                                                                     |

## What only you can decide

1. **Does finished work keep the rates of the day it was done?** Both of us say yes. It changes what the wiki
   promises.
2. **Are typed hours an estimate or an agreement?** (idea 3)
3. **Do engineers on one job need their own "on my way" and "done"?** If not, idea 5 stops at one reader and more than
   one period per person.
4. **May "Scheduled" without a day disappear?**
5. **Is a quotation's discount a promise about the invoice?** Today the order gets the full prices, and a test expects
   that.
6. **Is a site's report about what happened there, or about the units that are there now?**
