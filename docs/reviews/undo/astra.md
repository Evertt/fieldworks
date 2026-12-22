# Astra’s review of undo in Fieldworks

## Round 1

I’d port a small part of this branch onto current `develop`. Start where a planner can make forty mistakes in one click and cannot simply select the old value again because each row had a different one. Keep immediate writes, one toast, a visible correction in history and a separate decision for each row. Keep confirmation for deletes. Make **the operation that owns the write** decide whether it can reverse that whole write.

I reviewed `undo` at `759f9d15`, the three plans, the original and the local `develop` at `a2fad913` (83 commits unique to develop, 18 to undo). Paths below are relative to `src/` on undo unless specified. These are static traces, including reading tests, not reproduced races. I assume quick recovery and correct dispatch matter more than erasing a slip. We have no usage evidence for that ranking. If this were solely a client deliverable, keeping develop unchanged would be entirely reasonable. For Evert’s goal, a small real feature with a difficult concurrency test is worth doing.

### What changes the decision

**A perfectly logged save can already offer a wrong undo.** Take an open inspection order with an untouched draft checklist. Change only the type to maintenance, keeping units and status. The form rewrites the order and calls the units path even for the same ids (`lib/orders/order.remote.ts:224–248`, `lib/orders/server/units.ts:136–167`). The checklist hook updates the draft kind without its own activity entry (`modules/checklists/server/checklists.ts:246–272`, `modules/checklists/model.ts:146–152`). With no other entries, the offer passes. The inverse accepts any column except status, checks editability, writes the old type directly and logs success (`lib/orders/server/order-changes.ts:101–106`, `lib/server/activity/undo.ts:170–217`). The inspection order keeps a maintenance checklist. No concurrency required.

The offer tracks **committed log entries** very nicely, including ignoring rolled-back work (`lib/server/activity/log.ts:139–173`, `offer.ts:65–69` in that directory). It cannot see that checklist. Adding A’s grouping, a catalogue, or a stale-save check leaves this example intact. Asking every future module to remember to veto every invisible consequence defeats goal 2. Default to no offer on operations that invoke arbitrary saving hooks. That lets an ordinary module evolve without understanding undo.

**The first outside effect is here.** On develop, `lib/orders/server/lifecycle.ts:125–132,217–223` covers both manual status and form rescheduling. `lib/orders/server/reporter-mail.ts:47–57,66–76,96–123` can email the reporting contact after commit, subject to access. Cancel a scheduled portal order and undo via `set` and a naïve merge could send both cancellation and planning mail. Change only the appointment and direct field undo could leave the customer with the wrong time. The branch’s `lib/orders/server/lifecycle.ts:105–131,145–164` correctly takes status back through stock and rules, but also recalculates completion time. Restoring yesterday’s completion today changes a business fact. Don’t expose those actions until both directions have explicit semantics. Office-created orders without a request are a promising narrower case.

**Delete is a separate product decision.** Hiding preserves children cheaply. It also makes every reader, reference, cleanup and future module live with a third state.

- The trial rolls back, then another transaction hides by id (`lib/server/records.ts:290–300,323–343`). An invoice can land between the checks and the hide. The hide doesn’t repeat the editable-status check (`lib/orders/server/order-changes.ts:35–40`). One writer serializes transactions, not pairs.
- Worse, an undo can pass the age check before expiry and wait. The purge can collect the due id, undo can restore it, then purge can **hard-delete the restored row**. The age check is outside the write transaction (`lib/server/activity/undo.ts:44–58,84–93`). The scan retains only ids (`lib/server/jobs/later-run.ts:44–66`). Purge uses `withHidden`, which admits visible rows too, and deletes by tenant and id (`lib/server/auth/hidden.ts:31–33`, `lib/server/records.ts:214–219,301–309,345–346`). Even a second hide needs a distinct deletion identity.
- A failed due row is logged, and only younger rows cause rescheduling (`lib/server/jobs/later-run.ts:68–79`). Startup recovery (`cloudflare/entry.ts:57–75` at repo root) helps but cannot guarantee prompt repair. History still treats any past deletion as gone after restore (`lib/server/activity/feed.ts:148–152,173–180`, `lib/activity/subjects.ts:76`). Develop now releases order photos and unit documents and module files after deletion (`lib/orders/server/order-changes.ts:40–55`, `lib/equipment/server/equipment.ts:34–40`). Cleanup must survive a crash after the rows vanish.

