# Reviewer `planning`: the order, and everything that plans work

Commit f29e6e3c. All paths are from the repository root. "Observed" means read in the code or counted
with `git grep` over app code (no tests, seeds, wiki, generated files). Line savings are estimates and
say so. I ran no tests: the bugs in section 7 were found and checked by reading.

## 1. How the slice really works

**One row is the centre.** `order` (`src/lib/server/db/schema/orders.ts:26-72`) holds the request (type,
priority, description, contact), the appointment (`scheduledFor`, `scheduledUntil`), the assignment
(`engineerId`), the outcome (`completedAt`, `laborHours`) and, through `status`, the billing state.
Around it are twelve side tables in the same file. Three of them, and the schedule module's stops, exist to
correct the row's assumption that an order is one engineer going once:

- `order_colleague` (who else), `order_worker_days` (which days, if not all),
- `order_time` (when each really worked), `schedule_stop` (the module's: engineer × order × **day** × place).

**Who may change what** is well owned. `orderTransitions` (`src/lib/orders/lifecycle.ts:84`) is one table
of nine verbs. `transitionOrder()` (`server/lifecycle.ts`) checks, writes, asks the modules
(`saveOrderParts`) and logs once, in the caller's transaction. Mail and automations follow the commit.

**Planning** is core data with a module as its view. `transitionOrder({verb:"plan"})`, the planner's phone,
the acceptance dialog and the assistant plan in core. The `schedule` module adds the board and the stops'
sequence. `trips` writes through three doors: `transitionOrder`, `setOrderColleagues`, `sequenceTrip`.

**Capacity** is computed on demand by `engineerAvailability()` (`server/availability.ts:34`) from jobs +
`engineers.absences` (workforce) + `engineers.reservations` (trips). Only two writers ask it.

```
 report ─▶ order(awaiting) ─accept▶ order(quote) ─plan▶ order(scheduled) ─▶ on_the_way ─▶ in_progress ─▶ completed ─▶ invoiced
                                        │                    │                 (one status for the whole crew)            ▲ also stored as
                              colleague / worker_days / stop / trip_offer      order_time, activity log "departed"         invoice_line + invoice.status
```

### Workflows traced

1. **Drag on the board.** `board-drag.svelte.ts` move() → optimistic `applyMove()` → `moveOrder` →
   `runOperation(orderPlan)` → `transitionOrder(plan)` → update, `saveOrderParts`, log → undo step →
   change feed → `watchSchedule` refreshes other boards, `feedFor()` the engineer's portal.
2. **Report to visit.** `reportBreakdown` → photos stored → `requestOrder` → bell. The planner's
   `getTriage` (rules + Claude) → `suggestSlot` → `approveProposals` → `acceptProposal`, which rechecks
   the slot **in the transaction** → `accept` + `plan` → one mail to the reporter.
3. **Completion, interrupted.** `completeWork` → `completeJob` → sign-off, status, stock, checklist
   gate, partner sync and queued automations in one transaction. A module's refusal rolls all of it back
   (good). After the commit the PDF is drawn and mailed. If the mail server refuses, the engineer is told
   (`delivered`). If the process stops between commit and mail, the work-order mail is gone without a
   trace, while an automation's mail survives as an `automation_run` row. So there are two kinds of
   promise for the same kind of side effect.
4. **Trip accept** (`src/modules/trips/server/write.ts:201`): recheck window, absence and bookings, then per stop
   make the lead or add a colleague, then rewrite each day's sequence.

## 2. Repeated solutions

| Underlying problem                    | Implementations                                                                                                                                                                                                                                                                                                     | Shared                                                                           | Must stay different                                         | Share instead / owner                                                                  | What goes                                                   | Risk                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------- |
| **Engineer X is at order Y on day D** | `order.engineerId`+`scheduledFor/Until`; `order_colleague`; `order_worker_days`; `schedule_stop`; `trip_stop`×`trip_offer`; `order_time`; "departed"/"work_started" log entries read as state (`orders/server/time.ts:252`, `portal/client.remote.ts:187`)                                                          | engineer × order × day                                                           | planned vs actual; who may edit                             | a `visit` row (opportunity 1), core orders                                             | 3 tables, about 900 lines (est.)                            | order row needs a summary           |
| **Whose visits are on these days?**   | 8 readers do `plannedOn` + `crewOf` + `crewOn`: `schedule.remote.ts` ×2, `stops.ts`, `planner.remote.ts:104`, `map/server/day.ts:57`, `engineers.remote.ts:85`, `availability.ts`, `portal.remote.ts:58` + `work.ts:groupByDay`                                                                                     | same join, same day rule                                                         | audience scope, columns                                     | `visitsOn(days, scope, columns)`                                                       | the crew step in each                                       | low                                 |
| **Is X free / how full is X?**        | `engineerAvailability`+`bookings()` (8:00–17:00, 2 h); board `DAILY_CAPACITY = 3` orders (`board.ts:34`); workforce contract minutes / 5 (`leave.ts`); `AvailabilityWarning` (absences only); transport `checkAssignment` (`planning.ts:62`); the assistant page's own two-hour gap (`assistant-page.svelte:40-67`) | intervals per person                                                             | certificate and pallets (transport); hidden absence reasons | one calendar (opportunity 3), `#lib/engineers`                                         | 2 collectors → 1, 4 capacity rules → 1                      | medium                              |
| **Propose who and when**              | `suggestSlot()` (`triage.ts:148`), one report at a time, clashes patched in the browser; `proposeAssignments()` (`transport/planning.ts:112`), a batch where each proposal counts for the next                                                                                                                      | rank candidates, first free, explain                                             | ranking (specialty / fewest trips)                          | `propose(items, candidates, rank, calendar)`: transport's batch loop is the better one | browser patch                                               | medium                              |
| **"Who, day, time" fields**           | `schedule-dialog`, `plan-dialog`, `acceptance-actions`, `order-form`, `order-steps`, `follow-up`. Default time is 09:00 in 4 places, 08:00 in 4, 00:00 in the form                                                                                                                                                  | same 3–4 fields + warning                                                        | engineer choice absent for self-planning                    | `<PlanFields>` + one tenant default start                                              | about 150 lines (est.)                                      | low                                 |
| **An order made for a reason**        | `dock_escalation`, `energy_alert.orderId`, `maintenance_plan.lastOrderId`, `quotation.orderId`, `partner_share.orderId`, `order_request`, `external_id`; condition and both follow-ups keep no link                                                                                                                 | cause → order                                                                    | the cause's own state                                       | `order.origin` + `requestWork()` (opportunity 4)                                       | 4 "already an open one?" queries                            | low                                 |
| **Follow-up order**                   | `createFollowUp` (`follow-up.ts:42`, field), `createFollowUpOrder` (`work-check.ts:566`, office)                                                                                                                                                                                                                    | same customer and units                                                          | who plans                                                   | the same door, origin = the order                                                      | one of them                                                 | low                                 |
| **"It became done / was planned"**    | `customerUpdate()` (`reporter-mail.ts:45`), SQL `statusBecame`+`wasDone` (`rules.ts:84-98`), `checklists.ts:296-303`, automations (`index.ts:36-42`)                                                                                                                                                                | before → after status                                                            | delivery                                                    | name the event once, at the writer (opportunity 2)                                     | 3 of 4 definitions; "keep the two in step"                  | low                                 |
| **By when must we respond?**          | `responseHours` by priority (`triage.ts:44`), shown to the **customer** (`triage-notice.svelte`); contract hours (`contracts/coverage.ts:124`), shown to the office                                                                                                                                                 | report time + hours                                                              | source of the hours                                         | one `respondBy`, asked of contracts, else the default                                  | one rule                                                    | product: which wins                 |
| **Ask Claude, else rules**            | `triage.ts:398`, `work-check.ts:417`, `transport/server/intake.ts:96`                                                                                                                                                                                                                                               | client, timeout, model id, schema, parse, warn, null                             | prompt, schema, fallback                                    | `judge({schema, system, input})` in `#lib/server/ai/`, with a stored answer            | about 80 lines; two in-memory caches that a restart empties | low                                 |
| **Where is the work?**                | `sitesOf()` (`work-record.ts:271`), `engineerSites()` (`auth/engineer.ts:92`), `customerOrders()` (`auth/customer.ts:69`), `checkReferences()` (`order.remote.ts`)                                                                                                                                                  | units' sites, else chosen, else the only one                                     | site scope for contacts                                     | always store the job's site when it is made; the fallback runs once                    | 3 SQL copies of the fallback                                | needs a backfill                    |
| **Hours someone worked**              | `order_time`, `workforce_time`                                                                                                                                                                                                                                                                                      | day, start, end, minutes, correction, travel, distance, text; `payableMinutes()` | order vs project; approval                                  | later: one time entry with an order **or** a project                                   | `sheet()`'s merge                                           | workforce is optional: low priority |
| **Status machines**                   | `orderTransitions`; `parts-shop/model.ts:52`; invoices' `canChange`; `partners/model.ts` choices/outcome; absences' states; transport's inline updates (`driver.ts:103`)                                                                                                                                            | from/to/refusal                                                                  | side effects                                                | copy the _table shape_; no shared engine                                               | little                                                      | an engine would grow callbacks      |
| **Mail after a commit**               | `mailAfterCommit` (lost on a crash), `automation_run` (survives)                                                                                                                                                                                                                                                    | run after commit                                                                 | exactly-once claim                                          | one outbox table; belongs to the write-path slice                                      | automations' own claim code                                 | medium                              |

Looks alike, keep apart: `order_note`, `order_message`, `order_progress.note`, `planningRemarks`,
`customerRemarks`. Five texts, five audiences. Merging them would turn an access rule into a flag.

## 3. Major opportunities

### 3.1 The missing noun is the visit (confidence: high on the concept, medium on the exact schema)

**Observation.** The row says "one engineer, once". Everything built on 24–25 December works around it:

- _Colleagues_ touched 23 app files; _days per engineer_ 36 (+727 lines); two fix commits followed, of 64
  and 27 app files (`git show --stat` of c8bf80f7, ff804b81, 153bd30b, 2df6f5ff). 153bd30b's message: "One read says who
  works on an order on which days". That is a table's job.
- **Not representable:** `order_worker_days` has one range per engineer (primary key order + engineer,
  `orders.ts:138-159`), so "Erik on Monday and Wednesday" can't be stored. Nor can a different start time
  per engineer, which My24 has (`alt_start_time`); the import notes "worker-specific windows collapse"
  (`schema-map.md:16`). A job from Thursday to Tuesday takes the weekend (`daysOf()`).
- **One status for a crew.** Anna presses Start on Monday, so on Tuesday Bob has no "On my way"
  (`fieldActions()` looks only at the status) and his customer isn't told. Whoever completes first closes
  the job for all.
- **State read from a log.** `visitOf()` takes the order's latest `departed`/`work_started` entries, whoever's
  they are, to suggest an engineer's times.
- **A colleague's card can't be dragged** (`week-grid.svelte`: "whose card is the one to drag").
- **The lead is a second truth.** "One who becomes the lead stays here, unnoticed" (`orders.ts:114-117`):
  drag A's job to colleague B and then to C, and B is a colleague again on the server, while the board's
  optimistic `ledBy()` (`board.ts:176`) dropped B.
- **Rules that assumed one engineer broke silently**: bugs 2 and 3 in section 7.
- The predecessor had this noun (`AssignedOrder`), and the schema map recommended `order_assignment`
  (`schema-map.md:48`). I found no document that weighs it and says no.

**Design.** A visit is one person's (or nobody's yet) going to one order on one day.

