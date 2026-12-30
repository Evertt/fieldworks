# Slice `assets`: what the app knows about equipment, and what is measured or checked on it

Branch `develop`, f29e6e3c. Read only; nothing was run except read-only shell commands. "Read" below
means I traced it in the code, not that I executed it. Paths without a prefix are under
`src/modules/`. Line counts are `wc` of git-tracked files without tests, messages, JSON and `docs/`:
checklists 7,398, condition 7,516, maintenance 2,383, energy 10,655, docks 4,003 (31,955 together),
and `src/lib/equipment` about 5,200.

---

## 1. How the slice really works

### The shared chain

All five modules do the same thing: _something is observed on an asset, held against a norm, and may
call for work_. None of them says so. Each has built the chain for itself, and each stops at the
moment the order is made.

```
asset or part ──► observation ──► judgement ──► finding ──► order ──► (what its completion does back)
  5 shapes         5 tables        TS + SQL      1 of 5        5 rules     nothing, in 4 of 5
                                                 stores it     for "did we
                                                               already?"
```

|                          | checklists                                                                                                              | condition                                                                                                                                                    | maintenance                                                                                                | energy                                                                                                               | docks                                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Asset / part**         | unit on an order (`order_unit`); part = template point, by id without a key (`checklists/server/schema.ts:127,184-194`) | unit or `component`; `component_checkpoint` → template point, by id without a key (`condition/server/schema.ts:27,55`)                                       | unit (`maintenance_plan.equipment_id`)                                                                     | `energy_site` → `energy_zone` → `energy_door` / `energy_consumer`, unit optional (`energy/server/schema.ts:130,160`) | `dock_position`: site, door unit?, leveller unit?, location? (`docks/server/schema.ts`)          |
| **Observation**          | `checklist` + `checklist_result`                                                                                        | `unit_condition` + `condition_defect` (drafts: `condition_point_defect`)                                                                                     | time passing                                                                                               | `energy_reading` (15 min), `energy_door_event`                                                                       | `dock_event`, folded into `dock_state` + `dock_session` by `applyEvent()` (`docks/model.ts:164`) |
| **Norm**                 | `inspectionStatus()` in TS, again in SQL (`checklists/server/inspection-sql.ts:23-47`)                                  | NEN 2767 (`condition/nen2767.ts`), `concernOf()` / `rolledUpStatus()` (`condition/model.ts:140,191`), again in SQL (`condition/server/status-sql.ts:88-193`) | `dueForAutomaticOrder()` (`maintenance/model.ts:101`), again in SQL (`maintenance/server/automatic.ts:29`) | `zoneBreaches()`, `doorBreaches()` (`energy/model.ts:315,354`), thresholds per zone and door                         | `doorBand()`, `doorAlertDue()` (`docks/model.ts:273,286`), fixed at 40/60 min                    |
| **Finding**              | not stored (`nok` rows)                                                                                                 | not stored (`concern = critical`)                                                                                                                            | not stored (a due plan)                                                                                    | **stored**: `energy_alert`, unique key per occurrence, status open/order/done (`energy/server/evaluate.ts:157`)      | half stored: `dock_state.door_alert`, log entries, `dock_escalation`                             |
| **Order made by**        | a person, `startChecklist()` (`checklists/server/start.ts:51`)                                                          | daily, `planCriticalUnits()` (`condition/server/automatic.ts:123`)                                                                                           | a person or daily, `orderPlan()` (`maintenance/server/orders.ts:40`)                                       | a person, `orderAlert()` (`energy/server/alerts.ts:92`)                                                              | the rule, at once, `checkDoor()` (`docks/server/rules.ts:48`)                                    |
| **"Did we already?"**    | an open order **of that type** on the unit (`start.ts:27`)                                                              | **any** open order on the unit (`automatic.ts:29`)                                                                                                           | this plan's **last** order isn't finished (`model.ts:84,107`)                                              | the alert's **status** (`alerts.ts:107`)                                                                             | an open order **this rule made** on the door (`rules.ts:31`)                                     |
| **Completion does back** | sets `valid_until`, only for `kind = inspection` (`field.ts:178`); fires `checklists.completed`                         | only through a checklist on that order (`conditions.ts:298`)                                                                                                 | nothing: the plan moved when the order was _made_ (`orders.ts:80-84`)                                      | nothing: the alert says "order" until someone clicks Resolve (`alerts.ts:121`)                                       | nothing                                                                                          |