If demand warrants this, validate and hide in one transaction with explicit blockers, claim the exact due deletion in the purge transaction before hooks, and make restore compete for that same identity. Persist cleanup work, bound batches, retry with an operator-visible failure state, test module disablement and recover on startup. Keep confirmations until that works. A typed `held` flag alone still lets a page pair the wrong form and flag (`lib/components/form/delete-dialog.svelte:34–68`).

### The slice I would build and try to break

1. **Bulk equipment status first.** Today the list preloads all rows, then each transaction logs that old copy (`lib/server/lists/bulk.ts:136–145`, `lib/equipment/list/equipment-list.remote.ts:150–166`, also develop lines 147–157). A colleague marks a later unit out of service after selection. The bulk action decommissions it. Undo sees decommissioned and silently restores operational. Compare the selected state with a fresh tenant-scoped read inside each forward transaction, skip moved or missing rows, and log the actual previous value. This only protects from selection on the server. For an old screen, show the affected selection and count.
2. **One explicit inverse per supported operation, one entry per changed row for now.** Reuse the group token, actor and tenant filter, conditional mark, history, refresh and skip UI (`lib/server/activity/undo.ts:42–70,84–93`, `routes/(app)/undo.remote.ts:20–34`). Restrict the handler to the expected subject, action and exact fields. Share the domain write and validation in both directions. Recheck current authority, expiry and state inside each transaction. Reject later relevant activity even if the value went A→B→C→B. Value equality alone erases the last planner’s deliberate B. Start conservatively with any later subject or parent entry, including one’s own. This loses stacked undos and can refuse after an unrelated note. Say why. Test the rule against unlogged writers before expanding.
3. **Make time honest.** A bulk loop runs sequentially. The oldest entry can expire the whole group while the client starts a fresh 30 seconds on receipt (`lib/server/lists/bulk.ts:89–104`, `lib/server/activity/undo.ts:50–54`, `lib/components/undo/undo-toast.ts:92–100`, `lib/activity/undo.ts:8–14`). Return remaining time from the earliest deadline, reserve transport grace, suppress expired offers and report rows expiring mid-run. Two concurrent clicks can split a bulk result despite once-only row marks. Test duplicate requests, lost responses and refresh from history. A toast lost on reload is acceptable only for optional recovery.
4. **Assignment next, with a dispatch test.** Restore only if the previous engineer is still eligible (`lib/orders/server/order-changes.ts:55–65`, `lib/engineers/engineers.remote.ts:266–270`), and refuse after work starts. An engineer may already have read the first assignment. The bell hides both entries (`lib/server/notifications/notifications.ts:124–126`) despite assignment rules (`rules.ts:130–139` there). Show the correction to affected engineers, including lost access, without exposing restricted details. If we can’t demonstrate that with two sessions, leave assignment out.

This deliberately gives up the attractive inline status button initially. Equipment alone might see little use. Watch eligible operations, attempts, refusals and requests for missing actions before growing the surface. Keep the existing stock-shortage, tenant and user tests as patterns (`tests/unit/lib/server/activity/undo.spec.ts:148,225,572`). Add deterministic barriers around selection and marking on Node and workerd, a tampered token, revoked access, an old handler name across deploy and a no-offer checklist regression. Port only activity metadata with fresh migrations. Both branches use Node 0035–0037 and Cloudflare 0027–0029 for different changes (compare `drizzle/0035_activity-undo.sql` with develop’s `drizzle/0035_order-photos-and-report-fault.sql` and the corresponding 0027 files in `cloudflare/migrations/`). Disable offers to retreat, let tokens expire, retain readable history. No pending business writes to drain.

### What two module authors pay

Imagine a module with its own permits table and another adding a permit classification to the order form.

