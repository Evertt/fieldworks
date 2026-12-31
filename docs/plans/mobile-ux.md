# Fieldworks on a phone, from defect to resolution

What's still open for the phone apps, the decisions behind it, and the rules for building it. Claude and Astra each
reviewed the app in December 2026 and merged their plans into this one. Status checked on 31 December.

**An engineer should be able to inspect a door, put the phone away halfway through, finish the visit and leave without
reconstructing anything in the van.** A planner should know which promise is at risk. A customer should know what failed,
what was done and who still owes them an answer.

**Built, and no longer described here:** the repairs of the visit as it was, with one screen where both people sign, the
visit's overview with its progress, the review of the hours, and creating an order safely (steps R1–R8, H1, H2, F2, F6, P4
and M2). The full first plan is in git history before 31 December 2026.

## The order

| Release                            | What people notice                                                                                                        | Open steps           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| 2. A trustworthy visit             | A visit ends with a receipt and the next stop                                                                             | F1, H7               |
| 3. A dependable working day        | A visit works without a connection, signing included. Larger text and VoiceOver work, and the Dutch reads well everywhere | O1–O7, M1, M3–M5     |
| 4. A complete service loop         | The planner sees the most urgent first. Every rejected point has an owner. The customer opens the app on the answer       | P1–P3, P5, P6, C1–C6 |
| 5. An exceptional day in the field | An inspection guides you point by point, if a test with engineers shows that it helps                                     | F3–F5, M6            |

A release says when the whole of it should be ready, not when its work may start. O1, P1, P2 and M3 depend on nothing. What
the first company runs into ([architecture-recommendation.md](architecture-recommendation.md), step 4) may change the order.

Small steps: F1, M5, P2 and P3. Large: O3–O7, P5 and P6. The others are in between. Partly there already: F5 (a rejected
point has its grade and photos), P2 (the proposal fills in the dialog), P6 (a follow-up order can be made from a finding) and
C6 (earlier findings show on arrival).

## To check before customers use the app

- Large text, and the bars that shrink on iPhone or slide away on Android with VoiceOver and TalkBack. Google advises that
  the bottom bar stays put for people who use a screen reader.
- A lost connection on every kind of save. An unfinished new order survives a change of tab, but not a restart of the app.
- Real phones: reception, the camera, gloves, handing over the phone, Android, and updating the app with unsent work. So far
  only iOS simulators were used, with demo data.

## Open: does a signature hold what was signed?

**A question for the product owner.** The first version of this plan (27 December) had it as decided that a customer signs
for the result, the hours, the parts and the photos, and that none of those can change afterwards without a new signature,
also not by the office. That turned out to be a choice for the product owner (31 December). My24Service doesn't
ask for a new signature when a signed order changes.

- **For**: the signed work order keeps saying what the customer saw. Now the PDF is made again each time, so it can say
  something else under the same signatures.
- **Against**: every correction by the office costs a new signature, from a customer who has often gone.

What the product owner has to answer:

1. May the hours, parts, photos or result of a signed order change, and does the customer have to sign again?
2. Without a new signature, is it enough to keep the version that was signed next to the current one?
3. If they sign again: in the customer portal, or on an engineer's phone when they have no account?

Until then Fieldworks does as My24Service does. The engineer is asked for the way back before signing, because the hours are on what's signed. That stays in any case.

### If the answer is strict

Then this is the design, in short. Don't build it before the question is answered.

- **What's signed for:** the result (what was done and found for each unit, with the advice), the hours, the parts and the
  photos. Not the prices, internal notes, planning, follow-up or invoicing. A job without a checklist needs one sentence
  about what was done.
- **Bound to what was on the screen (H3, H4).** The server gives the reviewed content a revision, and completion compares it
  in the same transaction. If something changed meanwhile, on another phone for example, both people review and sign again.
  An older installed app that sends no revision is refused, with a way to update.
- **Kept as it was signed (H5).** The approved facts are stored in the completion transaction, and the PDF, the mail and the
  portals' signed part read them. Every read checks access again. Old orders have no stored version, and none is made up.
- **Locked by the signature, not by the status.** The server refuses a change to what was signed, for the engineer and the
  office. A correction starts with reopening the order, and it isn't done or invoiced again until the customer has signed.
  Until then the signed version stands.
- **A page for the customer (H6).** It shows only what they sign for, hides the app around it, and says who gets a copy.

With the lighter answer, storing the signed version is enough.

## Other open decisions

