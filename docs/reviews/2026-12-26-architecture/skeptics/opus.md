# Is it really worth the trouble? A skeptical review of the seven ideas

> Written by a fresh agent that had no part in the joint recommendation. The brief was the same for both: ask at every step
> whether the refactor is really worth the trouble. Not edited, apart from local paths. It judges the text of `6b55607a`, which [the plan](../joint-recommendation.md) has replaced since.

26 December 2026, by a fresh reviewer (Claude Opus). Judged: `joint-recommendation.md`. "Checked" means I looked in the
code, in git, or ran something. "Assumed" is marked.

## The answer first

**Do the fixes, plus four small things. Do none of the seven as a project now.** The problems the authors describe are
mostly real. But for each one, a small piece gives most of the benefit, and for several that piece is already in the
fixes list or already built.

| Idea                                 | Verdict                                                                                                                             | Confidence  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1. Database layer owns the tenant    | **Smaller, now:** a guard that refuses a statement without a tenant, in tests and dev. Not the rewrite                              | medium-high |
| 2. An order says what happened       | **Smaller, now:** one condition (fix 4) and one test. The rest waits for a trigger                                                  | high        |
| 3. Finished work becomes a fact      | **Smaller, before the first company bills from Fieldworks:** store the rates used on the order at completion. Needs your decision 1 | medium-high |
| 4. A query says what it depends on   | **Smaller, now:** fix three lists; add the check to the test harness if it stays small. No new system                               | medium      |
| 5. A visit is a person and a period  | **Wait** until a planner in real use asks for it. The shared reader is mostly there already                                         | medium-high |
| 6. Record of what was shown and sent | **Smaller:** fix 5 only. Send records when a real mail dispute or loss happens                                                      | medium-high |
| 7. One definition per record type    | **Don't** as a project                                                                                                              | high        |

## Two facts that change the weighing

**1. What the 27 companies really use.** Your own summary of My24Service's production logs (1–15 September,
`~/Sites/My24Service/docs/contract-usage-prod.json`, demo traffic left out) says:

- about 14 companies signed in; 11 opened orders; 4 used the engineers' jobs; 3 assigned engineers (267 times);
- invoices: 12 page reads by 3 companies, and **no** create or change; quotations: 8 reads, and no change;
- materials on a job: 182 added, in 2 companies.

So 27 companies with 46,000 orders are not 27 companies that plan, bill and quote. Ideas 3 and 6 are about the part that
is hardly used today. (Two weeks is short, and people may start billing because Fieldworks does it better. Assumed.)

**2. This is the third whole-codebase review in ten weeks** (18 October, 20 October, 26 December). After the October
one, its own status says: app code about 1,100 lines smaller, tests and guards about 2,800 lines larger
(`docs/reviews/2026-10-20-code-quality.md`, "Status"). That may well have been worth it. But it is the best evidence
there is for what "a large simplification" turns into here. The joint text doesn't mention it.

---

## 1. The database layer owns the tenant and the transaction

**Has it hurt? No case found.** I searched all commit messages for tenant, leak, scope and isolation. I found no fix for
one company seeing another's data. The authors read about thirty hard cases and found no leak either. The access mistakes
that were fixed are of another kind: _inside_ one company, someone saw too much. Examples, by their commit messages: an
engineer could open a material's lines on every order (`97d6664e`), a contact saw order references of a site they may
not see (`19945db0`), both portals got a warranty date meant for the office (`29ef44e2`), a colleague kept access after
deletion (`2d35a8cf`). **The new layer would have prevented none of those.** It only knows the company.

**But the worry is right, and stronger than the authors say.** I took away one tenant check at a time, 18 times, picked
at random from 251 in six sections, in a private copy, and ran that section's server specs:

|                                | Noticed | Not noticed |
| ------------------------------ | ------- | ----------- |
| The section's own specs        | 4       | **14**      |
| A simple guard on the SQL text | **14**  | 4           |