| Route    | Standalone permit                                                                                                                                                          | Order classification                                                                                                                                                                                    |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Built    | Normal gated CRUD and log are enough to abstain. Opting in needs a way, wrapper and refresh, but only core ways are discovered (`lib/server/activity/core-undo.ts:29–40`). | Save and log with parent. A changed entry without a way suppresses the entire offer. An unlogged side effect can slip through.                                                                          |
| A        | Add a stable way, catalogue entry, contribution, eligibility checks and refresh tests if opting in. Hard deletes stay confirmed.                                           | Also capture sufficient prior state, check the parent’s rules and restore defaults, upsert or remove in the shared transaction. Test refusal halfway and module off.                                    |
| B        | A plus lease handling if selected. An unrelated permit stays ordinary. A permit affecting status must participate in trials, locks and replay.                             | A plus deciding which writes conflict, making hooks safe to run speculatively, and accepting that module views can disagree with the pending status. Forget a dependency and the later commit can fail. |
| C        | Even without Undo, allocate ids, define stream, commands, versioned events, projector, activity mapping, snapshot and replay tests. Add an inverse for committed undo.     | Validate and emit events on the order stream, own projection writes, model cross-stream dependencies and keep replay working when disabled. Missing data can break a future rebuild.                    |
| Proposed | Ordinary CRUD costs zero extra. First requested module inverse earns a registry, one shared validated setter, explicit fields, authorization, refresh and conflict tests.  | Ordinary hook and log only. Composite saves stay ineligible until the whole operation has a tested inverse. An unknown contributor must disable that offer automatically.                               |

### Which pieces earn their cost

**A** is the best extension path. Group by an explicit forward transaction or operation id inside the bulk token when the first composite arrives. Parent is a history relationship. Two entries may touch different roots yet need one rollback. Preflight every way and permission, then apply together, throwing out of the outer transaction on refusal. A classification alone can create or remove a row (`modules/partner-programme/server/classification.ts:47–74`). Materials aggregate by material and reprice a restored missing line from today’s prices (`modules/materials/server/lines.ts:85–118,135–168`). Adding price to the log alone won’t fix that setter. Restore the ordered quote once and reconcile stock once. Keep private recovery data out of public history.

Take A’s stale-save protection independently. Bind the version to the loaded tenant and record, compare equality with the current maximum inside the save, include own-tab changes and preserve typed input. A client-supplied future id defeats a greater-than check. Activity ids work only where every relevant edit logs. For forms with silent changes use a revision advanced by all relevant writers or compare the submitted baseline with current saved parts. Measure false refusals before leases. If mail must wait, A’s outbox needs an atomic choice between cancellation and dispatch, recipient access rechecked at send, ordering against later immediate updates, retries and provider deduplication. Never send inside the writer transaction.

**B** buys private slips, but makes every correct inline dispatch wait too. Its trial counts pending stock returns that can disappear. Even independent trials can both pass before either inserts. Committing a planner’s cancellation inside an engineer’s Start transaction then refusing Start rolls back the cancellation too. Separating them needs revalidation. There are no nested savepoints, and long transactions block other requests (`lib/server/db/durable.ts:7–13,63–71`). A stuck row can outlive a deploy indefinitely. Test queue ordering, takeover by another tab, permission loss, alarm recovery and old payloads before promising this. A lease needs a per-tab generation so a stale release cannot clear a successor. It still needs A’s check. If private mistakes dominate, first try an explicit Apply step for the risky action.

**C** earns consideration for independently required historical reconstruction. It doesn’t remove inverse design. A pending creation followed by an immediate assignment must flush or reserve dependencies. Undoing just the creation cannot leave the assignment. A pending stock reservation must coordinate with immediate consumers. Author queries through the base libsql connection cannot simply see a transaction’s temporary writes (`lib/server/db/serialize.ts:9–15,74–91`). Replaying an order cannot recover a discarded photo. A checkpoint after mail leaves a crash gap and duplicate delivery. An equipment spike misses precisely these interactions. Require a mixed order, stock, files and portal replay with old events, disabled modules, interrupted rebuilds and a verified return to table writes before any cutover. B needs a queue drain to back out. C additionally needs reconciled projections and a decision about the permanent history gap after rollback.