| Decision                                                                                                                                                                                                                                                                                                                                    | Needed for            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Are typed hours an estimate, or an agreement? Also open in the architecture plan. Evert isn't sure yet. An order in My24Service has no field for them: its hours always come from registered time. So this is only about hours that someone types in Fieldworks. Claude would call them an estimate. Ask whoever bills at the first company | replacing typed hours |
| Does a rejected point always need a follow-up, who picks it up, and what may the customer see?                                                                                                                                                                                                                                              | P6, C1, C5            |
| One button for notes instead of two? [offline.md](my24service/offline.md) chose two on purpose. Claude and Astra both advise one                                                                                                                                                                                                            | O2                    |

Signing without a connection isn't in this table. The
[product discovery](../ux-discovery/2026-10-23-fieldworks-discovery.md) calls it a must, so O7 ships.
It comes last, the server still confirms the completed order, and what happens in a conflict is
designed first.

## Keep as it is

- Accepting a report with the assistant's proposal, filled in and still editable.
- The customer's timeline, which changes while they look at it.
- The unit's history.
- The day list, and the foot button that joins the tab bar.
- The van's own stock first when choosing parts.
- The new order in steps, with the contact filled in.
- "De klant kan niet tekenen", with a reason that both the office and the customer can read.
- Typing a serial number when scanning doesn't work.
- The parts cart's "before and after" of the credit. Use it for other totals that change, too.

**Not at all:** a button "Alles goed" for a whole checklist. Judging each point is the inspection.

## The visit this builds

```text
My work → Right door and access → Start → Visit overview
                                              │
                     ┌────────────────────────┴────────────────────┐
                     │ Hinge · failed · add reason                 │
                     │ 3 other points answered · 1 photo saved     │
                     │ 1 part used · 1 left in van                 │
                     │ Time · 35 min work · 10 min travel · Review │
                     └────────────────────────┬────────────────────┘
                                              ↓
                   Resolve blockers → Review together → Sign or record absence
                                              ↓
                    Receipt → Next stop       +       Follow-up → Repair → History
```

The engineer can always return to this overview. The customer sees only the agreed public
facts. The planner can follow an outstanding action to its source.

Make one difficult case excellent first. A fire door fails one check, reception drops, a colleague
changes the work, the customer reviews the result and a return visit is needed. A routine job
without a checklist should get shorter along the way.

## Decisions for the whole plan

- **Preserve input immediately. Make consequences deliberate.** A remark can save as typed.
  Choosing an item preserves a draft. Confirming use changes stock. A proposed time interval
  requires confirmation. A signature belongs to one reviewed set of facts.
- **The visit overview is home.** Guidance is a way to move through a checklist. Either route
  edits the same answers. A job can cover many units, days and engineers. Keep the existing
  order, crew, unit and checklist identities. This plan adds no second order lifecycle or new
  scheduling entity called a visit.
- **Distinguish local evidence, server acceptance and delivery.** A phone can promise what it
  has durably saved. Only the server can confirm a completed order. A successful send does not
  establish that the recipient has read it.
- **Separate the work done from today's state.** The customer can compare a stable signed
  record with current follow-up. A visit can end with an unresolved finding. A technical
  condition score, an inspection result and permission to use equipment are different facts.

## How to use the steps

Open a step when you work on it. The letters group steps by subject. **After** names the open steps that come first. **Prove
it** is the acceptance test: seed its starting state in the fixture, and show the failure on the old build first. Paths start
in `src/`. `(engineer)` and `(planner)` are in `src/routes/(mobile)/`, and Checklists, Condition and Materials in
`src/modules/`.

## Reusable acceptance cases

Use a frozen Amsterdam clock, fictional names, synthetic marks and a local mail sink. Find records
by scenario so the fixtures work with new order numbers. Use an assigned lead, a colleague,
an unrelated engineer, a planner, a single-site contact, a multi-site contact and a second
organization.

| Case   | Arrange                                                                                                                     | What must be possible to observe                                                        |
| ------ | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Door   | Four-point inspection, one failed hinge, incomplete reason, one photo and a part with two in the van                        | Answer count, defect, reason, stock before and after, customer copy, outstanding action |
| Simple | Job with no checklist or materials module, no time rows, office-entered labour of 41 h 30 min                               | First 2-minute entry, travel-only variant, published total and history                  |
| Crew   | Two engineers, two days, sixteen units, two long names differing only at the end                                            | Attribution, exact unit, each worker's time, concurrent edits and recovery              |
| Report | Two recent reports on one unit, a different door with a similar name, a proposed engineer outside the specialty, a deadline | Scope, repeat warning, decision, notifications and updates on a second device           |
| Queue  | More than 50 old routine reports, a new urgent one, one overdue commitment, one without a deadline                          | Accurate counts, stable order, reachable older records and preserved place              |
| Outage | Cached job, unopened job, two accounts, service stopped with network available, then a separate flight-mode run             | Draft, pending state, server rows, effects and identity after relaunch                  |