```ts
visit: { id, orderId, engineerId: number | null,
         startsAt: Instant | null, endsAt: Instant | null,   // null start = still to be planned
         position: number | null,                            // its place in that person's day
         departedAt, startedAt, finishedAt: Instant | null } // what happened
order_time.visitId                                           // hours belong to a visit

// The only writer. Plan, drag, colleagues, days, sequence, trips and undo are all this.
putVisits(tx, orderId, change: { add?, move?, remove? }, { clash: "refuse" | Acknowledged[] })
// The only reader of "who is where".
visitsOn({ from, until }, scope)
// The order row keeps a summary, written in one place from facts.
settle(tx, orderId)  // status, engineerId (first visit's), scheduledFor, scheduledUntil, laborHours
```

`laborHours` already works this way (`addUp()`, `time.ts:103`). `settle()` extends that to the other
columns, so the 103 lines in 54 files that read `order.scheduledFor` keep working, as do installed apps.

The stage follows from facts: rejected/cancelled/completed are the order's own; between accepted and
closed it's _to plan_ (no dated visit), _scheduled_, _on the way_ or _in progress_.

**One change, before and after: "On Tuesday Jan goes instead of Erik" (job Mon–Wed).**

|                            | Now                                                                                                  | With visits                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Can it be stored?          | No: Erik needs two ranges                                                                            | Erik's Tuesday visit gets `engineerId = Jan` |
| What the planner does      | two dialogs, and the nearest fit is wrong                                                            | drags Tuesday's card                         |
| What a developer must know | lead vs colleague, offsets from day one, "no row = every day", stops per day, `movedWindow`, `ledBy` | a visit                                      |
| Undo                       | restores 5 order columns, not the crew                                                               | puts the visit rows back                     |