### Position after round 1

**Recommendation:** Port immediate, logged, opt-in undo onto develop for bulk equipment status first. Add assignment once eligibility and engineer corrections work. Keep deletes confirmed and composite saves ineligible. Treat stale-save protection as a separate improvement.

**Do now**

- Port the narrow slice, fix stale bulk reads and deadlines, and test conflicts on both runtimes.
- Demonstrate a mixed-success reversal and a correction seen by the engineer.

**Do later, and on what trigger**

- Add A’s atomic grouping and module registration for the first requested composite operation.
- Add delayed delivery when a valuable undo needs it, and revisit leases after measured lost editing time.
- Revisit recoverable deletion if accidental loss or confirmation friction warrants its own project.

**Don’t do**

- Merge this branch wholesale, infer safety from log coverage, or register all mutations.
- Build escrow or event sourcing for this wish.

**Confidence:** High on the architectural direction, medium on the first actions. Observed mistakes concentrated in deletion or inline status would reorder the work. Evidence that even momentary visibility causes serious harm would reopen staging. An independent need for faithful replay would reopen C.

## Round 2

Fable’s strongest point is that the existing status path gives us useful undo without teaching each module how to undo. I’d now put a **restricted inline status action** ahead of a general order-form inverse or reporter outbox, alongside the bulk work if its tests pass. I still wouldn’t merge the whole feature after two fixes.

I checked Fable’s examples against the same revisions as Round 1, including develop’s newer customer and maintenance paths. Static review only. The 83-commit gap is real. I didn’t reproduce the merge or assume that a predicted guard failure would catch a bad read. Paths below are under `src/` unless stated otherwise.

### Where reusing the forward path works

Status goes back through `set`, which calls the saving hooks (`lib/orders/server/lifecycle.ts:105–131,145–164`). Materials reconcile against the ledger, and the checklist status hook can refuse completion (`modules/materials/server/lines.ts:204–212`, `modules/checklists/server/checklists.ts:302–333`). Fable is right that this is substantially cheaper than writing a separate inverse for each. I was too broad in treating all hook calls alike in Round 1.

I’d try quote ↔ scheduled on office-created orders first. Both are manual choices on develop (`lib/models.ts:142–149`, `lib/orders/lifecycle.ts:71–79`). For this pair the lifecycle changes no assignment or time, and stock is a real test of refusal. Require an unchanged order and parts since the click, current authority, no reporter request and the same eligible saving hooks at reversal. Have core check the actual contributors against a small reviewed set for this operation. An unfamiliar hook disables the offer without work from its author. Test both directions, including stock consumed elsewhere, module off and a newly contributed hook. This costs a compatibility test when a hook changes. If maintaining that list proves fragile, keep the operation out. Keep the existing guard against an extra logged change without a way.

I disagree that a new completion date is acceptable. Leaving completed clears the timestamp and returning sets it to now (`lib/orders/server/lifecycle.ts:107–108,126–127,296–305`). On develop a maintenance job from last month can become this month’s visit and the customer’s latest maintenance (`modules/maintenance/server/site-summary.ts:75–94`, `modules/maintenance/client/client-maintenance.remote.ts:42–57`). Exclude moves out of completed until the old instant survives the round trip.

### Why the two fixes are insufficient

**Mail.** I confirmed the cancelled → planned example for an eligible reporter. Develop also calls the mail decision on a form reschedule with unchanged status (`lib/orders/server/lifecycle.ts:217–223`, `reporter-mail.ts:47–57,66–76` there). A status-only veto misses that. The synchronous `offers(changes)` sees no order id or reporter (`lib/server/activity/offer.ts:22–29`). It can conservatively exclude a transition for everyone, but distinguishing office orders requires a decision in the write transaction. Put that decision beside the actual effect. A guard on direct `sendMail` calls helps prevent bypasses but cannot make the decision.