## The visit

### F1. Match the top of the job to its phase

On `(engineer)/my` lead with the active visit and place directions inside the destination row.
Offer location sharing at a relevant moment such as first departure. Explain frequency,
retention and who sees it. Keep decline useful and reversible. Before arrival prioritize the
entrance, window, access instructions and preferred channel. Distinguish site priority from
job urgency. Collapse duplicate contacts only when they are the same person. Keep direct
start, earlier work and alternate contact actions available.

**Prove it.** Start with Zutphen active and Riedel next. Decline sharing, identify the
destination without opening either job and inspect the correct entrance before departure.
Start directly in another run. “On my way” confirms the recorded update, never claims
customer awareness. No actual calls or outbound messages in automation.

### F3. Test the interaction model before committing

Prototype a focused one-point view against the repaired list on the same fixtures. Offer
equally reachable **Goed**, **Afkeur** and **N.v.t.**, a clear point change, progress, Back,
correction and **Overzicht**. No bulk approval. Try the previous result behind a disclosure
to reduce anchoring. Include quick return to the overview and scan-to-unit for long jobs.

**Prove it.** Counterbalance the two versions with at least three engineers on real phones,
in gloves and daylight, using a training door with a known defect and a multi-door exercise.
Record wrong-unit answers, missed defects, accidental approvals, recovery after interruption,
time and preference. A missed prescribed defect or unnoticed accidental pass stops promotion.
Default to guidance only if accuracy holds and it improves orientation or time. Retain the
list either way. Use these observations to decide what to pilot.

### F4. Implement guidance on the same answers (after F3)

Use `checklists/detail/checklist-draft.svelte.ts` for both presentations. Retain ordered saves,
debounced remark flushing and server completion checks. Support corrections, step-by-step
progress, reduced motion and focus on the next question. The job starts at the last unfinished
point, with direct access to any unit. If guidance failed F3, ship these resume and unit
controls on the list and retest the alternative separately.

**Prove it.** Switch between overview and guidance after each answer. Edit quickly, interrupt
a pending save and return. The latest acknowledged answer, any unsent correction and its unit
are unambiguous. Complete as a colleague and verify the actual actor is recorded.
Completion waits for every required answer and every required explanation.

### F5. Capture a defect once (after F4)

A rejected point already has its grade and photos. What's left: open rejection details in context. Offer a photo first, required reason, grading where
enabled, relevant part and next action. Explain the editable percent behind a range and
distinguish the calculation from the inspection verdict. Offer a related part without
assuming it was fitted. Tag it as needed or used. Keep the van first for a confirmed use.
Stage photos with preview, progress, retry and audience visible before sharing. When saved,
replace the inactive button with a plain confirmation.

**Prove it.** Record “Hinge cracked” with and without Condition enabled. Saving the defect
does not consume a suggested part. Mark one used, confirm and see one deduction. Remove it
and verify stock returns. A failed photo can be retried without duplicating the finding.
The reason survives a move to another point. No grading formula changes.

### H7. End with a receipt and the next destination

Show a stable receipt with order number, confirmed time, signed or unsigned status, work-order
link, remaining action and accurate delivery state. Distinguish no email selected, sent,
partly failed and unconfirmed. Keep a per-recipient result against the approved version.
Use a provider idempotency key where supported. For an unknown outcome without such a
guarantee, reconcile first and require an explicit resend. Retry only a failed delivery.
Place the next eligible stop, window and **Route** underneath. Keep **My work** for no
next stop, changed itinerary and stale route data.

**Prove it.** Simulate a lost completion response, a mail failure and a rescheduled next
visit. Reopen to the actual receipt, send no duplicate email and never repeat completion
to retry mail. With no next job, return directly to the day. The customer on a second device
sees the same outcome without refreshing.

### Ideas for the work order by mail

From the first PDF plan of October 2026, not built: a "reports go to" address on the customer, falling back to the contact.
Sending as the tenant, with at least their reply-to. Numbered versions, with "send again" for each. The work order
as an attachment to the invoice.

## O. Finish the work when reception fails