**The hard cases.**

- _Several days, two engineers, different days:_ rows. Each departs and finishes their own. Finishing the last
  open visit asks for the sign-off; earlier ones offer "Done for today" or "The whole job is done".
- _Rejected report:_ no visits; `decidedAt` and the reason. Today "rejected" is `cancelled` plus a non-null
  `rejectionReason`, decoded in `client-status.ts:49` and `partners/server/sync.ts:47`.
- _Drag and drop:_ one visit moves. For a job of several, "move the whole job" shifts all of them by the same
  days, today's behaviour, and should stay the default.
- _Undo:_ refused once the visit has a `departedAt`, a clearer rule than comparing statuses.
- _Trip:_ accepting an offer adds one visit per stop. Today a crew member joins a three-day job for **all** its days,
  because `setOrderColleagues` clears their days, though the stop is on one.
- **Least convenient: the office sets any of six statuses by hand** (`manualOrderStatuses`; list, bulk, form), without a day
  or engineer. _Completed_ and _Cancelled_ stay facts. _On the way_/_In progress_ by hand marks the current
  visit, making one if there's none. _Scheduled_ without a day no longer exists: it opens the plan dialog, and
  bulk refuses with a reason. **That is a product decision.**
- _Hours typed without entries_ stay on the order, as now.
- _Imported jobs of years:_ the importer makes visits for registered days and days to come only.