So "346 tests fail when all checks are silent" does not mean that tests notice _one_ forgotten check. Mostly they don't.
By my reading most of the 14 are harmless, because an earlier line already checked the record. At least two are not:
`src/lib/customers/detail/portal-access.remote.ts:146` (would tell you that an address is a member of another company)
and `src/lib/orders/server/work-check.ts:86` (would compare hours with other companies' orders). Browser tests weren't
part of this; they may catch some.

**The cheapest thing.** Every statement already passes one function, `parameterCheck`
(`src/lib/server/db/index.ts:19`), which refuses too many parameters. Let it also refuse, in tests and development, a
statement that names a tenant table and no tenant. I tried the rule on a third of the server specs with the real
database (53 files, 423 tests): 886 different statements, 767 on tenant tables.

- 12 had no plain tenant condition at all. Five are the deletion code, which does name it, under another column. Three are
  push subscriptions, one a token look-up, one a user's memberships: all meant to be so. Two are in test code itself.
- The strict form (each table says its tenant) flags 21. Most are child rows reached through a checked parent.
- **No forgotten check in app code.** Good news, on that third.

Its limits: it sees only what a test runs, and it accepts a condition that comes in through a join. That explains the
four it missed. Logging the same check on staging would cover more.

**The cost of the full version.** About 1,255 calls in 265 files, and 209 commits since 1 December touched those files,
so removing them collides with every parallel branch. The new piece rewrites the SQL of every query of every company: one
mistake there breaks or leaks everything at once, where a forgotten check breaks one screen. It is not finished either:
inserts aren't checked, the login tables stay outside, and it never ran with the app on Cloudflare. Halfway, there are
two ways to write a query, and a reader can't tell which section is protected how.

**If never done:** with the guard, little. Agents type the calls; typing is cheap.

**Timing.** The authors' own report says these platform changes "cost the same at any time" (README, section F). So there
is no reason to do it before the first customer.

**Verdict: the guard now.** `db` inside a transaction being that transaction: yes, small, because it makes tests behave
like production; it isn't urgent, as production already works so. The full layer when one of these happens: the guard
catches real mistakes more than once or twice, its list of exceptions keeps growing, or people outside your control
write queries.

## 2. An order says what happened to it

**Has it hurt?** One real bug: voiding an invoice sets off "Completed" automations (fix 4). But look at who else listens.
The reporter's mail already asks whether the order was done before (`src/lib/orders/server/reporter-mail.ts:50`), and so
do the checklists (`checklists/server/checklists.ts:301`). Only automations forgot
(`automations/server/index.ts:37`). It is one condition: skip a move that comes from `invoiced`.

The "alphabet" problem (materials before partners) gives the right result today. It is a risk, not a bug.

**The cost.** The order's life was already rebuilt once, on 18–19 October (`f6f8e804` and about eight more commits), and
changed again on 22, 24 and 25 December. About 15 files call it and six modules take part in saving. It is the most
used code of the app, and My24's busiest part. Another rebuild asks for your careful testing of every step an order can take.

**The cheapest thing.** The one condition, with a test. And one test that completes a partner's order _with materials on
it_ and expects them in the result, so a renamed module can't break it silently.

**If never done:** each new listener has to know that `invoiced` counts as done. Expect such a bug now and then. Annoying,
not dangerous.

**Verdict: smaller, now.** Trigger for more: a third listener that gets it wrong, or a second module that needs the finished parts.
"If you do only two: 1 and 2" is the sentence in the joint text I disagree with most.

## 3. Finished work becomes a fact

**Has it hurt?** This is the idea with the most real trouble behind it. There were several fixes around draft invoices and
amounts in three days (`816d7910`, `6dcba63e`, `7e94c06e`, `430dd1d8`, `b1fa020a`). But read what they were about: "a part
or hours added later were never billed". That is an _order_ that changes after it was put on a draft. Not a rate.

**So one promise is too big.** The text says much of the code that compares a draft with "the price now" goes. It was
written because orders change after the draft is made. That still happens when prices are fixed. The text itself keeps
"amounts the office kept on purpose" and imported amounts. Expect less to disappear than promised.

**What is already fixed:** parts carry their own price on the order (`materials/server/costs.ts`), and an issued invoice
keeps its amounts. What still moves is small: the engineer's hourly rate, four service charges, and what a contract
includes.

**The cheapest thing.** When an order is completed, store on it the hourly rate, the four charges and the contract's
level that were used. One empty-by-default column; the price code uses it when it's there. Old orders have nothing there and work as
now, so nothing has to be migrated. That solves "December's work at January's rates" and "last year's revenue moves".

**If never done:** each 1 January, unbilled December work gets the new rate without a word, and old revenue figures change. For a
company that bills from Fieldworks, that is a real complaint, and hard to explain.

**Timing.** Here "before" is truly cheaper than "after": what a job was worth isn't stored, so later you'd have to
rebuild it from the log. But it only matters once a company bills.

**Verdict: the small version, before the first company bills from Fieldworks, if you say yes to decision 1.** Also decide
what typed hours mean: `addUp()` (`orders/server/time.ts:95`) replaces them by the registered total, zero included.

## 4. A query says what it depends on

**Has it hurt?** Mildly. History has fixes for pages that didn't refresh or refreshed wrongly (`3496ad56`, `cc0189b5`,
`0b68564f`, `893c6743`, `8e8f0875`), by their messages mostly about the mechanism, not about a forgotten list. Three lists are wrong today: a count of open orders is
old until you reload. Nobody loses data.