Build on [offline notes](my24service/offline.md). Keep cached reads, editable local drafts
and immutable pending submissions separate. The installed app may retain cached answers for
up to a week and drop them on a context change. That cache is unsuitable for unsent work.
Extend one tested operation at a time. Do not replay captured HTTP requests or promise
background execution.

### O1. Establish the interruption test bench

In the mobile transport and server test harnesses control reachability, response loss after
commit, local storage failure, clock, account and server version. Run the existing note
protocol against this bench. On a device distinguish host down, flight mode and login expiry.
Use this same bench for every new queued operation below.

**Prove it.** Demonstrate both “never reached the server” and “committed, response lost”
with database counts. Run the same case after force quit, account switch, denied access
and full storage. Produce a repeatable run sheet with expected state at each boundary.
A deliberately duplicated fixture effect must fail the check.

### O2. Replace the two note actions with one reliable save (after O1)

On installed phones persist an immutable, uniquely keyed intent before the first send,
even online. Scope by backend, organization, author and original order ID and number.
Keep draft edits separate. Acknowledge local persistence in the row, then show pending,
confirmed or held with cause. Drain in the foreground on launch, reconnect and explicit
retry. Retain the web form and compatibility with pending notes from older builds.

**Prove it.** Send the same note through every O1 interruption. A matching replay has
one effect and one activity. Reusing the key with a different body, author or job fails.
A held note survives sign-out, stays hidden from other identities and reappears only for
its owner. Denied work cannot be submitted automatically. No editor clears on storage failure.

### O3. Prepare the day before the engineer leaves (after O1)

Show which assigned visits are available on this device. Prefetch bounded, authorized job
briefs, contacts, units, checklists, last relevant results and required choices for today's
crew. Expose freshness and missing assets per visit. Keep sensitive content out of previews
on account changes. Do not claim photos, files or every search are available. Define the
allowed offline access period and storage budget with the pilot tenant. Enforce expiry and
evict reads first. A known revocation invalidates access immediately.

**Prove it.** Warm only My work. Relaunch offline and open an assigned visit never opened
individually. Identify the door and outstanding checks. An uncached tomorrow visit and a
missing file each explain their limit. Change locale, sign out, switch tenant and expire
the cache. No other user sees the data and no queued intent is evicted with cached reads.

### O4. Queue inspection evidence in order (after O2, O3)

Build this on the existing checklist, without waiting for guidance (F4).
`checklists/detail/checklist-draft.svelte.ts` already saves answers one after another, and the
engineer portal and the office both use it.

Start with an already started visit. Extend durable operations to answers, corrections,
remarks and the enabled defect grades. Preserve the existing per-checklist ordering and
distinguish a local complete set from an accepted checklist. Send dependent operations only
after predecessors succeed. Detect changes by another engineer and show both values for
review. Keep the finalization command behind its required evidence. Never silently overwrite
a newer server answer.

**Prove it.** Offline, reject a point, type a reason, change another answer twice and
relaunch. Restore service during an edit. The latest intended answers appear once in the
right order. Change a point on another device or finish the checklist there. The conflict
is visible, no dependent completion runs and unrelated jobs still synchronize.

### O5. Keep photos through a lost connection (after O2)

Check quota before accepting a capture. Store private local bytes and metadata, show the
thumbnail and destination, and support cancel, retry and resumable transfer. Stage uploads
privately, validate content, size, actor and assignment again at attachment. Attach once to
the correct order or defect. Use the existing file helpers and sweep abandoned objects.
Do file I/O outside the database transaction.

**Prove it.** Interrupt before upload, halfway through and after attachment but before
acknowledgment. Each run yields one authorized image on the right point. A full disk gives
an actionable warning before a false success. Denied attachments never appear on an order.
Cancel and verify eventual removal of staged bytes.

### O6. Reconcile time, stock and visit events (after O2, O3)

Deliver three separately enabled operations, each with a fresh O1 run.

1. **Departure and start.** Record local time, zone, offset and sequence. Validate assignment
   and lifecycle on replay. A late start must never send an obsolete “on the way” alert.
2. **Time.** Preserve the confirmed interval and basis. Check overlaps, other workers,
   invoicing and the current total on replay. A changed payable consequence requires review.
3. **Stock.** Preserve item, van, quantity, baseline and explicit confirmation. Reconcile
   against current lines and stock in the transaction. Never replay a stale replacement
   of the entire order or choose another warehouse silently.

**Prove it.** Start offline, record a part and time, then reconnect before sign-off. Verify event
times separately from receipt times, one interval and one stock deduction. Repeat after
reassignment, another worker adding a line, a shortage, a customer's signature and invoicing. Each affected change
is held with a specific remedy. No already confirmed effect repeats.