An outbox becomes necessary **if we promise undo on a mailed move**. Fable’s example convinces me this is a real candidate. It doesn’t establish that delaying this mail is safe. Suppose a planner schedules a reported order and the engineer immediately departs. Develop can send “on the way” before the held “planned” (`lib/orders/lifecycle.ts:183–188`, `lib/orders/server/reporter-mail.ts:51–56`). Require an explicit rule to supersede stale updates, recheck access at delivery and atomically bar undo once dispatch wins. Test both orderings. Also, a person can act on a bell before its entry vanishes. The assignment rules and suppression in `lib/server/notifications/rules.ts:130–139` and `notifications.ts:124–126` make this possible. How often it matters is unknown.

**Forms.** Fable correctly describes `saveOrderChecklists`. There’s a second contribution next to it (`modules/checklists/server/index.ts:30–31`, also develop lines 40–41). It writes without logging even when the units stay the same. The inspection-to-maintenance example in Round 1 survives the merge. “Every committed entry has a way” is true and insufficient.

Replaying the previous input should fix that kind change. I’d try it before building per-line inverses, with a harder acceptance test. Remove a unit with a blank draft copied from template A. Change or archive the template, then undo. The hook deletes the draft and recreates from the current active template, copying today’s points or creating nothing (`modules/checklists/server/checklists.ts:72–74,91–127,158–176,221–244,264–266`). A newer entry on the order need never exist. A loader for form values alone can’t recover yesterday’s points. Compare business facts, including point text, quote prices and net stock, allowing fresh ids where harmless and new ledger entries. Refuse on dependency drift unless enough original state was captured. Extract a transaction-taking save with validation and undo logging first. Today reference checks precede `saveOrder`, which opens its own transaction (`lib/orders/order.remote.ts:195–201,292–305`). Calling it inside undo would rely on different nesting behavior across runtimes (`lib/server/db/serialize.ts:82–90`, `durable.ts:63–71` there).

**Deletion.** I accept Fable’s smaller fix for the specific stale scan. Checking the live hidden timestamp against the cutoff inside the transaction before cleanup protects a restored row and a newly hidden row still inside its window. A separate deletion id isn’t essential for that race. It doesn’t close the earlier gap between trial and hide (`lib/server/records.ts:323–343`), or resolve failed cleanup. I found the child-read case Fable suspected. The materials list counts hidden orders for display, sorting and filtering, and deletion still says the material is in use (`modules/materials/list/material-list.remote.ts:34–47`, `server/list-sql.ts:24–27,52` and `server/materials.ts:10–15,36–39` in that module). Keeping the reference blocker makes sense. Whether the visible count should include an invisible order now needs a product decision in another module. That’s ongoing cost even if we resolve every merge conflict today.

One small precision on tenancy. The initial lookup checks tenant, token and user. The conditional mark checks tenant, entry id and unused state (`lib/server/activity/undo.ts:43–54,84–92`). I found no cross-tenant exploit. It doesn’t recheck the actor or establish current module permissions.

### Position after round 2

**Recommendation:** Port immediate, logged undo selectively onto develop. Start with bulk equipment status and test the narrow office status pair through the lifecycle. Keep confirmation for deletes and omit whole-form undo. Do stale-save protection independently.

**Do now**

- Correct stale bulk reads, deadlines and conflict checks. Test the narrow status path with stock and hook changes.
- Require an engineer-facing correction and eligibility check before enabling assignment.

**Do later, and on what trigger**

- When reported orders need undo, build ordered, cancellable mail delivery.
- When composite edits matter, test replay against template drift and repricing before adding individual inverses.
- Revisit hiding if deletion mistakes or confirmation costs justify ongoing cleanup and visibility work.

**Don’t do**

- Merge the full branch after only the purge and mail fixes.
- Build escrow, event sourcing, a row journal or a universal catalogue for this.

**Confidence:** High on selective reuse, medium on the first action mix. A working demonstration of safe deletion across trial races, child queries, restarts and file cleanup plus evidence of frequent delete mistakes would move me toward retaining it.

**Agreed** — Immediate writes, visible history, lifecycle reuse where tested, separate stale-save protection, conditional module support and no B or C for undo.

**Still disputed**

- Merge scope and hidden deletes. The unlogged checklist write and the visibility and cleanup obligations survive the proposed fixes.
- Reporter outbox timing. Its value depends on offering mailed moves and resolving message order.
- Completion time. Recomputing it changes customer-visible maintenance history.