**The cost.** About 45 lists and 88 subscriptions to move. The idea also carries three other things: an edit form from one
snapshot, midnight and lost connections, and keeping your changes after a conflict. Those are separate features. I found
no sign that conflicts happen often; with a few office users per company they should be rare (assumed).

**The cheapest thing.** Add `order` to three lists. Then let the test harness note which tables a query read and compare
them with the page's list. Stop if that produces many false alarms: the authors found 33 lists that "leave out a type",
and say themselves that some are fine.

**Verdict: smaller.** Fix three lists now, try the test once, leave the lists where they are.

## 5. A visit is a person and a period

**Has it hurt?** The code around it was hard: jobs over several days came on 25 December and got two rounds of review fixes
the same day (`ff804b81`, `153bd30b`, `2df6f5ff`). But no user has asked for "Jan instead of Erik on Tuesday" as far as the
repository shows.

**The first half mostly exists.** `153bd30b` says: "One read says who works on an order on which days (crewOf, crewOn) and
one rule moves a job", used by the board, the calendars, the planner's phone, the portals and the totals. What is left is
that about eight places call the same three helpers in a row. One small shared function, when someone is there anyway.

**The timing argument is weak.** "Do it now, before real data" sounds strong. But what is stored now can be turned into
visits later by a script, without losing anything: a visit says _more_ than today's tables, never less. The staging data already has 46,000
orders, so you'd write that script anyway. What gets dearer later is changing people's habits and installed apps.

**The cost.** The largest of the seven: storage, board, planner's phone, engineer's app, trips, importer, undo, and installed
apps that call functions by path. All in the part the companies use most.

**Verdict: wait.** Trigger: a planner in a real pilot hits it, more than once. Ask the busiest company first (decision 3);
one phone call answers more than this review can.

## 6. What we showed and what we sent is on record

**Has it hurt?** No case found of a wrong or lost document. Quotations are already sent only as shown (`fd8e1488`), and the
sender already hears "mailed" or "check the mail" (`quotations/send.svelte:39`). Invoices miss the first check: fix 5.
Issuing already refuses when an order's total changed (`invoices.ts`, `issueInvoice`), so what is left is a colleague changing the
draft while you look at it.

**If never done:** after a crash at exactly the wrong moment, someone has to ask a customer "did you get it?".

**Verdict: fix 5 only.** Trigger: the first real "we never got it" that the logs can't answer.

## 7. One definition per record type

**Has it hurt?** No bug found that came from a forgotten registry. The authors say a new record type costs 42–60 files,
and that this would save "about 5–7". That is their own honest number, and it isn't in the joint text. They also say that
quotations and purchasing landed without touching core.

**The cost.** 74 logged record types and about eleven mechanisms. A long half-finished state with two ways to do
everything, in a codebase whose strength is "one way".