**What disappears (est.):** three tables; `crew.ts` 176, `colleagues.ts` 127, `planned-days.ts` 28, `stops.ts` 134,
`worker-days.svelte` 85, `colleagues.remote.ts` 37, and about 300 lines of `appointment.ts`, `board.ts`, `work.ts`,
`trips/write.ts` and the log reads. About 900 out, 400 in. The gain is less the 500 lines than the six
rules for combining them.

**What gets worse.** Prolonging a job is several rows instead of one column. The UI must turn rows back into "Mon–Wed"
and hide the word for the many orders with one visit. The summary is a second copy: it needs one writer and
a spec that recomputes every order. An engineer who worked Monday and was taken off keeps a past visit, so
"may they still open it?" must be decided. The order form edits a single visit and must link away for more.

**Rejected.** (a) _Job and Visit with the order gone_: the number, units, price and customer's view all belong to
the order; renaming it buys nothing. (b) _A separate `request` table before the order_: attractive for the 22 files
that name awaiting acceptance, but the customer's number, photos, units, chat and log would have to move on
acceptance. A decision on the order is enough. (c) _Compute status in SQL everywhere_: loses the index and touches 48 files.
(d) _Crew with date lists, no visits_: fixes "Mon and Wed", not status, actuals or trips.

**When.** Now is the cheapest moment: the tables are two days old.

### 3.2 Let `status` say only how the work stands; name each event once (confidence: high)

**Observation.** `invoiced` is stored twice: as the order's status and as "on an invoice that isn't void".
Two verbs keep them equal (`moveInvoiced()`, 50 lines). The price is paid by everyone else:
"done" needs a set of two (`doneOrderStatuses`/`isDoneOrder`, 81 lines in 35 files), and each
consumer of "it was completed" must remember that voiding an invoice also moves an order **to** `completed`:

- `checklists.ts:296-303` remembers, `reporter-mail.ts:50` remembers, `rules.ts` `wasDone` remembers;
- **automations forgot** (`src/modules/automations/server/index.ts:36-42`): voiding a sent invoice sets off
  every "Completed" automation again, and mails the customer that their job is done.