### O7. Sign without a connection, last (after O4, O5, O6, H7)

The discovery calls this a must, so it ships. The conditions below decide when. Until this
passes, save the work locally and require connectivity to sign. Trial a protected
local copy of exactly what both people saw, with the original scope, stable content, base
version, local operations and approvals. Do not retain reusable loose signatures. Agree on
device protection, retention, recovery after device loss and who may resolve conflicts
before enabling capture.

Display **Work saved on this phone · completion pending**. Only publish after authenticated
replay of prerequisites and an authoritative comparison against the same reviewed facts.
A conflicting edit, new requirement, canceled order or changed recipient holds the operation
for review. A material difference requires fresh approval. Keep evidence of the original
exception. Never invent an absence reason, backdate server acceptance or silently reapply ink.

**Prove it.** On a physical phone do Door in flight mode, force quit and reconnect. Verify
one final order, matching copy, correct chronology and at most one intended delivery per
recipient. Repeat after an office edit and a cancellation. Neither produces a stale signed
document or a false receipt. The engineer can find and resolve the held item from My work.

## P and C. Give the planner and customer the same answer

### P1. Rank the whole queue before limiting it

In `(planner)/planner/planner.remote.ts` sort awaiting work before `MOST`. Start with
overdue promises, then urgent or due-soon work, then the rest. Order within groups by
earliest response deadline, urgency, longest wait and stable ID. Make the due-soon window
explicit in a fixture and calibrate it with dispatch. Show group counts across the full
scope. Preserve an oldest-first view and a route to every waiting item.

Use the response commitment actually shown to the customer. Reconcile `respondBefore` in
`lib/orders/server/triage.ts` with applicable contract obligations. Surface an earlier
internal deadline separately. Do not call a model or generate a proposal for every list
row. Never reset a clock on acceptance. Replace repeated waiting badges with elapsed time.
Hold visible rows steady while someone is selecting one.

**Prove it.** Freeze time on Queue. Newly urgent work beyond the old cutoff is visible.
Overdue, due-soon, equal-deadline, missing-deadline and aged routine cases sort as specified.
Counts match a direct scoped query. Advance time across a boundary without a data edit.
A live insertion does not retarget a tap. Opening a record and returning preserves position.

### P2. Review a proposal without hunting for the complaint

In the planner order page put the actual complaint, site and door before the decision.
Then show response due, related incidents, specialty mismatch and proposed visit. Use
`AcceptanceActions.propose` to prefill the editable sheet. Keep the warning and complaint
in the sheet. Use **Review suggested visit**, **Accept and schedule** or **Accept without
scheduling** as appropriate. Retain rejection with a reason. Keep the committed result
visible in context. On the list, open this same review from a compact proposal. No blind
one-tap commitment.

**Prove it.** On Report, state the complaint, similar incident, qualification caveat and
appointment before committing. Cancel writes nothing. Recheck availability within the
decision. Competing acceptance or a taken slot cannot silently schedule twice. Show the
chosen engineer and time after success. Accepting without a visit never implies one.

### P3. Keep the unit picker still

Replace the moving popover in `lib/orders/form/units-field.svelte` on phones with a stable
sheet, search at the top and a named confirmation with selected count at the foot. Preserve
full names, local identifiers, site context and keyboard focus. Apply the selection on Done.
On the final order step show customer, site, complaint, unit count and assignment before
Create. Keep automatic contact fill.

**Prove it.** On the compact phone, select five known rows in succession. The target rows
stay put, exactly those units appear on review, and Cancel restores the original list.
Changing a site explicitly reconciles units. With the keyboard open the last result and
Done remain reachable.

### P5. Give each planner record one home (after P1, P3)

Converge Orders and More → Orders on one phone list and detail. Bring the full filters,
preview counts and advanced tools into that context. Preserve existing links and office
capabilities. Keep recent creation and planned day distinct. Show the date that explains
the chosen sort. Replace “Found 50” with an accurate count or an explicitly limited batch
with more results. Remember term, filters, selected tab and row on return from both searches.
Use the same principle for Customers and Day. Label open counts and remove repeated engineer
names inside day groups.

**Prove it.** Find an older match past 50, visit two details, open advanced actions, then
return. The identical list and anchor remain. Reach the same record from More, global search
and an incoming link. Verify My customers and the planner counts update after a live change.
Inventory advanced operations before removing a duplicate entry point.