Core has two more "finding → order" paths: `createFollowUpOrder()`
(`src/lib/orders/server/work-check.ts:569`; keeps no link to what it was for, and makes another order
on each call) and `src/lib/orders/server/follow-up.ts:70`. `createOrders()` has 11 callers in app
code; five are in this slice, with five different rules.

None of the five contributes to `orders.saving` to learn how the order ended. Only checklists listens
there, to _refuse_ a completion while a checklist is open (`checklists/server/checklists.ts:280`).

### Three flows, end to end

**A. A completed checklist changes the condition and proposes an order.**
`completeChecklist()` (`checklists/server/field.ts:152-211`) runs in one transaction: updates the
checklist, logs it, and calls `save(checklistCompleted)`. Condition's `recordChecklistConditions()`
(`condition/server/conditions.ts:298-410`) then writes one `unit_condition` for the unit with every
rejected point as a defect, _and one more per component_ with that component's defects and photo rows
again (:379-392; the schema says "it has its photos twice, of the same files", `schema.ts:201-202`),
and deletes the drafts. A failure anywhere rolls back all of it; the photo files go only after commit.
A second completion is refused. The order is a separate step: the nightly automatic plan, or the
planner accepting the work check's proposal.

**B. An event comes in and becomes an alert, an order and a live screen.**
`/ingest` → `jsonIngest()` (`src/lib/server/modules/integrations.ts:59`), as the system in the token's
tenant.
_Energy_: `storeBatch()` (`energy/server/ingest.ts:79`), one transaction. A resent reading replaces
the old one, a resent door event is dropped, and an alert's unique key makes it once per opening, per
zone and hour, or per zone and day. After commit it announces, and `watchEnergy` pages refresh. Safe
to send twice.
_Docks_: `receiveBatch()` (`docks/server/feed.ts:16`), one transaction for the events (duplicates by
event id, late ones recorded but not applied), then `checkDoors()` in a transaction per dock. A crash
in between heals by itself, because the rule re-derives from the state on the next batch, heartbeat
or daily run. A silent feed leaves an open door unseen until then; the docs say so.
_What is missing in both_ is the way back: nothing hears that the order was done or cancelled.