**Root cause.** The status is both a state and the only name for an event. Consumers rebuild "what happened" from
before and after.

**Design.**

```ts
order.billedAt: Instant | null          // written only by setBilled(tx, ids, at | null, note)
mayEditOrder = (o) => accepted(o) && !o.billedAt

type OrderEvent = "accepted" | "rejected" | "planned" | "moved" | "on_the_way" | "started"
                | "completed" | "reopened" | "cancelled" | "billed" | "unbilled"
// transitionOrder knows the verb: it stores the event on the log entry and passes it to orders.saving.
```

The bell (`entry.event = 'completed'`), the reporter's mail, checklists and automations match the same word.
`customerUpdate()`, `statusBecame()`, `wasDone`, `statusChange()` and the instruction to "keep the two in step" go.

**Before and after: void an invoice.** Now: read orders still invoiced, `uninvoice`, patch `completedAt`, ask six modules, each decides whether
this counts. After: `setBilled(tx, ids, null, note)`; the event is `unbilled`; nobody who waits for `completed` hears it.

**Test through the interface:** void a sent invoice with a "Completed" automation on; expect no new run. Today I expect it to fail.

**Least convenient case.** Materials refuses to bill an order with an unpriced part at exactly this move
(`lines.ts:353`), and tenants may have automations on "Invoiced". Both listen to `billed`. The list needs a
"To invoice / Invoiced" filter, and installed apps still expect `status: "invoiced"`, so portal answers map it for a while.

**Gone:** one status, two verbs, `moveInvoiced`, `doneOrderStatuses` as a set, and the mappings in `client-status.ts` and `sync.ts:58`.
**Worse:** one more column to select where a page asks whether it can still be changed. **Rejected:** deriving
"billed" by asking the invoices module, since every list row needs the answer.

### 3.3 One calendar per engineer, asked by the writer (confidence: high on the gap, medium on the policy)

**Observation.** I count twelve ways to put an engineer somewhere at a time: drag, schedule dialog, planner's phone,
accept with a plan, assistant, order form, bulk assign, quick order, self-planned follow-up, colleagues, days, trip accept.
Two of them check for a clash (`proposals.ts:15`, `trips/server/write.ts:189`). The people-facing ones warn about
absences at most, and none says "already at another job". The same day is "full" at three orders on the board and at
four and a half two-hour jobs in the slots. The board shows absences but not a trip's
reserved time (`engineers.reservations` has one reader, `availability.ts:40`). Transport's drivers are engineers
too, and `transport/server/index.ts` contributes no reservations: someone driving all day is offered for a breakdown.

**Design.**

```ts
interface Booking {
	engineerId;
	day: PlainDate;
	from?: Instant;
	until?: Instant;
	minutes: number;
	source: Subject;
	label: string | null;
} // null: the viewer may not know why
export const bookings = defineCollector<{ engineerIds; from; until; tx? }, Booking[]>(
	"engineers.bookings",
	{ onError: "fail" },
);

const calendar = await calendarOf({ engineerIds, from, until, except, tx });
calendar.clashes(engineerId, span); // Booking[]
calendar.free(engineerId, day, minutes);
calendar.load(engineerId, day); // { booked, capacity } in minutes
```

Visits, absences, trips' travel and transport's drives each contribute. `putVisits()` (or today's `plan`) asks it in the
transaction. Machines pass `clash: "refuse"`. People get the clashes back and may confirm them, so a planner can still
double-book on purpose, in every entry point the same way.

**Least convenient case.** A partial leave has minutes but no clock times (`workforce_absence.minutes`), so it can't be an
interval. That's why a booking has `minutes` and optional times: it counts towards the load and never clashes. Today it
blocks the whole day (`availability.ts:80`).

**Before and after: transport's drivers count as busy.** Now: know `reservations`, and accept that five of the six
capacity rules still ignore it. After: one `contribute(bookings, …)`.

**Gone:** `absences` + `reservations` → one point, `slots.ts`, most of `availability.ts`, `DAILY_CAPACITY`, the assistant's
browser-side gap, `AvailabilityWarning` → `ClashWarning`. **Worse:** planners see warnings they didn't before; the working day
(8–17) becomes a setting someone must keep. **Rejected:** a stored occupancy table: every source would have to keep it in
step, and reading a week of bookings is cheap.

### 3.4 One door for "this needs doing", with its reason (confidence: medium-high)

**Observation.** Twelve places make orders (order form, quick order, portal report, two follow-ups, checklists, condition, docks,
energy, maintenance, quotations, partners). Each keeps the reason its own way or not at all, and four ask "is there
an open one already?" each in their own query (`docks/server/rules.ts:32`, `condition/server/automatic.ts:33`,
`maintenance` by `lastOrderStatus`, `checklists/server/start.ts` `openOrderOf`). Symptoms:

- An engineer's self-planned follow-up writes an `order_request` that was "decided" by themselves, only to ring a bell
  (`follow-up.ts:75-87`: "Keep the office's reports bell").
- A follow-up order names the earlier job in its text only (`work-check.ts:590`), so a repair that took three orders can't be
  followed.
- "The order's entry doesn't say which module made it" (`rules.ts:106`).
- The customer is told "someone responds before …" by priority, while the office's badge counts the contract's hours.

**Design.**

```ts
requestWork(tx, {
  origin: { type: "dock" | "energy_alert" | "maintenancePlan" | "quotation" | "order" | …, id },
  once: "open" | "ever" | "always",      // answers the open order that this origin already has
  draft, accepted: boolean, respondWithin?: Duration,
}): Promise<{ order; made: boolean }>
```

`order.originType/originId` (indexed), and `respondBy` written once, from the contract if one covers it. The order's page
shows the reason with `subjectHref()`. `order_request` stays for the _person_ who reported it.

**Least convenient case.** Condition's rule is "no open order **for this unit**, whoever made it", not "none from me".
So `once` can't serve it; it keeps `hasOpenOrder()`. The door shares the origin and leaves that policy to the caller.

**Gone:** `dock_escalation`, the fake request, one of two follow-ups, two of the four queries, one response rule. About 150 lines
(est.), so this is mostly about answers the product can't give today. **Rejected:** moving each module's link columns out: an
alert's own state (`order`, `done`) is still its own.

### 3.5 Decide what `transport` is (confidence: high on the facts; the choice is the owner's)

It's a second app: a transport and warehouse system for one haulier. The prompt names "AMEX Logistics … Depot Lelystad"
(`server/intake.ts:23`). It has 7 tables, 4,882 lines, and **no import of `#lib/orders`**. It shares customers, engineers (as drivers),
the shells and the log. It has its own trip next to the `trips` module's `trip`, its own status, sign-off (`pod_*`), driver page,
proposals and AI intake. Figures are fixed in code (€36 and €56 a pallet, 62 km/h, `trips.ts:33`). It has 304 lines of unit tests and no
server spec, though CLAUDE.md asks for isolation tests in every section.

- **If it's a demo:** move it to the demo branch. Product decision.
- **If it stays a product:** keep it a separate domain. Don't force pallets into orders. Give it a `bookings` contribution
  (3.3), `propose()` and `judge()` shared with triage, a rename of one of the two trips, and the server spec.

Forcing it onto visits is the attractive idea to reject: a stop loads and unloads goods for someone else's customer, and
half of the module is a warehouse.

## 4. Answers to the questions asked

- **Is the order the right centre?** Yes for what the customer asked, what it's about and what it costs. No for what is
  planned and done: that's the visit. Billing is neither.
- **Rule engines.** I count nine: `orderTransitions`; bell rules (35 rule ids in core and modules, with push on top);
  the reporter's mail; automations; `dailyOrderRun` (2 users); dock door bands; energy alerts; triage and work-check
  judgements; transport proposals. **They shouldn't be one engine.** A gate must refuse inside the transaction, the bell is computed later from
  the log for free, a mail must go out once and survive a crash, a daily run needs candidates. They should share **the
  event's name** (3.2), **the door for work** (3.4) and **the judge** (section 2).
- **Three ways to look at work.** Two of three are one thing. The planner's pages (1,117 lines) use the office's
  `getOrder` and repeat the board's day and the schedule dialog. Because they are core, planning still works with the
  `schedule` module off: that switch hides a view, not a capability. The engineer's portal is different: own scope, own verbs,
  own audience. With `visitsOn()` and `<PlanFields>`, board, planner's day, map, "My work" and the customer's calendar are five layouts of one query.