**Converged: no** — We agree on the architecture but would ship materially different behavior.

## Round 3

### What is actually left

Reading both second rounds together, **all three disputes at the end of my Round 2 are closed**. We’d port onto develop, leave deletes confirmed, defer the outbox and exclude moves out of done. We both put list status in the first release. Fable was responding to my earlier omission. The remaining questions are which moves qualify, what conflicts with a reversal, and whether assignment needs extra UI. I also checked the tentative suggestion to bring the unit form along. This is static review against develop `a2fad913` unless marked undo `759f9d15`. Paths start at `src/`.

**Assignment can ship with the existing UI.** I withdraw the extra notification requirement. The decisive evidence is what happens _after_ the feed event. The server sends a restricted revocation only if access is still lost at the end of the batch (`lib/server/live.ts:161–185`). The open order explicitly tells the engineer and returns them to the list (`routes/(field)/my/[number]/+page.svelte:74–83`), and the list refreshes (`routes/(field)/my/+page.svelte:14–16`). Log the actual engineer pair on the reversal so this works (`lib/server/activity/log.ts:108–111,153–160`). Exercise that path in the ordinary two-session test. No guarantee for someone offline. A report of missed dispatch corrections would reopen the bell policy. Eligibility belongs inside each row’s transaction in both directions. Today the forward check runs once before the loop (`lib/orders/list/order-bulk.remote.ts:35–47`, `lib/orders/server/order-changes.ts:63–91`).

**Status can go beyond quote ↔ scheduled.** I chose that pair to make the experiment small. Fable’s point about making the feature useful in daily work persuades me to use the same test for every manual pair. Require a legal reverse, no lost completion time, no reporter mail in either direction and compatible saving hooks. Include inline and bulk. Two details matter.

- `customerUpdate` knows the move, not the reporter. Scheduled → in progress yields no mail decision, but the reverse yields “planned” (`lib/orders/server/reporter-mail.ts:47–57`). The request join and access check come later (lines 106–121). Check for a tenant-scoped request in the transaction and conservatively exclude a reported order if either direction would notify. Suppressing mail on the inverse alone would also solve this example if the forward move was silent. I prefer the symmetric check until a test proves undo cannot enqueue a fresh report. Office orders remain eligible.
- Schedule a quote with materials, switch materials off, undo. The first move takes stock. The second runs the same code with a different set of hooks and can leave the stock taken (`lib/server/extensions.ts:134–143,248–260`, `modules/materials/server/lines.ts:204–205`, `stock.ts:170–175` there). The normal reconciliation waits for a future move with materials enabled. Settings already log module changes separately (`routes/(app)/settings/settings.remote.ts:72–102`). Reject intervening relevant toggles, check the request’s enabled set against current tenant state, and test that adding a saving contributor forces a review of the affected operation. No inverse required from an unrelated module.

**Conflict means a later change the operation depends on.** Fable convinced me to allow unrelated notes and independent edits. I won’t use just the columns written. Two acceptance tests settle the difference for me.

1. A marks a quote scheduled. B plans it for Tuesday with an engineer. Planning an already scheduled order keeps its status and changes its time and engineer (`modules/schedule/schedule.remote.ts:152–158`, `lib/orders/lifecycle.ts:29–35,85–93`, `lib/orders/server/lifecycle.ts:150–160`). The diff omits unchanged status (`lib/server/activity/log.ts:86–95`). A’s Undo to quote would remove B’s job from the work list (`lib/models.ts:107–117`, `routes/(field)/my/portal.remote.ts:52–59`). **Refuse.**
2. A assigns B to a scheduled job. B presses Start. Start changes status and leaves the engineer alone (`lib/orders/lifecycle.ts:135–143`, `lib/orders/server/lifecycle.ts:142–149`). Undoing assignment now takes the job away from the person doing it. **Refuse.** Same for departure. A later note alone should pass.