### P6. Make unresolved findings real work (after P1)

Give a failed point an explicit disposition. Record repaired on site, follow-up requested,
linked existing work or awaiting office review. Store a durable link to the exact finding
and unit, with actor and time. Reuse `lib/orders/server/follow-up.ts`, `requestOrder` or
`createOrders` according to existing authority. Require a deliberate action to create a
new order. An unowned failure stays in a visible office queue until assigned or disposed
of with a reason. Never infer linkage from the same unit having another appointment.

**Prove it.** Complete Door with one unresolved point. Find it once in the correct planner
queue. Link existing work, reschedule, cancel and reassign. The outstanding action persists
or reappears correctly. Duplicate taps never make two follow-ups. A repaired point preserves
the historical failure without a phantom open task.

### C1. Explain the equipment state without guessing

Define one shared presentation rule for the current facts already supplied by equipment,
Checklists, Condition and scheduling. Use the actual operational state, inspection result
and validity, underlying `concern` as well as `status` from `modules/condition/model.ts`,
open incidents and confirmed plans. Keep the existing condition calculation. Give the
most consequential known fact one headline. Retain dated evidence below. Use the same
facts in the office, engineer and customer views, with the appropriate audience.

| Facts                                            | Lead with                                                | Keep separate                                     |
| ------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------- |
| Out of service, score 1, repair booked           | Out of service and the confirmed repair date             | Rating, inspection history                        |
| Visit ended, inspection failed, no linked action | Visit complete, one check failed, no follow-up scheduled | Failed point, evidence and next contact           |
| Breakdown reported on an operational unit        | Report received and next response                        | Last known operating state                        |
| Missing, inaccessible or stale evidence          | Unknown, unavailable or last known with date             | Never include unknown units in an all-clear count |

**Prove it.** Run a table-driven test including each row, stale data, disabled modules,
multiple components and an unrelated scheduled order. An excellent score never masks
a failure. Nothing infers permission to use a door from an aggregate score. Have the
person responsible for inspection policy review the phrases about validity and operation.

### C2. Open on equipment needing attention (after C1)

Change customer Home and Equipment to lead with exceptions, the affected site and door,
what is being done and a searchable directory. Keep **Report a breakdown** immediately
visible. Group the remainder by place with status counts, including unknown. Put rejected
requests with an explanation and next step under **Needs your attention**. Keep upcoming
visits and history easy to reach. Use the existing multi-site attention filter. Hide an
unnecessary All sites detour for a single site without hiding its report or address.

**Prove it.** With 25 doors find the affected one without browsing the location directory.
Search by room, name and serial. On a head-office account filter three sites to the one
needing attention. Totals reconcile with visible rows, including unmeasured units. A
site-limited contact sees no hints about another site. A cached screen cannot claim a
current all-clear.

### C3. Report the correct fault once (after P3)

Use the stable picker in single-select mode with **Scan**, manual code entry and search.
Carry known unit or location context through `portal/report`. Ask for the site on a generic
multi-site launch. Never silently pick the first one. Show recent, readable same-unit
incidents before submission. Offer **View report** and **Report a different problem**.
Add **Add an update** only with an authorized customer-visible route, separate from internal
order chat. Allow a new urgent report even if the lookup fails.

Wrap all fault choices. Ask about operational impact before Send. For a precise structured
fault, offer a meaningful editable description and avoid requiring duplicate typing.
Require clarification for ambiguous choices such as Other. Preserve the existing
`reportBreakdown` requirement for useful text and keep the customer's own words intact.

**Prove it.** From a known door, a generic multi-site start and a scanned location, verify
site and unit before sending. On Report, find the previous complaint, add information
without another order where supported, then file a distinct issue. An unauthorized match
is indistinguishable from no match. A failed submit retains the photo and text.

### C4. Give one clear promise per event (after C3, P2)

Replace competing submission notices with “Received · response by …” from the actual
commitment. Use a single live timeline for accepted, planned, moved, on the way and visit
outcome. Keep response and arrival times distinct. For acceptance with a plan, align the
customer bell with `tellReporter` and the existing single-mail behavior. Keep the two
internal activity entries. Group only causally related events, never unrelated changes
within a time window. Suppress internal Quote transitions and raw field diffs on customer
surfaces. Respect the reporter's language.

**Prove it.** On two devices report and accept with a slot. The open customer page updates
once with the right engineer and time, one meaningful bell item and at most one intended
mail. Accept-only, later scheduling, rescheduling and rejection remain distinguishable.
A new event does not steal focus or move a row under a finger.