- **Extension points of `orders/extensions.ts`.** Essential: `costs`, `adjustPrices`, `tag`, `workOrderParts`, `saving`, `units`, `form`,
  `points`, `next`; `findings` is fine with one user. Showing a missing concept: `created` (one user, automations, which then reads the
  status back) and `hoursChanged` (one user, partners) are events (3.2); `committed` (one user, invoices, but 18 calls in 15 files to
  remember) is the change feed's job. Outside the file, `absences`, `reservations` and `portal.visitSequence`, with one contributor each,
  are the calendar and the visit.

## 5. What is excellent and should survive

- **`orderTransitions` + `transitionOrder()`**: who, from, to, refusal and log action in one table that buttons read too. The
  proposals add rows and move some to visits; the shape stays.
- **`readWorkRecord()` and its `audiences` table**: a key an audience may not see isn't in the type.
- **`createOrders()`** as the only maker of orders: that's why 3.4 is cheap.
- **Recheck in the transaction** (`acceptProposal`, trips' `accept`, `orderPlan` with `automatic`), with consent tied to the window the volunteer saw.
- **"Code reckons, the model judges, a person decides"**, and the page works without a key.
- **Automations' claim, revision and snapshot**: the one mail in this slice that survives a crash.
- **`movedWindow()`** shared by the server and the optimistic board. Undo's honesty about what can't be undone ("customer_told").
- **`engineerOrders()` as the only scope**: adding colleagues changed one function and every gate followed.

## 6. The radical question

I'd start from the calendar and not from the order. A visit is a promise about a person's time, then a record of it: planned, on the
way, there, done, signed, billed. An order is the folder that says why. **The problem everyone treats as given is
"which status does this order have?"** Nobody would set a status. People would say what happened (accept, plan, leave,
finish, bill), and the status would be the sentence the system makes of it. Undo, colleagues, days, trips, "who is free", the board, the map and the
engineer's list would then be the same few rows, seen from the order, the person or the day.

If only one change is made: the visit.

## 7. Bugs met on the way (by reading; none was run)

1. **Voiding a sent invoice mails the customer again.** `moveInvoiced()` calls `saveOrderParts({kind: "decision", before: invoiced, status: completed})`
   (`orders/server/lifecycle.ts`), and automations queue on any status change with a random key (`automations/server/index.ts:32-42`), so "Completed" automations run again. `claimRun()`
   (`server/engine.ts:182`) only checks that the automation and customer are unchanged, so it doesn't stop them. Only tenants with such an automation are affected; I found no test that covers it.
2. **A checklist completed by a colleague is recorded as the lead's.** `checklists/server/field.ts:170-171`: "The engineer's own order (the scope):
   its engineer is them", true until colleagues came. `completedBy` names the inspector on the record and goes to the condition module.
3. **An engineer's open orders differ by page.** The list and hover card count orders they lead (`engineers.remote.ts:39,101`), their page also those as colleague (`:174,194`).
   Their "hours last month" are all hours of the orders they lead, a colleague's too (`:185-201`).
4. **Transport's drives are invisible to availability** (3.3), and its proposals ignore absences.
5. **A colleague who led for a while comes back** after the next move (3.1). Possibly intended on the server, but the board shows otherwise until it refreshes.

## 8. What I read and what I didn't

**Read in full or nearly:** `orders/server/` except `photos`, `documents`, `supplier-costs`, `types`, `units`, `notes`, `messages`, `work-order-pdf`; `lifecycle`, `appointment`, `extensions`, the
detail cards for planning and acceptance, `order-steps`; `engineers.remote.ts` and extensions; schedule's server, board and dialog; trips' server; workforce's
server; map's day query; automations' server; transport's model, planning, trips, driver, intake; the planner's remote and
main pages; the engineer portal's remote, `work.ts` and order page; the engineer and customer scopes; docks', energy's, condition's and maintenance's order rules;
partners' sync and shares; invoices' billable, issue and void.

**In part:** `orders.md`, the lifecycle, work-record, engineer-scope, notifications and module-3 plans, the My24 schema map and parity, `shltr-domain.md`; `customers/` (site summary and file list); assistant page; `order-form`.

**Not read:** order statistics, type settings, most of `customers/` (budget, sites, portal access), workforce, automations and transport
UI, the schedule calendar's components, transport's warehouse, most tests.
