# Claude's review of Astra's report

_Written before the skeptics looked. What came of it is in [the plan](joint-recommendation.md)._

Astra's report: `Fieldworks-architecture.md` in its Codex session of 26 December 2026, on the same commit
(`f29e6e3c`). Its section numbers are written A-D1 to A-D5 and A-C1 to A-C20 here; mine are C-D1 to C-D8.

**In short.** Astra asks a question I didn't: _when_ is an answer true, and for how long? That finds two real things my
report misses (streams that outlive the permission they started with, and evidence that is read while the parts are still
being written) and corrects one sentence of mine. Its rule for what to store, _a fact that can be recalculated or a
commitment that must survive a later change_, is the sharpest sentence in either report. Its weak side is the reverse of
mine: it keeps almost everything stored as it is, also where its own rule says otherwise (visits, the price of finished
work), and it doesn't look at what each author repeats per query.

## Per proposal

### A-D1. The applied change, and a moment when the parts are ready: **adopt**

Checked, and right. `materials` writes its lines and `partners` reads them in the same round of `orders.saving`
(`materials/server/index.ts:63`, `partners/server/index.ts:8`), and `partners/server/sync.ts:27-40` freezes what it read
as the result of the job. The order is dependency first, then the alphabet (`scripts/modules/graph.ts:9-26`), and nothing
says that one needs the other.

My report saw the alphabet (C-D7) but its answer, `optional(api)`, doesn't solve this: a direct call still doesn't say
whether the lines have been saved. A second moment does. It also absorbs three things of mine: the named event (C-D4),
"one `orders.changing`" and the end of `orders.committed`. So I'd make it one thing: **a step of an order has a name, a
before, an after and a moment**, and whoever needs the finished parts gets the step at that moment.

The planner's result is right too: `operations.ts:119-134` finds the order, asks whether the plan changes anything, lets
`transitionOrder()` find it again, and finds it a third time to see what happened.

One caution: today `partsReady` has one consumer. It earns its place only if it _replaces_ points, not as a 76th.

### A-D2. Permissions have a lifetime: **adopt the streams now, the rest later**

**I reproduced it**, with the test harness: open the stream, take the membership away, announce a change to an order.

| Stream               | Who                                | After the removal                                                | A new request |
| -------------------- | ---------------------------------- | ---------------------------------------------------------------- | ------------- |
| `watchTenantChanges` | the planner of North               | still tells: order 591, updated, by whom                         | refused       |
| `watchPortalChanges` | a customer's contact, also deleted | still tells: order 39 updated                                    | refused       |
| `watchShell`         | an admin                           | still counts the orders to accept and their unread notifications | refused       |

So my "no security hole was found" was too strong. What leaks is which records change, what was done and by whom, and
counts; not the records, as each read is gated again.

Two corrections. The example (a contact who loses site B) can't happen today: a contact's sites are only written with the
invitation (`portal-access.remote.ts:166-184`). What can: a member or contact is removed, a manager becomes a member
(`manager` is part of the frozen viewer), a module is switched off, someone signs out elsewhere. And looking up the
grants before every answer is dearer than needed: grants change in a handful of places, one process holds every stream,
so **announce the change of access on the same bus and drop the connections it concerns**. Drop, not finish: SvelteKit's
client reconnects after a lost connection, but takes a stream that ended as finished (`query-live/instance.svelte.js`).
A bounded lifetime catches what isn't announced.

For stored answers: the office's service worker leaves the old answer in place when the server refuses the new one
(`src/service-worker/index.ts`, `fetchAndStore()`), and shows it again next time; the app forgets it at a 403 or 404.
That is a small fix. "Never kept" beside the query instead of a list of names (`never-kept.ts`) is a good small one too.
The scope identifier with generations costs more than what is left to gain: later, if ever.

### A-D3. Freshness belongs to the read: **adopt, and it changes my C-D3**

We found the same drift. Astra also has the equipment list, which I missed (`equipment-table.svelte:68-75` follows only
`equipment`, and its SQL counts open orders).