**Verdict: don't.** When two modules are changed anyway and one asks the other a single question, a direct call is
fine. That is a habit, not a project.

---

## The fixes

Mostly right, and **the best part of the joint text**. My changes:

**Up, before anything else**

- **Add: a way to restore the database.** The README of the app counts on Cloudflare's 30 days of history. Using it needs
  code in the database object, and there is none (I searched `cloudflare/`: only type definitions). The long report knows this
  (H16); the joint list dropped it without a word. All companies share one database, so a restore takes everyone back.
  Write it, and _try it once on staging_. This outranks all seven ideas.
- **2** (copied database forgets the highest number): before the next import.
- **1** (streams that outlive their permission).
- **4** (void sets off "Completed"): one condition, and it mails customers.

**Before a pilot company starts**

- **9** (invitation that can't be repaired): rare, but the move sends many invitations at once.
- **10** (UTC in mail), smaller than proposed: use Amsterdam time for all now, as the partner module already does. A setting
  per company when the first one abroad comes. Imported automations are off, so it must be done before one is switched on.
- **3, 6, 11**, and the travel-only hours from idea 3.

**Before billing starts:** 5.

**Down: only when somebody turns that part on or complains:** 7 (off by default; keep it off until fixed), 8 (a refused Undo is
annoying, not harmful), 12, 13, 14.

I followed 1, 2, 4, 5, 7, 11 and the restore point in the code to some depth. The others I take from the authors.

## The whole

**Only the fixes, none of the seven: what would you lose?** Little that a customer would notice in the first year, except
prices of finished work that move (idea 3). You would keep a silent risk: a forgotten tenant check that no test sees.
That is why the guard is on my list.

**The shortest list I'd defend, in order**

1. Restore procedure, tried once on staging.
2. Fixes 2, 1 and 4.
3. The tenant guard in tests and dev.
4. One pilot company, with fixes 9, 10, 3, 6 and 11 done first. What they run into decides the rest.
5. Rates stored at completion, plus fix 5, before that company bills.

**Where the joint text oversells**

- **Benefits counted twice.** The visible win of ideas 2, 4 and 6 is also a fix (4; 3 and 11; 5). After the fixes, those ideas have to
  earn their place on what is left.
- **"346 fail, with the layer on nine do"** is right for tests of real server functions. Over all tests it was 64, most from
  hand-made test databases. The linked page says so; the summary doesn't. That is work too.
- **The order was turned around without a reason.** The long report says: platform changes cost the same at any time, so
  the domain goes first. The joint text puts the platform first.
- **"Two authors agree"** is not evidence. Both reviewed the code. The joint text doesn't use the production usage figures that
  are on this machine.
- **Costs left out:** no size per idea, no count of files, nothing about your testing time, nothing about branches in flight.
- One neat sentence ("a fact is said once") ties together things that don't need each other. It makes a list look like a
  plan.

**What the authors did not consider**

- What companies actually use, and which one should go first.
- What still blocks a move, by your own list: phone push, a real Android phone, definitive invoices that don't come over,
  and about a third of the files missing from the media copy.
- That the first real users will change what matters. Every rebuild before them is a guess about their needs.
- Mistakes _inside_ a company (who may see what). That is where the real access bugs were. Only fix 1 touches it.
- Watching production: who hears it when something breaks at a customer's? (I saw logs, and didn't look for alerts further.)

## What I'm least sure of

- **Idea 1.** It is the best tested of the seven. If the guard turns out noisy, or you expect many more modules soon, the
  full layer becomes reasonable. My 18 samples are few, and I judged "harmless" by reading.
- **Idea 5.** If the busiest company plans jobs over several days with changing crews, I'm wrong to wait. I did not look in the real data.
- **"Never hurt"** rests on commit messages. A leak fixed inside a large commit without a word about it would escape me.
- Usage is two weeks in September, counted by someone else's script.

## How I tested

In a private copy, removed afterwards; your repository wasn't changed. A line in `parameterCheck` wrote down each
statement; `guard.py` judged them; `drop.py` removed one check at a time. Results in `drop.log` and `sample.log`, in this folder.