### C5. Show the difference between finished and resolved (after C1, P6)

On the order and equipment pages, surface the visit result, affected point, responsible
party and the actual next commitment before the history. Use **Resolved** only when the
underlying issue has a recorded resolution. Offer a scoped way to ask about unassigned
findings. Group timeline events by visit. Distinguish customer photos from visit evidence
in `orders/[number]/report-card.svelte`. Use neutral attribution for older files without a
known author. Keep the original customer copy reachable.

**Prove it.** The same failed hinge appears on the job, planner queue and customer's order.
Book a return and see date and owner update on both phones. Cancel the return and see
the missing action again. The original signed work order is unchanged. An engineer photo
never appears as a customer claim, and the customer never sees internal notes.

### C6. Close the loop from the next inspection (after C2, C4, C5, H7)

Open the previous visit, its finding, photos, linked work and resolution from the next
authorized visit at the same door. Reuse scoped earlier-work and unit timeline readers.
Keep historical evidence visibly dated and distinguish a current open action from history.
Give the planner a way to trace a fitted part and a requested follow-up to the source point
without exposing cost or private remarks to the customer.

**Prove it.** Run a two-visit scenario. The first finds the fault and requests work. The
second repairs it. Confirm the office sees the actual part once, the customer sees the
right outcome and both visit records remain distinct. Repeat with access to one site only
and an unrelated engineer. No record crosses either boundary.

## M. Make the phone work in Dutch and at larger sizes

### M1. Protect identity and layout in both languages

The cases that were found are repaired. Still open: the visual hierarchy, copyable order numbers, and a check of every long
name, larger text and deliberate zoom.

In unit rows, order cards, `PhoneRows` and paired buttons, let meaningful names wrap before
truncating. Move IDs and badges onto another line. Preserve the distinguishing suffix or
local identifier even when two lines are insufficient. Stack actions when their measured
labels do not fit. Reserve room for chevrons. Keep the Lagoon palette, grouped surfaces and
day-view time rail. Remove redundant contact tiles, repeated badges and duplicated headings.

Use Day as the visual reference. Try 16 pt page margins, 12–16 pt insets, 8 pt within a
fact and 20–24 pt between groups. Lead with the asset, a two-line complaint and one status.
Make the order number secondary and copyable. Prefer dividers to nested cards. Give the
bottom action one raised surface. Show durable results in their rows after a toast fades.

**Prove it.** Capture Dutch and English at 375 and 402 pt with the real longest labels and
two nearly identical door names. Distinguish both without opening either. Test icon, text,
padding and focus outline against the button bounds. Test expanded and compact bars.
Include `i18n.test.ts` and a repeatable visual regression for the two material buttons.

### M3. Make reading size and contrast real (after M1)

Connect `lib/themes/native.css` typography to the iOS content size category. Verify the
WebView's root metrics before adjusting component sizes. Try 17 pt body and 15 pt supporting
text at default, with scalable headings. Stack columns and docked controls when space runs
out. Use dark ink on the bright coral selected state or deepen the fill. Increase muted
instruction contrast. Retain the deliberately designed dark surfaces.

**Prove it.** Repeat the formerly identical Large and Accessibility Extra Large captures
on the defect editor and SE queue, including relaunch. Measure visible growth. At the
largest accessibility size inspect every action and long name. Verify normal text contrast
of at least 4.5:1 on actual composited backgrounds in both appearances, including selected
Reject and helper text. Check increased contrast and reduced transparency.

### M4. Make the visit operable without precise gestures (after M3)

Give each choice group its full question, current value and mutually exclusive selection
semantics. Announce saves, held work, the next point and refusal once. Distinguish edits
by interval and worker. Restore focus after sheet dismissal, navigation and corrections.
Keep focus clear of the keyboard, toast and bottom bars. Aim for 44 × 44 pt hit regions
with separation. Replace gesture-only routes with visible controls. Honor reduced motion.

**Prove it.** On hardware, complete the four-point inspection, fix a rejection and review
the visit with VoiceOver. Try switch input and the agreed accessible acknowledgment path.
Measure effective targets for time edit/delete, remove photo, Back, signature Clear and tabs.
Test with motion reduced, using no swipe-only step. Re-run after F4.

### M5. Write for the moment and localize the native shell (after M1)

Use paired Paraglide messages, the existing labels and locale-aware formatting. Keep these
examples as copy targets. Verify exact states and plural forms with a Dutch-speaking user.