The two answers fit together better than either alone: **the list or query declares what it follows (Astra), and the test
harness checks that against what it really read (mine).** Explicit in the code, impossible to forget, and nothing new at
run time. Astra's objection to deriving, "misses post-query enrichment", holds for reading the SQL, not for noting what a
call reads through the handle; but a declared list with a check gets nearly all the gain without a new protocol. I'd move
derivation at run time to the experiments.

Both reports want `orders.committed` gone. Astra's condition is right: first bind the invoice's answer to invoices too,
since making a draft logs an invoice and no order.

The one read for an order's edit form is good, as a pilot, and belongs with the draft of C-D8.

### A-D4. Derive the days: **adopt the reader, disagree about the storage**

One `jobDaysWithin()` for board, planner, map, stops and phone is right, whatever is stored. Do it first: it's also what
makes a change of storage cheap.

But Astra's own rule argues for a stored visit. Who goes on which day is not calculated from anything: it's a decision of
the planner. When Anna left and Bob finished are events with a history. Today:

- one range per colleague (`order_worker_days`: `from_day`, `until_day`), so "Monday and Wednesday" can't be stored, nor
  "Jan instead of Erik on Tuesday";
- one status for the whole crew, so there's no "On my way" for Bob on Tuesday after Anna started on Monday.

The objection, a row per person per date turns every move into repairs, is right about rows per date. A visit is a person
and a _period_: a job of three days by one engineer stays one row, and only an exception splits it.

What I can't decide from the code: whether planners need this. If they don't, Astra's version is enough.

### A-D5. A record of what was sent: **adopt, in Astra's size**

My version (a table for every effect) was too wide. Quotations and purchases first, no automatic retry, invoices and signed
PDFs left alone: agreed. Its table of what each interruption looks like is what a spec should be written from.

## The inventory

- **A-C20** is a find: the check of a work order is remembered by counts and a total (`work-check.ts:533-545`), so an
  edited finding or a changed signature gets the old judgement, and the map has no limit. Small, do it.
- **A-C1** (references checked twice on a new order), **A-C17** (the page says that it restores a table, instead of a
  script that reads its source) and **A-C19** (revenue in SQL and in TypeScript): right, small.
- **A-C7** and "an invoice-owned assessment" organise the reconciliation. My C-D5 removes most of it. Here too Astra's rule
  is on my side: what finished work costs is a commitment. An invoiced order that shows another amount after a change of
  rates is a fact recalculated that shouldn't be.

## What I'd contest

1. **"Retain the predicates and database keys together."** The keys, yes. About 1,240 predicates that a person must
   remember on every read, with nothing that notices a missing one, is the largest single cost in the codebase, and
   Astra's report doesn't mention it.
2. **"The deepest simplification is to decide once at the last responsible moment."** It's the best principle for the
   domain. Per line of code, saying the tenant once is the larger simplification.
3. **"A second change ledger just to avoid two queries would be a poor trade."** Agreed, but that isn't the reason: it's
   that 22 of 203 office changes can be undone, and a module can't add one. Whether that reach is worth it is fair to ask.
4. **Keep `requires` and `enhances` as they are.** 17 of 39 hooks ask one known module one question.
5. **What's missing**: old snapshots are 79% of all tracked lines; the tenant has no time zone, so mails tell UTC; and it
   found hardly any plain bugs.

## My top seven after reading both

1. The tenant is the database handle's (C-D1), switched on beside the predicates first.
2. An applied step with a name, a result and a moment when its parts are ready (A-D1, with C-D4's events).
3. Finished work has a price that stays (C-D5), if the owner agrees.
4. What a read follows stands with the read, and a test checks it (A-D3 and C-D3).
5. Streams end when the permission does (A-D2): small, and first in time.
6. One reader for the days (A-D4), then a stored visit if planners need it (C-D4).
7. One definition per record (C-D6), and `optional()` for the pairs that ask each other one question (C-D7).