**C. A maintenance plan makes tomorrow's order.**
`runDaily()` (`src/lib/server/jobs/daily.ts:46`) → `dailyOrderRun()`
(`src/lib/server/jobs/automatic-orders.ts:39`) → `orderPlan()` per plan, each in its own transaction:
check again, `createOrders()` (which makes the draft checklist through `orders.units`), move
`next_due_on`, log. Customer mail goes after, outside the transaction, and isn't retried. Running it
twice is safe. The plan moves **when the order is made**, so a cancelled order silently skips a whole
interval. The doc accepts this for deletion ("Deleting that order later doesn't move the plan back;
the office can edit the due date", `docs/plans/maintenance-plans.md:35`) and doesn't mention
cancelling.

### Where state or a rule lives twice

- **Rules in TS and in SQL**: inspection status, condition roll-up, plan due. In two cases the TS half
  has no caller left outside tests: `rolledUpStatus()` / `componentStatus()` and `nextDueBucket()`
  (grep over `src` without specs finds only definitions and comments).
- **Defects and photo rows**: once on the unit's condition, once on the component's.
- **"When is the next inspection"** has three answers: `maintenance_plan.next_due_on` (moves when
  ordered), `checklist.valid_until` (set when completed) and `yearStateSql()` ("done this year",
  `checklists/server/assets.ts:43`). A plan may be of type inspection, and the two never inform each
  other. The domain plan promised it: "With maintenance on: completing a checklist advances the
  unit's next due and sets inspection validity" (`docs/plans/shltr-domain.md:1399`). Only the second
  half was built.
- **A door that opens and closes** is modelled in energy and in docks (opportunity 4).

### Trees of "things in a building"

1. customer → site → `equipment_location` → `equipment` → `component`
2. energy site (1:1 with the site) → zone → consumer / door
3. site → dock position → door unit, leveller unit
4. type side: category → checklist template → group (text) → point

So a _place_ exists twice (location, zone) and a _thing_ five times (unit, component, consumer,
monitored door, dock). **One generic asset tree would not pay.** `equipment.serial_number`, `model`,
`manufacturer`, `installed_at`, `warranty_until` and `category_id` are all NOT NULL
(`src/lib/server/db/schema/equipment.ts:98-128`), and three of the demo's five monitored doors and
most consumers are deliberately no unit. A typed-node tree would make those nullable and move every
rule about them into code. What pays is smaller: part kinds (opportunity 2) and doors as units
(opportunity 4).

### The other questions put to this slice

- **Energy, essential or accidental?** By area: setup CRUD 1,694; overview 2,172; figures, timeline,
  site summary and remotes 1,163; model, schema, display and access 1,170; demo and simulation 1,531;
  asset register 914; alerts, evaluation and thresholds 781; ingest 391; portal and dashboard 331;
  report 243; zone page 171; settings 84. Essential: readings, door events, thresholds → alerts, kWh,
  euros, CO₂ and door loss against the previous period. There is no weather. Accidental: its own
  site/zone/door CRUD, its own alert lifecycle, and the asset register.
- **Checklists and condition, essential or accidental?** Essential: templates, answers, NEN 2767,
  history. Accidental: the seam between them (opportunity 2).
- **Due dates.** "When is it next due": `advanceDueDate()` (`maintenance/model.ts:21`), `validUntil()`
  (`checklists/model.ts:216`), `yearStateSql()`, and automations' date rules
  (`automations/server/engine.ts:271`). `addWorkingDays()` (`condition/model.ts:254`) only writes a
  date into an order's text. "Make an order for it": the five rows above. Yes, they can be one:
  opportunities 1 and 3.
- **Simulations** are well placed. `runSimulations()` (`src/lib/server/simulation.ts:94`) claims an
  interval and hands made-up batches to the real ingest functions. Isolation is a `simulation` row
  that only the seed inserts (`src/lib/server/db/seed/index.ts:221`); without it the remotes answer 404. The one leak is energy's asset register (section 7).

---

## 2. Repeated solutions

| Underlying problem                                      | Implementations                                                                                                                                                                                                           | What they share                                | Differences that must stay                                               | Share what, owned by whom                                                                            | What goes away                                                                                   | Risk                     |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------ |
| **Is there already an order for this?**                 | `checklists/server/start.ts:27`, `condition/server/automatic.ts:29`, `maintenance/model.ts:84,101` + `server/automatic.ts:29`, `energy/server/alerts.ts:107,137`, `docks/server/rules.ts:31`; none in `work-check.ts:569` | one open order per reason                      | condition accepts _any_ open order; checklists reuses the order it finds | a finding with a key and a topic; core orders                                                        | 5 rules, `dock_escalation`, `last_order_id`, alert status/order columns, `dock_state.door_alert` | medium: migration        |
| **Daily "make orders for what's due"**                  | `condition/server/automatic.ts` (147), `maintenance/server/automatic.ts` (101) + `orders.ts` (94), over `dailyOrderRun()` (65); docks' daily check                                                                        | candidates → check again → create → report     | who is mailed; the settings                                              | the run stays in `jobs/`, over findings                                                              | the candidate queries' "not already ordered" halves                                              | low                      |
| **The TS/SQL twin of a status rule**                    | inspection (`inspection-sql.ts` 50), condition (`status-sql.ts` 224), plan due                                                                                                                                            | dates against today, scores against thresholds | lists need SQL, so SQL stays                                             | keep the SQL; delete the TS half where only tests use it, and test the SQL with literal expectations | `rolledUpStatus`, `componentStatus`, `nextDueBucket`                                             | low                      |
| **What an inspection found**                            | `checklist_result`, `condition_point_defect`, `condition_defect` ×2, `condition_defect_photo` ×2                                                                                                                          | point, element, grade, photos                  | office records without a template                                        | one record (opportunity 2)                                                                           | 2 tables, the copy at completion                                                                 | medium                   |
| **What checks a part**                                  | `component_checkpoint`, `shop_product_checkpoint` (both "by id without a key"), hand-made per unit (`condition/server/components.ts`)                                                                                     | part ↔ point ↔ article                         | a unit may differ from its category                                      | a part kind of a category (opportunity 2)                                                            | two loose link tables, per-unit entry                                                            | medium                   |
| **Next time it's due**                                  | `maintenance/model.ts:21`, `checklists/model.ts:216`, `checklists/server/assets.ts:43`; three constants of 30 days (`EXPIRING_DAYS`, `SOON_DAYS`, `defaultLeadDays`)                                                      | interval, last time, horizon                   | schedule rhythm vs validity from completion                              | a recurring obligation of a unit (opportunity 3)                                                     | two of three "next" answers                                                                      | medium                   |
| **When was a door open**                                | `openings()`, `minutesOpenBetween()` (`energy/model.ts:214,238`); `doorOpenSince`, `closeDoor()` (`docks/model.ts:149,209-222`)                                                                                           | open/close pairs, minutes so far               | docks folds live; energy reads history                                   | the pure functions first (opportunity 4)                                                             | one of the two                                                                                   | low                      |
| **Door too long open → alert**                          | energy per door (4-10 min in the demo), docks fixed 40/60                                                                                                                                                                 | threshold, once per opening                    | thresholds, wording                                                      | one finding kind with thresholds per door                                                            | one mechanism                                                                                    | low, after opportunity 1 |
| **Is this unit at this site; which units may I choose** | `energy/server/parts.ts:60-108` and `sites.ts:254-264`; `docks/server/docks.ts:151-162,174-230`                                                                                                                           | unit of the tenant, at the site, code free     | —                                                                        | `unitsAtSite()` and `unitAtSite()` in `#lib/equipment/server`                                        | about 80 lines                                                                                   | low                      |
| **A site's summary**                                    | `server/site-summary.ts` in four modules, 489 lines                                                                                                                                                                       | units at the site, group by, columns           | the figures                                                              | the scaffold in core's site report                                                                   | perhaps 120 lines, and one drift (section 7)                                                     | low                      |
| **Order status sets**                                   | `finishedStatuses` (`maintenance/model.ts:84`), `plannedStatuses` (`condition/server/status-sql.ts:30`)                                                                                                                   | "done with", "in hand"                         | —                                                                        | core's lifecycle; the earlier review's X1, **half solved**                                           | 2 copies                                                                                         | none                     |

Looks repeated but should stay separate: the two ingest formats (`jsonIngest()` already holds what is
common), the settings pages (`src/lib/modules/settings/`), and the timelines (three contributions to
one good contract).

---

## 3. Major opportunities

### 1. Give "a reason for work" a record of its own: the _finding_

**Observation.** Five modules each decide that work is needed and whether it was already ordered, by
five rules (table above), and none hears how the order ended. Consequences today:

- Condition's automatic planning makes the same order again every day after the last one is completed
  (section 7, bug 1).
- A cancelled maintenance order skips an interval without a trace.
- An energy alert says "order" forever, also when that order was cancelled or deleted.
- The work check's follow-up has no memory at all.

**Root cause.** The occurrence ("this inspection expired on 1 March", "this door opened at 10:02")
has no identity. Only energy gave it one (`zoneAlertKey()`, `doorAlertKey()`,
`energy/model.ts:292-303`), and energy is the module whose alerts can't be raised twice.

**Design.** Generalise what energy has, in core, next to orders:

```ts
// core table; optional references as usual
finding {
  id, organizationId,
  kind,        // "maintenance.due" | "condition.critical" | "inspection.expired" | "energy.door" | …
  key,         // the occurrence; unique (organization, kind, key)
  topic,       // what may have one open order at a time; partial unique index where state = 'ordered'
  customerId, siteId?, equipmentId?,
  severity, facts /* json, the kind's own schema */, at,
  state,       // open | ordered | settled | dismissed
  orderId?, settledAt?
}

defineFindingKind("condition.critical", {
  facts: v.object({ … }),
  text: (facts) => ({ title, detail }),            // list, bell, timeline, order description
  order: (finding) => OrderDraft,
  covered?: (tx, finding) => Promise<boolean>,     // condition: any open order on the unit
  stillTrue?: (tx, finding) => Promise<boolean>,   // asked when its order is done
});

observe(tx, kind, found[]);                        // insert, or update the facts while it's open
orderFindings(tx, ids, by: "person" | "rule");     // the only way from a finding to createOrders()
```

Core settles findings itself from `orders.saving`, whose `OrderMutation`
(`src/lib/orders/extensions.ts:186-199`) already tells apart decision, undo, delete and restore:
_done_ → settled, or open again if `stillTrue`; _cancelled or deleted_ → open again; _undo or restore_
→ ordered again. **A rule orders a finding only once.** After that it is a person's to order again or
dismiss. That sentence makes the daily loop impossible.

Unit status ("Kritiek", "Gepland") stays derived, as the domain plan has it (`shltr-domain.md:776,797`).
A finding is an event with a life, not a status.

**Tried on the least convenient cases.**

- _Maintenance_: with a monthly plan and 60 days' lead, two occurrences are due at once. Keys
  `plan:12:2027-03-01` and `…-04-01`, topic `plan:12`: one open order at a time, which is exactly
  today's rule (`model.ts:93-100`). The rhythm still runs from the previous due date. The due list
  stays a list of _plans_, because it looks 90 days ahead, so maintenance gains less than the others.
- _Condition_: a planner's own order on the unit must count, hence `covered`.
- _Energy, a zone without a unit_: the order is a survey at the site, as now. `measured` grows while
  the alert is open, hence "update the facts while open".
- _Docks' amber notice_ calls for no work: a kind without `order`.

**One change, before and after.** "When a breakdown order for a dock door is cancelled, show the door
as still needing attention." _Before_: `docks/server/rules.ts` (a new state beside `dock_escalation`),
a contribution to `orders.saving`, a migration, the board's list, the bell rule and the wiki, and the
same again for energy. _After_: nothing; it is what every finding does.

**What disappears.** Five dedupe rules → one index. Table `dock_escalation`; columns
`energy_alert.status/order/done_at`, `dock_state.door_alert`, `maintenance_plan.last_order_id`. The
seven server files concerned are 785 lines (condition/automatic 147, maintenance/automatic 101 and
orders 94, docks/rules 131, energy/alerts 149, checklists/start 98, jobs/automatic-orders 65). My
estimate is about 330 left in modules plus 250-300 in core, so **the gain is guarantees and concepts,
not lines**. One "needs attention" list, one bell rule and one timeline source become possible, and a
sixth module gets them for free.

**Trade-offs.** A core table that modules fill; JSON facts instead of columns; `energy_alert` rows to
migrate. `measured()`'s refusal to delete a zone with alerts must ask findings.

**Rejected.** (a) _Only a link `order_reason(order_id, key)`_, with needs still derived: about a third
of the work. It fixes the loop and gives the way back, but has no "dismissed" and no list. **It is a
good first step** if the whole is too much at once. (b) _Automations' run table_
(`automation_run`, unique per automation, order and key): the best existing "once per occurrence", but
it hangs from an order, and here the order comes last. (c) _Fix each module_: five times the
`orders.saving` work, and the sixth starts over.

**Confidence: high** on the diagnosis, **medium-high** on the shape. Raised by porting docks and
condition first and seeing whether `covered` and `stillTrue` suffice.

### 2. Checklists and condition are one module, with one record of an inspection

**Observation.** They only `enhance` each other, yet meet in **11 extension points**: seven of
checklists' that condition fills (`checklists/api/extensions.ts:26,71,111,131,156,178,189`) and four
of condition's that checklists fills (`condition/api/extensions.ts:60,84,93,150`). Of the commits that
touch at most five modules, 33 change both (98 touch checklists, 80 condition). Because neither may
depend on the other, their links are "by id without a key" (`condition/server/schema.ts:51-53,153,171`),
an engineer's grade lives in a draft table until completion copies it, and a component's defects are
stored twice.

**Root cause.** The seam runs through one fact. "Point 7 was rejected, seriously, on the spring, with
this photo" is one observation, split over two modules by who invented the field. A second concept is
missing: the **part kind**. Every "Sectionaaldeur" has a spring set checked by the same two points and
replaced by the same article, but components, points and articles are entered by hand per unit
(`condition/server/components.ts`).

**Design.**

```
inspection        order?, unit, template?, kind, completedAt/by, validUntil, remarks, advice
inspection_point  inspection, text, result, remark, partId?, severity?, extent?, intensity?
inspection_photo  point
element_score     inspection, partId? (none: the unit), score      // written at completion
part_kind         category, name, article?      + part_kind_point (template point, a real key)
part              unit, part_kind?, number, name                   // today's component
```

NEN 2767 stays the pure function it is. An office correction is an inspection without an order or a
template, whose points are the defects. A category's part kinds give each new unit its parts.

**Tried on the least convenient case**: Salvo has checklists and _not_ condition
(`src/lib/server/db/seed/index.ts`, `salvoModules`). So scoring becomes a setting of the one module.
**Product decision**: condition is no longer sold as a separate switch. The other hard case, a record
outliving its order, turns out not to exist: an order or unit with a completed checklist can't be
removed (`checklists/server/checklists.ts:224-232,282-294`).

**One change, before and after.** The domain plan leaves waiting: a component's own inspection
interval. _Before_: a field in condition, the date in checklists, a twelfth point to carry it, and
both SQL files. _After_: a column on `part_kind` and a line in one query.

**What disappears.** 11 points and most of 345 lines of `api/extensions.ts`; `condition_point_defect`
and `condition_defect` as separate tables, and the copying in `recordChecklistConditions()`;
`point-defects.ts` (158); the slots between them (314 lines) become plain components. With
`element_score` in the same module, `status-sql.ts` can read the latest scores without correlating
across modules. I expect 1,000-1,500 lines of about 14,900, not more: both modules are mostly real UI.

**Trade-offs.** The largest migration here; photos and history must survive. Do it after 1.

**Rejected.** _`requires: ["checklists"]`_, which the domain plan itself recommended ("Connect without
work orders has no input", `docs/plans/shltr-domain.md`, §4 on `components`). It gives real keys
cheaply, but the seven points in the other direction and the double record stay. It is the fallback.

**Confidence: medium-high.** Raised by drafting the migration on a copy of the staging data.

### 3. One calendar of recurring obligations per unit, moved by the work itself

**Observation.** Three answers to "when is the next inspection" (section 1). The equipment list and
the site report show both, side by side.

**Root cause.** Maintenance plans record what was _ordered_, checklists what was _done_.

**Design.** Generalise `maintenance_plan` to an obligation: unit, order type, template?, interval,
`basis: "schedule" | "completion"`, `next_due_on`, `last_done_on`. Completing the work (finding
settled as done, or a completed checklist of that kind on the unit, whoever ordered it) sets
`last_done_on`. On `schedule` the next date keeps today's rhythm, honouring the written reason "so a
late visit doesn't shift the rhythm". On `completion` it is the legal validity. Validity is then read
from the obligation, and the lead time is one setting.

**Least convenient case**: an inspection by another firm, or done early on a breakdown order. Today
the first can't be recorded without an order, and the second leaves the plan untouched. Here, someone
sets `last_done_on`, or the checklist does.

**One change, before and after.** "Remind the customer six weeks before an inspection expires."
_Before_: maintenance mails about plans, checklists knows the expiry, so a new daily job. _After_: the
obligation's reminder.

**What disappears.** Two of three answers, two of three 30-day constants, one of two "next" columns.
Small in lines (150-250), large in meaning. **Trade-off**: tenants with checklists but no maintenance
still need validity, so the obligation belongs to core equipment or to the merged module of 2.
**Rejected**: only letting `checklists.completed` advance the plan; that syncs two dates instead of
having one. **Confidence: medium.** Raised by asking the client whether an inspection plan's date and
the certificate's date may ever differ.

### 4. A monitored door is a unit, and its openings are one stream

**Observation.** Energy and docks each take open/close events for doors, compute time open, and alert
with their own thresholds. Energy's own comment says its `D-05` "is Salvo's DOCK 05"
(`energy/server/riedel.ts:338`). Only energy puts openings on the unit's timeline; docks contributes
neither `timeline` nor `figures` (`docks/server/index.ts:21-27`).

**Design.** `door_opening(equipment_id, opened_at, closed_at)` with the equipment, written by
whichever feed sees the door. Energy derives loss from it, docks its bands, the timeline shows it
once, and there is one finding kind with thresholds per door. A zone becomes an `equipment_location`
with a meter.

**Least convenient case, and why this ranks last**: doors that are no unit. Three of the demo's five
have none, and equipment requires a serial number and dates. Setup would have to create a unit, or
those columns loosen. In the demo data the two modules watch _different_ sites (docks: Weggemans and
Lelystad; energy: Riedel), so the overlap is stated, not yet lived.

**One change, before and after.** "Show how often each dock door opened this month." _Before_: energy
has it for its doors; docks needs its own query and card. _After_: one query.

**Do now, whatever happens to the rest**: share the pure `openings()` functions. **Defer** the table
until the real Salvo and P1 feeds are known (open questions 16 and 17 of the domain plan).
**Rejected**: merging docks and energy; sessions, keys and beacons have nothing to do with kWh.
**Confidence: medium-low.** Raised by one customer having both.

---

## 4. What is excellent and should survive

- **`condition/nen2767.ts`**: the norm as pure functions in one file, no database, no UI.
- **`applyEvent()`** (`docks/model.ts:164`): a pure fold from event to state. Replay, simulation and
  tests all use it.
- **Energy's alert keys with a unique index**: idempotent by structure instead of by care. It is the
  seed of opportunity 1.
- **`jsonIngest()`**: one door for machines, with one set of refusals and the token as the tenant.
- **`dailyOrderRun()` and its "check again inside the transaction"**: two runs at once can't double.
- **Docks' rules re-derived from state after each batch**: a crash heals without a retry queue.
- **Template points copied into the checklist**: a later template never rewrites an inspection.
- **`createOrders()` as the single door**: maintenance's order gets its checklist without either
  module knowing the other.
- **Simulation through the real ingest path**: the demo tests production code all day.
- **Telemetry announced but not logged**: the activity log stays about people's decisions.

---

## 5. The radical question

From scratch, the root would be five nouns in core: **asset, observation, norm, finding, order**. A
module would bring only a way to observe (a form, a feed, the calendar), a norm and its wording. A
checklist, a meter, a dock and a date would differ in how they observe and be identical after that.

The "given" problem that would be gone is **"did we already make an order for this, and did it
help?"** Today five modules answer the first half differently, and nobody answers the second.

I would _not_ build the generic asset tree or a generic observations table. Readings, answers and dock
sessions have nothing in common worth a shared table. The unity starts at the finding.

---

## 6. What I read, and what I didn't

**Read**: the brief and skill; `docs/agents/{kit,modules,orders}.md`; both plans; the relevant parts
of `shltr-domain.md`; both feeds' docs; all five schemas; the server code of all five modules that
decides, records, ingests or orders; their models; simulations, jobs, integrations; the equipment
timeline and extension points; automations' engine; the work check and follow-up; the order lifecycle
hooks; the portal checklist's draft and remotes; condition's automatic and status specs.

**Not read, or only skimmed**: most Svelte UI (energy `overview/`, docks `board/`, most dialogs and
slots); most seeds and tests; wiki pages; QR, label, category and document code in
`src/lib/equipment`; contracts' billing periods; `equipment-masonry.md` beyond a skim. Line estimates
for what would disappear are judgements, not measurements. Nothing was run.

---

## 7. Real bugs met on the way

All found by reading; none reproduced by running.

1. **Automatic planning of critical units repeats every day.** An expired inspection makes a unit
   critical (`condition/model.ts:142`, `condition/server/status-sql.ts:136-146`). The daily run then
   makes an order of type `maintenance` (`condition/server/automatic.ts:138`), so its checklist is of
   kind maintenance, whose completion sets no `valid_until` (`checklists/server/field.ts:178`), and
   the status reads only `kind = 'inspection'` (`checklists/server/inspection-sql.ts:37`). Once that
   order is completed, the unit is still critical and has no open order, so the next run makes
   another, and so on. The same follows when the order is cancelled, and for a critical component that
   none of the checklist's points check (`conditions.ts:385-387` skips it).
   `condition/tests/unit/server/automatic.spec.ts:155` only repeats the run while the order is open.
   Only for tenants with automatic planning on (off by default, `condition/server/schema.ts:251`).
   Small fix: order an inspection when the inspection is the reason. That does not cover cancelling;
   opportunity 1 does.
2. **A real tenant would see invented power figures.** Energy's asset register computes each
   consumer's kW in the browser from a random formula (`energy/simulation.ts`, `assetPowerKw()`), and
   does so _also without a simulation_: `simulation ? simulation.running : true`
   (`energy/routes/(app)/[site]/assets/+page.svelte:43-49`). A chip does say it is a demonstration
   (:67). The register is 914 lines, and its extra columns can only be set by the seed. Gate it on the
   simulation row, or remove it. **Product decision.**
3. **An energy alert whose order is deleted is stuck.** The reference is cleared
   (`energy/server/schema.ts:258`) but the status stays "order", so the list shows neither the order
   nor "Make order", only Resolve (`energy/overview/alerts-list.svelte:82-107`).
4. **Off by one day**: maintenance's site summary counts a plan as due on the horizon itself
   (`<= 0`, `maintenance/server/site-summary.ts:104`); the rule, the due list and the daily run use
   "before" (`maintenance/model.ts:65,106`).
5. **Docs behind the code**: the simulation bar ticks every 5 s according to `docs/agents/modules.md:90`
   and `energy/docs/ingest.md:122`, and the cron every minute according to `ingest.md:121` and
   `docks/docs/salvo-events.md:7`; the code says 15 seconds
   (`src/lib/components/simulation/simulation-bar.svelte`) and 15 minutes (`wrangler.jsonc:30`).