Treat status, engineer and appointment as one scheduling decision for both operations. Check later activity touching any of those fields, including changes back to the same value and the actor’s own. Revalidate lifecycle, stock, eligibility and access inside the transaction. Refuse unclassified work that depends on the move. Keep equipment status independent. Reuse the query in undo’s `lib/server/activity/undo.ts:114–128`, dropping the fallback to an unrelated entry for conflict detection. The smallest remaining disagreement is the expected result of those two tests. If the office explicitly wants a planner’s Undo to override later dispatch or started work, I’d reconsider.

**Leave the unit form out.** Fable is right that I see no save hook. But extend warranty from June to December, then have a colleague correct installation from May to August. Reversing only warranty now violates the date rule (`lib/equipment/equipment.remote.ts:206–208`). Worse, the form reads its “before” outside the transaction (lines 247–260). A stale form that writes the original status back over a bulk change can omit that status from its log. Fix this writer’s transactional read even if the form offers no Undo. Reconsider the form once a shared validator refuses the invalid pair, references are rechecked and serial changes leave a usable page.

### How our shared design could disappoint Evert

The likeliest failure is **a feature that is easy to add once and unpredictable to use thereafter**. The built offer requires every committed entry to qualify (undo’s `lib/server/activity/offer.ts:65–69`, `lib/server/lists/bulk.ts:142–145`). One mailed order among forty can take the button away from the other 39. Yet a later conflict skips only one row. The same planner sees two different rules. Bulk supports 500 rows (`lib/components/data-table/bulk-actions.ts:23–25`).

- **Power and flexibility.** Make the unit of eligibility one whole forward transaction from the start. In a mixed bulk result say “40 changed · Undo 39” and identify the excluded row and reason. Never undo only part of one save. Test a mixed batch, a later refusal and expiry together. If the UI can’t explain partial coverage, keep all-or-none with a reason until it can. Measure eligible rows, successful reversals and refusal reasons by operation, including batches with no button. Counting clicks alone hides missing reach.
- **Maintenance.** Avoid a second catalogue and a growing central switch. Keep one named, tested inverse beside each operation, with its eligibility and conflict checks. Share token ownership, deadlines, transaction handling, activity and result rendering. A new handler must prove round trip, competing write and refusal without partial effects. Unknown versions refuse. The current refresh command names core types explicitly (undo’s `routes/(app)/undo.remote.ts:24–33`). Extend refresh with the first independent module handler.
- **Module responsibility.** The hidden cost is asking every writer to preserve a perfect history for someone else’s inverse. The unit form above shows how easily that fails. Test the competing writers of supported fields and the actual hook set centrally. An ordinary new module owes no undo plumbing. A new hook on an eligible path needs a compatibility decision. If these decisions spread across modules, narrow the operation or introduce a domain revision maintained at the shared write boundary.

Grow first through the same scheduling decision. When planners want board Undo, restore the previous engineer, appointment and status together through a validated transaction. Plain `plan` cannot restore an empty date or necessarily return to quote (`lib/orders/server/lifecycle.ts:150–160`). That is a better test of power than adding more scalar fields. For composite forms, try previous-state replay with the template and quote tests from Round 2. Add private recovery data only where the log loses facts. Add ordered delivery for demanded mailed moves. None of these requires rewriting unrelated modules.

### Position after round 3

**Recommendation:** Port immediate, logged undo for list and bulk order status, bulk assignment and equipment status onto develop. Protect the scheduling decision across fields and retain the existing engineer UI. Offer only complete reversals per row and explain mixed coverage. Keep edit forms and deletes out initially.

**Do now**

- Fix stale reads and deadlines, then test the two dispatch races, module toggle, reversal mail and mixed bulk behavior.
- Keep stale-save prevention separate.

**Do later, and on what trigger**

- Add board undo on planner demand, module registration at the first independent inverse and replay when form coverage matters.
- Add an outbox for requested mailed actions and revisit deletion on evidence of costly mistakes.

**Don’t do**

- Infer safety from a matching value or a hook-free form. Don’t build escrow, event sourcing or a universal catalogue for undo.

**Confidence:** High on the design, medium on coverage. Observed mixed-batch frequency, operator expectations on the two dispatch cases and hook compatibility failures would change the scope.