| Situation                                  | Dutch                                       | English                                      |
| ------------------------------------------ | ------------------------------------------- | -------------------------------------------- |
| Point answers saved, inspection still open | 4 van 4 beantwoord · reden ontbreekt        | 4 of 4 answered · reason missing             |
| Checklist complete, job open               | Checklist klaar. Advies voor de klant?      | Checklist complete. Advice for the customer? |
| Durable local save                         | Op je telefoon bewaard · nog niet verstuurd | Saved on this phone · waiting to send        |
| No local save                              | Nog niet opgeslagen. Houd dit scherm open.  | Unsaved. Keep this screen open.              |
| Unresolved visit                           | Bezoek afgerond · 1 punt afgekeurd          | Visit complete · 1 check failed              |
| Hours in the current week                  | 1 uur 30 min van 40 uur                     | 1 hr 30 min of 40 hr                         |

Use text for the engineer's fixed name, elapsed wait on the queue, separate language,
theme and appearance rows and a clear per-address mail action. Declare English and Dutch
in the iOS build and localize camera and location permission explanations. Inspect the
actual system menus separately from the app locale. Match the launch background to the
appearance without delaying launch.

**Prove it.** Switch the app and OS language independently in all four combinations. Verify
the in-app copy, a fresh permission prompt, system picker, date/time control and launch in
light and dark. Document OS-controlled differences. No “work order complete” after only a
checklist, and no suggestion that an ordinary Monday is already a full week behind.

### M6. Finish the secondary journeys (after F1)

Ship these as separate changes with one check each.

- **Trips and Hours.** Use the same calendar context as My work. Name existing work or pending
  leave at the proposed time, distinguish volunteering from assignment and repeat the dates
  at confirmation. Let dispatch decide whether two stops are related.
- **Scanner.** Keep manual entry, paste, recent units and dated history near the top when
  no open job exists. Keep an identifying photo when one is available.
- **Head office.** Distinguish missing measurements from good results on reports. Show
  measured units over eligible units and link to the missing ones.
- **Shop.** Keep the credit-before-and-after calculation, lead with available credit and
  expiry, point low-stock warnings to the items and collapse an empty checkout.

**Prove it.** Test an overlapping trip, possible related stop, pending leave on the same
date and a conflict-free control. Cancel without committing. Enter a serial by hand and
find the prior visit. Reconcile a site report with unmeasured units. Add and remove one
cart item, verify the balance and confirm no payment or external communication.

## Rules for building it

- Follow the [kit](../agents/kit.md), [module contracts](../agents/modules.md) and
  [language conventions](../agents/i18n.md). Keep core independent of optional modules.
  Exercise each feature enabled, disabled and removed during a session. Update the wiki and
  its Dutch twin with the feature.
- Use role-gated remotes, scoped reads and writes, the existing order lifecycle and access
  checks. Test cross-tenant IDs, an unauthorized role and a single-site contact with a
  tampered request. Cover live revocation. Record activity in the same transaction. Keep
  external delivery outside it. Check what refreshes on another phone.
- Follow the [database guide](../agents/database.md) for tenant keys, references, statement
  limits and migrations. Generate both migrations with `pnpm db:generate --name <change>`.
  Rehearse upgrade, interruption, restore, deletion and Undo against older data. Coordinate
  identity preservation, live access, completion hooks, colleague attribution and typed
  labour with the [architecture plan](architecture-recommendation.md).
  Reuse its fixes and test the mobile consequences here.
- Respect the [installed app contract](../agents/mobile.md). Preserve remote paths and names.
  Add compatible fields or a new operation. Check `src/mobile/remotes.json`,
  `scripts/mobile-remotes.spec.ts` and the native file allowlist. Run an older installed
  build against the new server, then upgrade with queued work. Verify old reads and safe
  recovery. If a minimum version is necessary, ship `APP_API` first and raise
  `OLDEST_APP_API` only once the update is available and pending work can migrate.

## Trying it with real people

Release to one willing crew and its dispatcher first. Enable new surfaces and queued write
types independently. Expand when all applicable acceptance cases pass, the crew completes
both jobs unaided and planner and customer agree about the outstanding action. Recheck after
a full working week. Any lost acknowledged input, wrong-unit record, stale approval, privacy
leak or duplicate stock, time or completion effect stops expansion immediately.

To back out, stop accepting the affected new actions, preserve visible drafts and held work,
and offer the last safe route. Keep readers for existing snapshots and pending formats.
Never restore a completion path that can bypass review. Reconcile affected operations against
the server before resuming. Reproduce the incident in a fixture and rerun its acceptance case.
