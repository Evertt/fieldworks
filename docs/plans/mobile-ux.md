# Fieldworks on a phone, from defect to resolution

27 December 2026 · One plan for the mobile app · Nothing here has been built

**An engineer should be able to inspect a door, put the phone away halfway through, finish the
visit and leave without reconstructing anything in the van.** A planner should know which promise
is at risk. A customer should know what failed, what was done and who still owes them an answer.

Claude and Astra each reviewed the app, wrote a plan, and then compared the two. This plan merges
what both said in those comparisons, and replaces both plans. The front has Claude's framing,
evidence and decisions. The steps and their tests are Astra's. The order of the releases is the one
Astra proposed after reading Claude's plan, and Claude divided the steps over them. What Evert
decided since is below, and so is what's still open. Astra hasn't read this merged version yet.

The reviews have the screenshots: [Claude's](https://claude.ai/artifact/YEdMntkYvJLjf5pCL7bWq1), in
Dutch, and Astra's, mostly in English, on Evert's Mac in
`~/.codex/visualizations/2026/12/26/01a2b440-7943-7c63-92fe-3a24be940ea3/Fieldworks/index.html`.

## The order

| Release                            | What people notice                                                                                                                     | Steps                    |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| 1. Safe to use on real jobs        | No lost work, no choices off the screen, no surprising totals. The customer sees what they sign for, and the signature stays under it. | R1–R8, H1–H6, P4, M1, M2 |
| 2. A trustworthy visit             | The job page says how far you are. A visit ends with a receipt and the next stop.                                                      | F1, F2, H7               |
| 3. A dependable working day        | A visit works without a connection, signing included. Larger text and VoiceOver work, and the Dutch reads well everywhere.             | O1–O7, M3–M5             |
| 4. A complete service loop         | The planner sees the most urgent first. Every rejected point has an owner. The customer opens the app on the answer.                   | P1–P3, P5, P6, C1–C6     |
| 5. An exceptional day in the field | An inspection guides you point by point, if a test with engineers shows that it helps. Time takes one tap.                             | F3–F6, M6                |

A release says when the whole of it should be ready, not when its work may start. Where someone has
time, begin O1, P1, P2 and M3 alongside release 1. The
[architecture plan](../reviews/2026-12-26-architecture/joint-recommendation.md) lets one company go
first, and what that company runs into may change the order of releases 2 to 5.

## Release 1: before an engineer uses it on a real job

| Step       | What goes wrong now                                                                                                                                                                                                                    | How sure                              | Size    |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------- |
| R1         | After "Afkeur" the form is wider than the phone. In portrait "Eindstadium" can't be chosen, and in English neither can "Final stage".                                                                                                  | Both, measured                        | small   |
| R4         | Both people sign, the app refuses, the engineer then rejects a point, and the old signatures count for the new result.                                                                                                                 | Astra, repeated by Claude             | small   |
| R5         | One tap counts as a signature. A job was completed with two dots.                                                                                                                                                                      | Astra, repeated by Claude             | small   |
| R2         | "Op telefoon bewaren" for a note always answers "Schrijf een notitie", also online.                                                                                                                                                    | Astra, seen, and the cause is in code | small   |
| M2         | After a search an iPhone SE stays zoomed in. The customer's "Facturen" loses its way back.                                                                                                                                             | Astra, seen                           | small   |
| R3         | A part that was picked but not saved is gone after completing the job, without a warning.                                                                                                                                              | Claude, seen                          | medium  |
| R7         | Without a connection the app says "Er ging iets mis" and shows no offline bar.                                                                                                                                                         | Both, seen                            | medium  |
| R6         | A field stays red after it's been corrected.                                                                                                                                                                                           | Both, seen                            | medium  |
| R8         | A half-filled new order is lost by touching a tab.                                                                                                                                                                                     | Both, seen                            | medium  |
| M1         | Dutch words fall out of their buttons, and two fire doors look the same.                                                                                                                                                               | Claude, seen                          | medium  |
| H2         | The first time entry replaces the order's hours without a word: 41 hours 30 became 2 minutes.                                                                                                                                          | Astra, seen, and in code              | medium  |
| P4         | Creating an order ended on an error page, while the order existed.                                                                                                                                                                     | Claude, seen once, cause unknown      | unknown |
| H1, H3, H6 | Nothing says what's missing before people sign, and nobody sees what they sign for.                                                                                                                                                    | Both, seen                            | large   |
| H4         | A change on another phone can still end up under a signature.                                                                                                                                                                          | In code                               | large   |
| H5         | What was signed can still change. An engineer may add time after completion, and the office may change anything until it's invoiced. The work order is made again each time, so it then says something else under the same signatures. | Both, in code                         | large   |

R4 is the quick repair, and H4 and H5 are the lasting one. R4 alone isn't enough for a real job.

**How sure.** _Repeated_ means that one of us found it and the other made it happen again. _Seen_
means that it happened in a review. _In code_ means that the source allows it, and nobody has tried
it in the app. The sizes are Claude's rough guesses, to compare steps with each other.

| Release | Small  | Medium             | Large              |
| ------- | ------ | ------------------ | ------------------ |
| 2       | F1     | F2, H7             |                    |
| 3       | M5     | O1, O2, M3, M4     | O3, O4, O5, O6, O7 |
| 4       | P2, P3 | P1, C1–C6          | P5, P6             |
| 5       |        | F3, F4, F5, F6, M6 |                    |

## Decided by Evert

On 27 December 2026:

- **A customer signs for everything: the result, the hours, the parts and the photos.** None of it
  can change afterwards without a new signature from the customer, also not by the office (H3–H6).
  The plan reads "result" as what was done and what was found, for each unit, with the advice that
  goes with it.
- **The engineer enters the way back before the customer signs**, because hours can't be added after
  that. It's filled in with the same time as the way there (H2).
- **A customer can sign again after the engineer has left**, for example when the office corrected
  the hours: on the order in the customer portal, or on an engineer's phone if they have no account
  (H5).
- **The customer's own page (H6) comes in whichever order is easier to build.** That's in release 1,
  right after H5. It shows exactly what H3 reads, H4 checks and H5 keeps, so those four can be built
  in one go and the signing screen changes only once.

## What only Evert can decide

| Decision                                                                                                                                                                                                                                                                                                                                    | Needed for          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Are typed hours an estimate, or an agreement? Also open in the architecture plan. Evert isn't sure yet. An order in My24Service has no field for them: its hours always come from registered time. So this is only about hours that someone types in Fieldworks. Claude would call them an estimate. Ask whoever bills at the first company | the last part of H2 |
| Does a rejected point always need a follow-up, who picks it up, and what may the customer see?                                                                                                                                                                                                                                              | P6, C1, C5          |
| May the first company try the app on staging before H1–H5 are done? The architecture plan keeps nothing that's done in that trial, and no customer gets its mail. Claude would allow it. Astra wants the signed record kept first                                                                                                           | the trial           |
| One button for notes instead of two? [offline.md](my24service/offline.md) chose two on purpose. Claude and Astra both advise one                                                                                                                                                                                                            | O2                  |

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

**Limits.** Both reviews used iPhone simulators and demo data. No Android, no VoiceOver, no real
phone at a real door, and nobody but the reviewers.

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

## How to use the steps

The rest of this plan is reference: open a step when you work on it. The letters group steps by
subject, and the table above says which release each belongs to.

Use the IDs as work items. Each step names its immediate prerequisites in parentheses. **Start**
means it can run against the existing product. Each **Prove it** is an independent acceptance test.
Seed the named starting state directly in the test fixture. A later feature can use a fixed example
of an earlier step's output while its UI is under construction. Do not rely on a previous test's
side effects. No release needs a single large merge.

Paths below start in `src/`. Route groups such as `(field)` live in `src/routes/`, and
Checklists, Condition and Materials live in `src/modules/`. See the
[verification matrix](#how-to-verify-and-release) for the test files and shared checks.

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

### Reusable acceptance cases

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

## R. Repair the visit people use today

### R1. Fit a rejected point on the phone (Start)

In `modules/checklists/portal/field-checklist.svelte` constrain the group fieldset's minimum
inline size to zero. Claude measured a 507 px fieldset in 295 px of space and verified the
containment fix in a browser. Use the existing `FilterChips` tiles or wrapping choices in
Condition's `slots/checklists.field.rejected/defect.svelte`. Stack group labels. Keep the percentage
override, computed score, remark and full save control reachable. Check the shared `FieldSet`
and other direct fieldsets for the same failure before broadening the fix.

**Prove it.** On Door, reject the first and last points at 375 and 402 pt in Dutch and English. Choose
the largest extent, change the precise percentage, enter a long remark and select N.v.t. on
a different point. Every option is visible by vertical scrolling alone. Save and reopen.
Check each group's actual content bounds as well as the viewport. Clipping is a failure.

### R2. Make the installed note action work (Start)

Exercise the rendered `(field)/my/[number]/notes-card.svelte` with a real remote form. Its
local path and reset check read a literal `text` key while Kit generates a qualified name.
Read the bound field consistently at both points. Keep the existing owner and key protocol in
`(field)/note-outbox.ts`. Keep the two existing actions until O2 can safely replace them.
Clear only the exact persisted draft, after local commit. Never turn an ambiguous failure of
the ordinary form into a second submission.

**Prove it.** With the server running, then stopped, choose Save on phone first on a populated
field. Kill and reopen after the local receipt. Restore service, drop the first acknowledgment
and retry. One note and one activity remain. Type a newer edit during persistence and retain
it. A full store leaves the original selectable text. Cover delivery in `queued-notes.spec.ts`.
Exercise field binding separately in a rendered control test and the installed app.

### R3. Stop completion from discarding a chosen part (Start)

Have `materials/portal/field-materials-form.svelte` expose edited, saving, saved and failed
state to the enclosing job through its existing module boundary. Compare the selected item,
quantity, location and removals with the loaded lines. Carry the state across `?part=`
navigation. Intercept Review, Complete and checklist finalization where it could lock an
unsaved defect. Offer **Review changes**, **Save and continue** and explicit **Discard**.
Stay on the form if saving fails. Do not infer use from opening a blank picker.

**Prove it.** Choose one part and go straight to completion without pressing Save materials.
No mark can be collected silently over that edit. Confirm once and see two become one in the
van, one order line and one part on the work order. Discard in a fresh case and see two
remain. Change stock on another phone before saving and verify the refusal preserves the draft.

### R4. Invalidate marks on a changed visit immediately (Start)

In `(field)/my/[number]/+page.svelte` and `complete-form.svelte`, stop retaining marks solely
by order and customer ID. Until H4 is available, clear both on leaving signing, a completion
refusal, relevant refresh or any known change to the work. Preserve names and authorized
recipient choices. Warn before abandoning an entered mark. Keep the existing server checks.
This deliberately conservative patch closes the reproduced path. It cannot catch every
concurrent edit.

**Prove it.** On Door, draw both marks, hit the unfinished-checklist refusal, go back, add
“Hinge cracked” and finish the checklist. On return both pads are empty and the earlier
submission cannot complete via the UI. Reopening an unrelated note draft still works.

### R5. Make signing intentional (Start)

Fix `lib/components/form/signature-pad.svelte` and the signing form. Ignore isolated taps,
canceled gestures and scrolling. Provide Clear, retry and an explicit, named confirmation
after preview. Test deliberate short marks. Keep the server's structural image checks and
require the new confirmation on the reviewed submission path in H4. Ink complexity cannot
establish intent. Preserve the engineer's own acknowledgment even when the customer is absent.

**Prove it.** A single tap, drag canceled by the OS, empty pad and cleared pad cannot become
a named signature. A short intentional stroke can be confirmed. Switching to the unsigned
route removes customer ink and requires a reason. Switching back presents an empty pad.
Verify the result in both the portal and PDF.

### R6. Retire obsolete form errors (Start)

In the shared form fields and submit handling, associate issues with the submitted values.
After the first refusal, recheck affected fields and dependent rules on edits. Remove a
resolved required error promptly. Preserve unresolved server refusals and handle pending
checks explicitly. Keep `SubmitButton` first-problem focus. Avoid a network request on
every keystroke. Handle the photo picker and signature pad as well as text and select fields.

**Prove it.** Submit empty, then correct only the door, description, photo, end time or
signature in its respective form. Each corrected control loses the error and invalid state
before resubmission. Other errors stay. A stale response never paints a newer value red.
The keyboard leaves the first problem and recovery action reachable.

### R7. Say precisely what failed (Start)

Unify what `mobile/transport.ts`, `mobile/offline.ts`, `lib/errors/classify.ts`,
`lib/components/form/submitted.ts` and `routes/error-view.svelte` know about an unreachable
host. Treat a failed write independently from a cached read. Distinguish no connection,
unreachable service, an expired session, a definite refusal and an unknown outcome. On a
cache miss name the missing content and offer **Back to saved work** and **Retry**. Keep
technical details expandable. For an ambiguous write without a replay key, check the latest
server record before offering another attempt. A cached answer cannot settle the outcome.

**Prove it.** Stop only the server during a material save and a sign-off. Repeat in flight
mode. Keep the input and state exactly what is known. A lost response says confirmation
is pending. No duplicate submission follows. A cached page shows its age, an unseen page
offers a usable way back and a 403 never falls through to a cached answer.

### R8. Preserve a new order through an interruption (Start)

Use the existing form and part snapshot conventions around `lib/orders/form/order-steps.svelte`.
Keep the step, site, contact, type, text, units and optional choices in an owner-scoped draft.
Support **Resume**, **Start another** and deliberate discard. Revalidate site and unit access
on resume. Before writing to the device, agree what can be stored, how long and under which
account. Protect stored content across sign-out and app upgrades. If attachments cannot yet
survive relaunch, say so before leaving. Expire completed and discarded drafts. Keep
sensitive data out of URLs.

**Prove it.** Enter “Inspect door tracks”, select one unit, reach Extra, visit Day, then
Customers, reopen New order and resume. Repeat after process death. The same step, text and
one unit return. A different user sees none of it. Explicit cancellation without edits is
immediate. Discarding a meaningful draft removes it.

## H. Make the reviewed work the signed work

The current `readWorkOrder` reads a done order. The PDF is rendered on request. An engineer may
still add time after completion (`fieldActions()` in `lib/orders/lifecycle.ts`), and the office may
change the order until it's invoiced (`isEditableOrder()` in `lib/models.ts`), so a later download
can differ from what was signed. The
[PDF plan](service-report-pdf.md) leaves keeping the signed version open. **Store the facts
that were approved, including module contributions, in the completion transaction.** Keep
the existing renderer. No new rendering service is needed.

**The customer signs for the result, the hours, the parts and the photos.** Everywhere in H3–H6
"reviewed" and "approved" mean all four. After that, none of them changes without a new signature
from the customer. Prices, internal notes, planning, follow-up and invoicing aren't signed for, and
stay free.

### H1. Define what is left to do (R3)

Give each enabled contributor to the engineer job a stable section name, progress, destination
and any unsaved change. Distinguish required, optional, not applicable, still loading, failed
and ready. Keep the existing `portal.order` slots usable. Add a narrow typed contribution
where needed. First migrate Checklists and Materials. Core owns time, photos and sign-off.
A missing optional module contributes nothing. An enabled required check that cannot load
blocks review with Retry. Never discard work because a module went away mid-edit.

Account for unsaved text, advice, time, uploads and edits to completed sections too. Keep
each value when moving between parts. On exit, offer to save or discard anything that
would disappear. Only promise recovery after termination for a verified durable save.
Keep unsent private notes out of the signed record and visible in the engineer's own queue.

**Prove it.** On Door distinguish 1/4 answered, 4/4 with a reason missing, ready to finish
the checklist, and completed with one failure. Tap each blocker to land on its exact field.
Disable Materials on Simple and see no empty material requirement. Fail the checklist query
and verify the app cannot mistake failure for zero required checks. Edit advice, leave
mid-save and return. Restore the exact input and prevent review of the older value.

### H2. Make labour predictable before saving (Start)

`order.laborHours` prices the order. The first saved time entry currently replaces that
number with the payable total across the crew. See [Time](../agents/orders.md#time). Label
a number without entries **Order labour**. Never invent a start time or call it planned.
Show recorded work, travel and extra time separately. Preview the old and new payable totals
in `lib/orders/time/time-card.svelte`. Check the same baseline in `lib/orders/server/time.ts`
when writing. Require an explicit action for replacement. Route disputed values to the office.

Three parts are right whatever typed hours turn out to mean, so build them first: the label, both
totals before saving, and a travel-only row that leaves typed hours alone. Only the rule for
replacing them waits.

The customer signs for the hours, so they have to be complete by then, the way back included.
`suggestEntry()` fills in only the way there. Ask for the way back before signing, filled in with
the same time and distance as the way there. The engineer can change it, also to nothing when they
drive on to the next job. Without a known way there, leave it empty and ask. Never make one up.

Settle the typed-hours decision with whoever bills before enabling that rule for a tenant.
For unknown or agreed amounts, protect the entered amount, keep a recoverable draft
and require office reconciliation before changing the payable basis.
When the amount is explicitly replaceable, let the authorized user confirm the delta. Handle
deleting the last row deliberately. Never let a travel-only row silently wipe typed labour.

**Prove it.** On Simple, preview 41 h 30 min → 2 min before a permitted replacement.
Cancel and verify no change. Confirm and compare the ledger, price inputs and work order.
Repeat with travel only, another worker's entry, a stale preview, last-row deletion and an
invoiced order. Drive 25 minutes there and find 25 minutes back filled in before signing. Change it
to nothing, and repeat without "Ik ben onderweg". Include `server/time.spec.ts` tests. No fabricated time
or silent zero.

### H3. Build the review from authoritative facts (H1, H2)

In `lib/orders/server/field.ts` and `work-order.ts` extract the shared read of printable
facts from the done-only delivery rule. Add a gated engineer review query. Leave the existing
customer and PDF gates intact. Reuse scoped work-record readers, `workOrderParts` and the
module rules used by `saveOrderParts`. Extract pure preconditions where necessary. Never
simulate a write to discover readiness.

Return actionable blockers, an engineer-only reconciliation view and the precise public
content to review: identity and scope, ordered units, work performed, findings, customer advice,
confirmed materials, the hours to be printed and the photos the customer can see. Return next
steps apart from it, because planning may change them later. Exclude prices, private notes,
internal chat, access instructions and private staff details. Render **Finish 3 checks**, **Review changes** or **Review visit** on
the existing screen. A failed check with a recorded disposition can be complete. Before P6,
use the actual advice and scheduling facts available and state when follow-up is unknown.

A job without a checklist has no result yet. The order's description says what was asked, notes
are private, and only the office can fill in the remarks for the customer. Ask the engineer for one
sentence, **Wat heb je gedaan?**, require it when no checklist says so, and keep it with the
sign-off.

Photos aren't on the work order today. List them on it, with their number, time and who took them,
so that the copy names everything that was signed for.

**Prove it.** Compare a fixture's review with its eventual printed facts in both languages.
One pending required save or missing explanation leads to the right section before any pad
appears. On Simple, that's the missing sentence. A private note never enters the public payload.
An unauthorized user cannot fetch the preview by guessing a number. Calling review twice writes nothing.

### H4. Bind approval to the exact review (H3, R4, R5)

Give the reviewed public content a server-verifiable revision scoped to actor, tenant, job,
customer and included units. Use stable values and deterministic ordering, including module
data. An order row version alone cannot establish this. Separate recorded facts from changing
display strings. Validate signer, authority and recipients separately. Keep the reviewed
screen stable during live refresh. Pin the reviewed language and public wording. A changed
translation during approval must never change the content under someone's signature.

On a new versioned completion path, re-read access, blockers and revision inside the same
transaction as `completeJob` and `transitionOrder`. Compare the final document facts after
module saves as well. Define generated receipt fields such as the server acceptance
time separately. Roll back on a material difference. Show what changed and require
fresh acknowledgment from both people. Preserve unrelated work. Use one operation identity
to resolve a retried completion before attempting another transition or mail. Test this
path behind a disabled release switch until H5 and H6 pass.

**Prove it.** Sign Door on device A. On B change a finding, the advice, the hours, a part, a photo,
a unit or the customer in separate runs. A's old submission cannot complete, send mail or leave a
sign-off. Re-review and complete once. Repeat with an internal note only and keep the approval.
Send identical requests concurrently and receive the same receipt. A forged revision or reused key for
different content is refused.

### H5. Keep what was signed as it was signed (H4)

Persist a versioned, tenant-scoped snapshot of the approved content with its sign-off or
unsigned reason, actors, timestamps and rendering context. Bind it to the completion it
belongs to. Include the exact reviewed wording where translation or template changes could
alter meaning. Use it for work-order print, PDF, attachment, resend and the signed section
of the portals. Reauthorize every read. Respect site-limited access and the distinct
[work-record audiences](../agents/orders.md#the-work-record). Never expose a full stored
document through a narrower contact projection. Deny a full copy if its scope cannot be
authorized. Keep live order details and current equipment state visibly separate.

**Lock what the customer signed for.** Refuse a change to the result, the hours, the parts or the
photos on the server, for the engineer and the office alike, and also from older installed apps.
Adding counts as a change, and so does deleting a photo. Say what to do instead. The lock goes by
the customer's signature, not by the status: an order without one stays as it is now. Look at who
still needs `orderHoursChanged()`, which exists for hours that change after sign-off.

A correction starts with reopening the order. It's only done again, and only invoiced with the
change, once the customer has signed the new version. Setting the status by hand doesn't get around
that, and neither does "De klant kan niet tekenen", which is for a first signature. Without a new
signature the signed version stands, and the order can go back to it.

**The customer signs again in the portal, or on an engineer's phone without an account.** Build the
portal's part last, after H6, because it shows H6's customer page with what changed since the
signed version on top. It checks the same revision as H4. Only a contact who may read the whole
order can sign, under their own name. The order says "Wacht op handtekening van de klant" to the
office until then, and the contact gets a notification with a link. A correction by the office names
who made it and why. The engineer's signature stays with the version that they signed.

Treat corrections as traceable revisions. Reopening retains the earlier copy as history.
Invoicing and voiding never mint a signature. Keep legacy records readable, identify missing
historical versions honestly and never backfill invented approvals.

**Prove it.** Complete a job, then change a contact, site name, translation and module setting. The
original mail, a later download and print say the same. Try to add travel, change the hours, add a
part and add or delete a photo, as the engineer and as the office, on the pages and with a tampered
request. Each is refused and says how to correct it. Reopen, correct the hours and try to complete
by hand and to invoice: both are refused until the customer signs again. Do that once in the
portal and once on an engineer's phone. A contact of another site or company can't open or sign it.
Change the hours once more while the page is open, and the old page can't be signed. Then there are
two versions, each with its own signature. Test Undo, restoration, an older record, an order without a
signature and a contact losing access. A forced rollback stores no copy and sends nothing.

### H6. Hand the phone over deliberately (H4, H5)

Use two views of the same review. The engineer checks result, labour, stock, photos,
follow-up and recipients, then signs. Customer mode shows **Dit hebben we gedaan**, the
specific unit, findings, hours, parts, photos and action or absence of a scheduled action, the
copy destination and one customer acknowledgment. It says that the signature is for all of that
except the next action, which can still be planned. Hide the app's tabs, private views, bell and
scanner. Prevent navigation into internal content through Back, links, app resume
or previews. A correction returns control to the engineer. Reconfirm the engineer session
before private content becomes visible.

Keep **De klant kan niet tekenen** with the reason and its audience. Agree a deliberate
accessible acknowledgment method with operations before offering it. Record the actual
method. A customer unable to draw must not be forced to supply fake ink. Add recipients
one at a time, show exactly who gets the document and recheck any changed destination.

**Prove it.** Give the screen to someone unfamiliar with the job. They can identify what
failed, what remains, what they are acknowledging and who gets a copy. Try correction,
backgrounding, Back, unsigned completion and assisted input. No internal page leaks.
A refused attempt never leaves the phone on a misleading success screen.

### H7. End with a receipt and the next destination (H5, H6, R7)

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

## F. Design for the engineer at the door

### F1. Match the top of the job to its phase (H1)

On `(field)/my` lead with the active visit and place directions inside the destination row.
Offer location sharing at a relevant moment such as first departure. Explain frequency,
retention and who sees it. Keep decline useful and reversible. Before arrival prioritize the
entrance, window, access instructions and preferred channel. Distinguish site priority from
job urgency. Collapse duplicate contacts only when they are the same person. Keep direct
start, earlier work and alternate contact actions available.

**Prove it.** Start with Zutphen active and Riedel next. Decline sharing, identify the
destination without opening either job and inspect the correct entrance before departure.
Start directly in another run. “On my way” confirms the recorded update, never claims
customer awareness. No actual calls or outbound messages in automation.

### F2. Make progress the working screen (F1, H3)

Use `PhoneRows`, `FootAction` and the existing job parts. After Start, lead with the required
checklist and incomplete units. Give materials, time, photos, notes and conversation separate
states. Show waiting, saved and failed changes beside their rows. Move secondary status
changes into the job menu with a clear way to put work on hold. Keep the next action at the
thumb and anchored through scrolling. Explain preview-only checks before Start.

**Prove it.** Read progress and the first unmet requirement from the job without opening a
section. Add one photo and one part, return to the same scroll position, and see both counts.
On Simple the primary path goes directly to relevant work and review. Disable individual
modules and verify links to unavailable parts return safely.

### F3. Test the interaction model before committing (F2, R1)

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

### F4. Implement guidance on the same answers (F3, R1)

Use `checklists/detail/checklist-draft.svelte.ts` for both presentations. Retain ordered saves,
debounced remark flushing and server completion checks. Support corrections, step-by-step
progress, reduced motion and focus on the next question. The job starts at the last unfinished
point, with direct access to any unit. If guidance failed F3, ship these resume and unit
controls on the list and retest the alternative separately.

**Prove it.** Switch between overview and guidance after each answer. Edit quickly, interrupt
a pending save and return. The latest acknowledged answer, any unsent correction and its unit
are unambiguous. Complete as a colleague and verify the actual actor is recorded.
Completion waits for every required answer and every required explanation.

### F5. Capture a defect once (F4)

Open rejection details in context. Offer a photo first, required reason, grading where
enabled, relevant part and next action. Explain the editable percent behind a range and
distinguish the calculation from the inspection verdict. Offer a related part without
assuming it was fitted. Tag it as needed or used. Keep the van first for a confirmed use.
Stage photos with preview, progress, retry and audience visible before sharing. When saved,
replace the inactive button with a plain confirmation.

**Prove it.** Record “Hinge cracked” with and without Condition enabled. Saving the defect
does not consume a suggested part. Mark one used, confirm and see one deduction. Remove it
and verify stock returns. A failed photo can be retried without duplicating the finding.
The reason survives a move to another point. No grading formula changes.

### F6. Confirm time in one line in the ordinary case (H2, F2)

Promote `suggestEntry` into the review. Show suggested travel and net work with **Klopt**
and **Aanpassen**. Expand Start, End, break, distance, extra work and explanations on demand
or whenever populated values need attention. Keep a direct travel-only path. Support a
deliberate no-entry outcome only where policy allows it. Leave an unknown end open. Never
fabricate minutes when rounding collapses an interval.

**Prove it.** Confirm a normal interval in one action. Correct a break and see the new total
before confirmation. Exercise rapid start/finish, no departure, a prior entry, a colleague,
midnight and an Amsterdam daylight-saving change. Verify exact payable minutes, travel and
printed labour. No duplicate crew time or unreviewed replacement of typed hours.

## O. Finish the work when reception fails

Build on [offline notes](my24service/offline.md). Keep cached reads, editable local drafts
and immutable pending submissions separate. The installed app may retain cached answers for
up to a week and drop them on a context change. That cache is unsuitable for unsent work.
Extend one tested operation at a time. Do not replay captured HTTP requests or promise
background execution.

### O1. Establish the interruption test bench (Start)

In the mobile transport and server test harnesses control reachability, response loss after
commit, local storage failure, clock, account and server version. Run the existing note
protocol against this bench. On a device distinguish host down, flight mode and login expiry.
Use this same bench for every new queued operation below.

**Prove it.** Demonstrate both “never reached the server” and “committed, response lost”
with database counts. Run the same case after force quit, account switch, denied access
and full storage. Produce a repeatable run sheet with expected state at each boundary.
A deliberately duplicated fixture effect must fail the check.

### O2. Replace the two note actions with one reliable save (R2, R7, O1)

On installed phones persist an immutable, uniquely keyed intent before the first send,
even online. Scope by backend, organization, author and original order ID and number.
Keep draft edits separate. Acknowledge local persistence in the row, then show pending,
confirmed or held with cause. Drain in the foreground on launch, reconnect and explicit
retry. Retain the web form and compatibility with pending notes from older builds.

**Prove it.** Send the same note through every O1 interruption. A matching replay has
one effect and one activity. Reusing the key with a different body, author or job fails.
A held note survives sign-out, stays hidden from other identities and reappears only for
its owner. Denied work cannot be submitted automatically. No editor clears on storage failure.

### O3. Prepare the day before the engineer leaves (R7, O1)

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

### O4. Queue inspection evidence in order (O2, O3)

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

### O5. Keep photos through a lost connection (O2)

Check quota before accepting a capture. Store private local bytes and metadata, show the
thumbnail and destination, and support cancel, retry and resumable transfer. Stage uploads
privately, validate content, size, actor and assignment again at attachment. Attach once to
the correct order or defect. Use the existing file helpers and sweep abandoned objects.
Do file I/O outside the database transaction.

**Prove it.** Interrupt before upload, halfway through and after attachment but before
acknowledgment. Each run yields one authorized image on the right point. A full disk gives
an actionable warning before a false success. Denied attachments never appear on an order.
Cancel and verify eventual removal of staged bytes.

### O6. Reconcile time, stock and visit events (O2, O3, H2, R3)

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

### O7. Sign without a connection, last (O4, O5, O6, H7)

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

### P1. Rank the whole queue before limiting it (Start)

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

### P2. Review a proposal without hunting for the complaint (Start)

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

### P3. Keep the unit picker still (Start)

Replace the moving popover in `lib/orders/form/units-field.svelte` on phones with a stable
sheet, search at the top and a named confirmation with selected count at the foot. Preserve
full names, local identifiers, site context and keyboard focus. Apply the selection on Done.
On the final order step show customer, site, complaint, unit count and assignment before
Create. Keep automatic contact fill.

**Prove it.** On the compact phone, select five known rows in succession. The target rows
stay put, exactly those units appear on review, and Cancel restores the original list.
Changing a site explicitly reconciles units. With the keyboard open the last result and
Done remain reachable.

### P4. Separate creation success from failure to open the result (Start)

Claude saw one post-create error with a successful creation toast. The order existed.
Treat a disappearing header link as a hypothesis. Exercise `planner.new-order.test.ts`,
the success redirect and `routes/phone-header.svelte` under delayed reads and fast Back.
First correlate the create acknowledgment and failed detail load. Fix the demonstrated
cause only. Preserve the order number and retry opening that order. Guard ambiguous create
retries with a durable identity so an interrupted call cannot create a second order.

**Prove it.** Force the first detail read to fail after commit. Show “Order created” with
its reference and **Open again**, keep the draft from resubmitting and find one database
row. Drop the create response separately and recover the same order. Run 20 consecutive
creations on disposable data. If the original race remains elusive, record it as unconfirmed.

### P5. Give each planner record one home (P1, P3)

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

### P6. Make unresolved findings real work (H1, P1)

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

### C1. Explain the equipment state without guessing (Start)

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

### C2. Open on equipment needing attention (C1)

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

### C3. Report the correct fault once (P3)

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

### C4. Give one clear promise per event (C3, P2)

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

### C5. Show the difference between finished and resolved (C1, P6, H5)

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

### C6. Close the loop from the next inspection (C2, C4, C5, H7)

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

### M1. Protect identity and layout in both languages (Start)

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

### M2. Fix navigation edges and keyboard zoom (Start)

Use the customer `AppBar` on the invoices module as on quotations. Audit module entry
points for safe areas and Back. In global search measure viewport scale, offset and final
input size before focus and after selection. Try a default native reading size and adequate
input height in `command-input.svelte` and restore focus cleanly. Preserve deliberate zoom.
Keep a visible Back when edge gestures fail and avoid an action jumping during a bar change.

**Prove it.** On iPhone SE, open one order via the magnifier with the keyboard shown and via Orders.
Compare viewport and controls after selection and cancel. On iPhone 17, open Dutch Facturen,
Offertes and Je energie twice. Titles, Back and notification controls stay visible at rest
and during scroll. Check both populated and empty views.

### M3. Make reading size and contrast real (M1)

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

### M4. Make the visit operable without precise gestures (M2, M3)

Give each choice group its full question, current value and mutually exclusive selection
semantics. Announce saves, held work, the next point and refusal once. Distinguish edits
by interval and worker. Restore focus after sheet dismissal, navigation and corrections.
Keep focus clear of the keyboard, toast and bottom bars. Aim for 44 × 44 pt hit regions
with separation. Replace gesture-only routes with visible controls. Honor reduced motion.

**Prove it.** On hardware, complete the four-point inspection, fix a rejection and review
the visit with VoiceOver. Try switch input and the agreed accessible acknowledgment path.
Measure effective targets for time edit/delete, remove photo, Back, signature Clear and tabs.
Test with motion reduced, using no swipe-only step. Re-run after F4 and H6.

### M5. Write for the moment and localize the native shell (M1)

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

### M6. Finish the secondary journeys (F1, M2)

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

## How to verify and release

### Evidence for each step

Start from an isolated fixture. For a defect, show the failure on the old build. Attach the
smallest automated check that catches it, then repeat the interaction on the installed build.
For a design change, retain comparable before and after captures and the observed outcome.
Record build, fixture, role, device, language, text size and connection. Where data changes,
compare screen, persisted facts, activity, customer-visible copy and delivery attempts.
A successful toast alone proves very little.

Extend the following suites where relevant. These are starting points. New behavior needs
new assertions. Unit paths are under `src/tests/unit/` and browser tests under `src/tests/e2e/`.
Each named module has its own `src/modules/<id>/tests/`.

| Steps                       | Unit or component coverage                                                                                                                                                         | Browser coverage                                                                                                                       |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| R, H, F                     | `routes/(field)/my/{work,signed-mail}.spec.ts`, `lib/orders/server/{field,lifecycle-field,time,work-record}.spec.ts`, `lib/orders/time/time.spec.ts`, `routes/work-orders.spec.ts` | `portal.test.ts`, `portal.unsigned.test.ts`, `portal.photos.test.ts`, `portal.earlier.test.ts`                                         |
| R1, R3, H1–H5, F4–F5, O4–O6 | Checklists `detail/checklist-draft.svelte.spec.ts`, new progress, conflict and snapshot cases                                                                                      | Module suites `checklists.portal.test.ts`, `checklists.work-orders.test.ts`, `condition.portal.test.ts` and `materials.portal.test.ts` |
| R2, R7, O                   | `routes/(field)/my/queued-notes.spec.ts`, `mobile-offline.spec.ts`, new transport and device-store fault tests                                                                     | `portal.live.test.ts` and an installed replay run for each operation                                                                   |
| R8, P                       | `routes/(planner)/planner.spec.ts`, `lib/orders/server/{triage,acceptance,creation}.spec.ts`                                                                                       | `planner.test.ts`, `planner.new-order.test.ts`, `planner.more.test.ts`                                                                 |
| C                           | `routes/(customer)/portal/orders/timeline.spec.ts`, `lib/orders/server/{work-record,earlier}.spec.ts`, new state table                                                             | `client.{acceptance,head-office,progress,sites,tenancy,photos}.test.ts`                                                                |
| M                           | `mobile/{bars,stack}.spec.ts`, new rendered form cases                                                                                                                             | `client.layout.test.ts`, `portal.frame.test.ts`, `i18n.test.ts` and both affected role and module suites                               |

Run the matching [tests](../agents/tests.md) for each change. For example, on macOS use
the shared lock for every browser run. On Linux replace `lockf -k` with `flock`.

```sh
pnpm exec vp test run 'src/tests/unit/routes/(field)/my/queued-notes.spec.ts'
lockf -k /tmp/fieldworks-tests.lock pnpm exec vp test run --project e2e src/tests/e2e/portal.test.ts
```

Run `pnpm run check` and `pnpm knip` before committing, then `pnpm test:unit` after a merge.
Use [the local rehearsal](my24service/try.md) with `pnpm trial --app` for the installed
customer → planner → engineer → customer loop. Repeat on a compact SE and a current iPhone,
Dutch and English, light and dark. Verify the camera, app switching, text sizes, VoiceOver,
gloves, poor reception and handover on hardware. Smoke-test Android Back, keyboard, storage
and permissions when shared or native behavior changes. Check the web portals too.

### Engineering boundaries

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
  labour with the [architecture plan](../reviews/2026-12-26-architecture/joint-recommendation.md).
  Reuse its fixes and test the mobile consequences here.
- Respect the [installed app contract](../agents/mobile.md). Preserve remote paths and names.
  Add compatible fields or a new operation. Check `src/mobile/remotes.json`,
  `scripts/mobile-remotes.spec.ts` and the native file allowlist. Run an older installed
  build against the new server, then upgrade with queued work. Verify old reads and safe
  recovery. Once H4 applies, refuse legacy completion that lacks the reviewed revision with
  an update path. If a minimum version is necessary, ship `APP_API` first and raise
  `OLDEST_APP_API` only once the update is available and pending work can migrate.

### Pilot and stop conditions

Before enabling each change, record the decision and the fixture demonstrating it.

| Who decides                                | Decision                                                                                   | Safe behavior until then                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Billing and operations                     | H2, meaning of typed hours and authority to replace them                                   | Show both totals, protect the typed amount and escalate a discrepancy |
| Operations and the customer representative | H3–H6, what the customer's page shows and says, acknowledgment, corrections and recipients | Withhold the new handover until both can explain the same copy        |
| Inspection lead and dispatch               | P1, P6, C1, urgency window, required follow-up, owner and wording                          | Keep unknowns visible and direct unresolved work to office review     |
| Tenant administrator and mobile team       | R8 and O, shared devices, storage, expiry, recovery and replay authority                   | Limit durable data to approved scopes and keep sign-off online        |

Run the current and proposed flows in alternating order on matched routine and exception
jobs. Include a first-time customer, a returning engineer, a dispatcher, Dutch speakers
and someone using larger text or assistive input. Give no navigation hints. Interrupt a
draft, change a public fact at handover and ask each person what happened and who acts next.
Compare with the current build before setting speed targets.

| Question                                  | Record for each trial                                                                                                                    |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Can I leave the site?                     | Correct first handovers per attempt, missing evidence, reopened work, wrong-unit answers and elapsed time on Simple and Door separately  |
| Did the phone keep my work?               | Drafts recovered per interruption, pending operations after reconnection, oldest pending age, unresolved conflicts and duplicate effects |
| Did the office make the right promise?    | Correct urgent item found first, overlooked warnings, missed deadlines and confirmed duplicates per report                               |
| Does the customer understand the outcome? | Unprompted identification of the affected unit, work done, outstanding action, owner and next contact                                    |

Keep counts and outcome categories only. Exclude names, notes, images, signatures and precise
locations from measurement. Report sample sizes and failures. Treat a faster routine flow
with more missed defects as a regression.

Release to one willing crew and its dispatcher first. Enable new surfaces and queued write
types independently. Expand when all applicable acceptance cases pass, the crew completes
both jobs unaided and planner and customer agree about the outstanding action. Recheck after
a full working week. Any lost acknowledged input, wrong-unit record, stale approval, privacy
leak or duplicate stock, time or completion effect stops expansion immediately.

To back out, stop accepting the affected new actions, preserve visible drafts and held work,
and offer the last safe route. Keep readers for existing snapshots and pending formats.
Never restore a completion path that can bypass review. Reconcile affected operations against
the server before resuming. Reproduce the incident in a fixture and rerun its acceptance case.