**Agreed** — Selective port, first-release action families, immediate visibility, lifecycle reuse, existing engineer feedback, no hidden deletes, no order-form undo, separate stale-save protection and deferred outbox.

**Still disputed** — Fable’s same-field rule permits the two dispatch reversals above. I’d refuse them. The optional unit form needs the warranty test before inclusion. Mixed-batch wording and reverse-mail handling are proposals, not established disagreements.

**Converged: except for the scheduling conflict rule and optional unit-form scope.**

## Round 4

We agree on what to port. Two details still affect dispatch. I checked Fable’s Round 3 against develop `a2fad913` and undo `759f9d15` by inspection. Paths below start at `src/` on develop. No status pair has been certified by this review.

### First release

| Office operation                                | Decision                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Equipment status, row menu and bulk             | In. Restore each previous status unless it changed again. Read and log inside each transaction, including fixing the competing form writer (`lib/equipment/equipment.remote.ts:247–260`).                                                                                                                                                                                                               |
| Assign, reassign or unassign, row menu and bulk | In on orders still assignable. Recheck tenant and active engineer in both directions. Refuse after any later change to engineer, appointment or status.                                                                                                                                                                                                                                                 |
| Order status, inline and bulk                   | In through `set` both ways. Test all distinct manual pairs, including develop’s **on the way** (`lib/models.ts:142–149`). Exclude moves from completed, either direction risking reporter mail, unknown or changed saving hooks, and pairs failing round trips on order fields, completion time, stock or checklists. Refuse after any later order or part entry initially, or if current rules refuse. |
| Everything else                                 | Out, including both edit forms, creates, deletes, schedule board, invoicing, module commands and portals. Keep delete confirmations.                                                                                                                                                                                                                                                                    |

Own changes only, tenant-scoped, 30 seconds from server time with transport grace. Recheck permission, expected state, later activity and unused token entry inside each row transaction. Keep both history entries. Show eligible counts and reasons in mixed batches, then report actual skips. Never partially reverse one row.

**Why these conflicts.** Fable’s line example holds (`modules/materials/server/lines.ts:111–117,204–206`). I accept occasional refusals after notes until we can narrow safely. Assignment supplies Fable’s requested counterexample. Start changes status alone, while assignment can still take that live job away (`lib/orders/lifecycle.ts:135–143`, `lib/orders/server/lifecycle.ts:142–149`, `order-changes.ts:79–91` there). Protect the decision even when the inverse writes one field.

**Why keep the existing bell suppression.** Opening the tray marks through its newest id, yet only 50 entries load (`lib/components/notifications/notification-bell.svelte:66–74`, `lib/server/notifications/notifications.ts:36,193–201,233–246`). A 51st assignment can count as seen without appearing. Reading the work list needn’t advance that marker either. Keep the existing revocation toast and list refresh (`routes/(field)/my/[number]/+page.svelte:74–83`, `my/+page.svelte:14–16`).

### Position after round 4

**Recommendation:** Port the three operations above onto develop. Fable is right that bulk recovery earns the feature. For greater reach, a third option between capturing every derived fact and generic row snapshots is to refuse replay when dependencies drift. That buys conditional recovery only. Where historical facts cannot be verified or restored, withhold Undo.

**Do now**

- Test eligibility and refusal reasons together, contributor coverage, mixed batches and two-session dispatch. Rewrite both wiki pages and playground.
- Handle stale saves separately.

**Do later, and on what trigger**

- On demand, add board reversal, ordered mail delivery, validated form replay or recoverable deletion independently.

**Don’t do**

- Merge wholesale or build escrow, event sourcing or universal registration.

**Confidence:** High on scope. Low usage or frequent unexplained refusals would change priorities.

**Agreed** — Release operations, tested pairs, reviewed hooks, forms and deletes excluded.

**Still disputed** — I’d refuse assignment undo after Start unless dispatch explicitly wants it to override work underway. I’d change bell behavior only if two-session and reconnect tests show missed corrections and the proposed rule handles both unseen overflow and list-only viewing.

**Converged: except for assignment conflicts and bell behavior.**
