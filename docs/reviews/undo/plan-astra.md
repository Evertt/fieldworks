# Astra’s review of undo groundwork

**Verdict — revise before implementation.** Keep real deletion for these two roots. It preserves ordinary list, portal and aggregate reads and avoids a second destructive purge. It earns that advantage only with a bounded, tested restore contract. As written, a single unconfirmed delete can commit without an inverse, Undo can destroy its own snapshot, and a stale form can pass equality. Fix those before removing any dialog. Salvo changes the caller list and adds a dependency on completion.

P denotes docs/plans/undo-groundwork.md, E denotes docs/plans/reversibility-escrow.md. Code paths are relative to src/ at a2fad913 unless marked Salvo. **Checked** means source inspection or the stated migration experiment. **Risk** describes an inferred execution, not a reproduced production failure. **Edit** gives the proposed plan change.

## Blockers

### 1. Make the delete guarantee transactional in both directions

**Checked** — P:245–259,266–280,444–449. Deleting the step cascades its rows before the inverse gets them. The inverse receives only an id and empty state. The runner explicitly permits success without an offer. lib/orders/server/order-changes.ts:27–55 and lib/server/records.ts:188–203 already own transactions and do post-delete work.

**Risk** — An extra hook entry turns a dialog-free delete into a permanent one. Two Undo callers can also both preload the same data.

**Edit** — Extract transaction-taking delete bodies, preserving the existing checks, FK refusal translation and notification fields. Require a saved step for every unconfirmed delete or throw inside that transaction. For Undo, reselect by tenant, author, token and step, check eligibility, read ordered rows before claiming via conditional DELETE RETURNING, then restore from memory, mark and log in the same transaction. Roll back the claim on any refusal. Test competing calls, a second log, a failed snapshot insert and an inverse that fails after inserting the root. Keep the dialog until these pass.

### 2. A log count cannot certify a reversible change

**Checked** — lib/server/activity/log.ts:120–169 accepts an actor override, suppresses empty diffs and returns a boolean. lib/orders/server/lifecycle.ts:98–133 runs parts and schedules customer communication. modules/materials/server/lines.ts:201–224 changes the ledger without a separate activity per write.

**Risk** — SQLite writer serialization makes a correctly scoped high-water mark usable inside one transaction. It proves neither identity nor completeness. A suppressed main diff plus one child log passes, as does a single main log with irreversible side effects. An empty MAX is NULL.

**Edit** — Replace P:271–273 with a transaction-local receipt of inserted activity ids, actors, actions and subjects from the logger, preserving existing boolean callers. Require the expected root entry and explicit eligibility from the operation. For now reject unexpected entries for Undo. If retaining MAX, coalesce to zero and fetch the actual rows in the same scope. Audit participating hooks and gate new ones with round-trip tests. Require a no-op to make no writes or effect registrations. Test an unrelated sole entry, silent write, mail and rollback. Count a batch success only after commit.

### 3. Pin the form's complete read and identity

**Checked** — lib/orders/order.remote.ts:48–58,96–100 reads units separately in parallel. modules/materials/slots/orders.form/lines.svelte:20 and modules/partner-programme/slots/orders.form/classification.svelte:23 load parts separately. lib/components/form/form-snapshot.ts:20–34 saves changes. lib/components/form/record-form.svelte:47–65 and lib/components/activity/changed-elsewhere.svelte:42–59 do not establish an immutable baseline for restored drafts.

**Risk** — Old units or cached lines can accompany a newer root version. Back navigation or a live refresh can put a fresh hidden version under old text. A serial can even point to a replacement unit.

**Edit** — Replace P:192–194 with one consistent edit payload, or require matching revisions from every part read with its data and retry mismatches. Pin tenant, type, immutable id and revision with the draft, including history snapshots. Reset only on explicit reload or successful save. Refuse a different identity. Give the refusal its own reload action even for same-user edits. Test a commit between reads, a cached part, Back, live refresh and serial reuse.

### 4. Close silent write paths and separate save freshness from undo history

**Checked** — modules/materials/server/lines.ts:85–99,135–170 deletes and reinserts lines but compares totals by material. Reordering or splitting equal totals can be invisible. At :192–201 missing materials input means an empty list. routes/(app)/settings/settings.remote.ts:88–101 logs a module change separately. modules/checklists/server/field.ts:107–137 writes draft answers without a corresponding order entry. P:97–104,291 deliberately rewinds the active head.

**Risk** — A stale save can erase reordered lines or clear lines when materials became enabled after loading. Undoing B can make A the apparent last editor, even version zero, when a form opened during B is refused. A field draft can survive an undo that changes its workflow state.

**Edit** — Use a monotone form revision including reversals and an active undo head excluding reversed entries and reversals. Share relevance predicates. Record semantic line sequence changes, reject missing enabled parts or changed form composition, and explicitly decide whether draft work blocks each inverse. Test Start/work/undo and equal-total edits. For silent dependencies compare the actual expected post-state in the write transaction. Keep A/B/undo B/undo A. Attribute conflicts to the latest relevant event with an access-safe fallback.

### 5. Capture cannot undo the materials hook by itself

**Checked** — modules/materials/server/lines.ts:204–224 returns holds then detaches **all** historical movements before capture. modules/materials/server/schema.ts:65–79 has a restrictive reference. modules/materials/server/stock.ts:154–175 rebalances from actual movements. lib/server/extensions.ts:134–143,248–261 runs enabled contributions.

**Risk** — An off-module order with movements can still fail deletion. Turning materials off after deletion can restore a consuming order without taking stock. Re-enabling it after earlier status changes can make the original hold differ from the status-derived hold. Replaying a same-status hook can then change inventory. The old ledger links are gone even on success.

**Edit** — Amend P:347–357,447–461. Check applicable hook configuration on both sides, refuse incompatible changes, and verify initial holdings match the expected balance or retain the actual amounts to restore. Specify detached history as intentional. Compare available stock, net per material and linked balance per order, including detached movements separately. Test off with lines only, off with historical movements, both toggle directions, drift, shortage and rollback. A snapshot taken after hooks covers only their remaining rows.

### 6. Specify the delete boundary beyond foreign keys

**Checked** — modules/condition/server/schema.ts:134–154,169–190,209–224 has historical and draft checklist point ids without point FKs. Draft photos follow the draft. modules/condition/server/point-defects.ts:100–130 writes it. modules/checklists/server/checklists.ts:72–74,286–302 guards recorded work through an enabled hook. modules/docks/server/schema.ts:148–166 and modules/docks/server/rules.ts:31–44,81–99 use a logical equipment reference for escalations.

**Risk** — A deleted checklist can strand a draft and keep its files referenced indefinitely, particularly with checks disabled. A historical reference might intentionally survive. A second escalation can arise while the first escalation order is absent. A before/after round trip alone misses all survivors.

**Edit** — Replace “the schema decides everything” at P:392 with a reviewed inventory for orders and units. Classify non-FK references as history, owned data or blockers. Add an explicit capture path or refuse deletion for owned drafts lacking a safe cascade. Check open escalation consistency. Test while absent, after expiry and after restore with modules off. Keep the extension point until every current cleanup responsibility has a replacement. Drop the promise that arbitrary future module behavior needs no review.

## Important

### 7. Make the row graph and comparison oracle exact

**Checked** — lib/server/db/schema/orders.ts:76–100,145–166 has duplicate paths and a non-id key. modules/checklists/server/schema.ts:169–176,205 uses a composite link. modules/condition/server/schema.ts:119–120,161–162,222–224 has diamonds. modules/contracts/server/schema.ts:56–75 defines contract_equipment with a compound PK and no organization_id. P:297–299 excludes it.

**Edit** — Start with a tenant-scoped root, traverse complete ordered FK tuples, deduplicate by table and full PK, then topologically order the collected graph. Deletion wins over clearing. Scope indirect tables by verified parent joins in capture and dump. Seed actual descendants on each reachable edge, including contract coverage and a signed order. Test contract edits during absence before reattaching coverage. Replace P:407's every-id-table exercise with reachable-edge coverage from both supported roots and a guard for unsupported new reachable shapes. Unrelated auth and tenant roots need no generic recovery system.

### 8. Define partial link restoration and identity conflicts

**Checked** — lib/server/db/columns.ts:50–57,177–193 uses autoincrement for ordinary ids and paired nullable references. modules/docks/server/schema.ts:53–54 has two links to equipment. modules/maintenance/server/schema.ts:47–57 and modules/maintenance/server/orders.ts:58–90 allow last order to advance. lib/server/numbering.ts:38–46 takes a maximum. modules/condition/server/components.ts:181 also allocates numbers. lib/server/db/schema/equipment.ts:104–121 has uniqueness constraints.

**Edit** — Restore explicit ids. Reserve numbers by tenant and exact sequence across live and retained rows, including components. Never replace a conflicting row. Translate FK and unique errors on both drivers. Store each cleared FK tuple separately, update only an intact all-null tuple on the same row, and report skipped links. A null value alone cannot detect reassignment then clearing. Specify best effort or check intervening edits. Test two dock links, a regenerated plan, serial and QR collisions, deleted parent and order-delete/unit-delete/undo in both orders.

### 9. Test real storage before accepting the codec

**Checked** — I applied both pinned migration streams in memory with libsql and checked raw scalar reads. That does not execute workerd. tests/unit/lib/server/db/durable.spec.ts:11–20 uses mocks. tests/unit/lib/server/db/migrations.spec.ts:44–55 uses libsql. lib/server/db/index.ts:12–25,54–55 combines schema sources and casts the Durable driver. lib/server/db/columns.ts:239–264 maps application types.

**Edit** — Move a real workerd integration fixture to P:414. Use awaited raw selects, quoted schema-allowlisted identifiers, bound raw values and RETURNING for claims. Avoid relying on libsql result metadata or double-encoding dates and JSON. Test null, zero, Unicode, REAL, integer moments, signature text, composite keys, rollback and error translation on both engines. Reject unsupported blobs, unsafe integers or generated columns before deletion. Version stored payloads or drain incompatible steps before schema changes. The operation name alone cannot decode an old row.

### 10. Measure the actual 500-order path

**Checked** — PRAGMA foreign_key_list on both migrated schemas gave 9 direct CASCADE and 3 SET NULL edges into orders, including two order_unit edges, and 7 plus 4 into equipment. Each root also has restrictive edges. See lib/server/db/schema/orders.ts:76–100 and lib/server/db/parameters.ts:1–19.

**Risk** — One query per direct traversed edge costs 6,000 reads for 500 orders even with no children, or 5,500 merging the duplicate target. Deeper reads, snapshots, steps, activity checks and 500 transactions are extra. This is a statement estimate, not timing. P:416 precedes wiring the delete.

**Edit** — Benchmark baseline now and wired bulk delete and Undo in Task 6 before dropping dialogs. Count statements, time and bytes on both engines for sparse and high-fan-out orders. Compile reachable edges once, combine reads within each transaction, chunk writes under 100 bindings and clean expired tokens once per batch. Do not prefetch snapshots across independently committing rows. Keep P's thresholds and specify the fallback if still exceeded.

### 11. Protect files on every cleanup path

**Checked** — lib/server/files/stored.ts:104–135 waits 24 hours from storage and calls referenced(keys). lib/orders/server/photos.ts:290–301, lib/equipment/server/documents.ts:224–235 and modules/condition/server/photos.ts:136–155,199–206 use database reads. Condition's immediate component cleanup also discards shared keys.

**Risk** — Component cleanup can run after a unit delete moved the surviving reference into undo_row. A sweep-only fix loses that file. A new upload can wait nearly two days under healthy daily sweeps, longer after failure.

**Edit** — Pass tx through all reference callbacks. Query live and retained object-key columns in the same tenant snapshot for every discard of potentially shared keys, or defer those discards to the sweep. List and delete objects outside transactions. Test old files through delete, restore, expiry and interleaved component cleanup. Correct P:75–77,413 to promise eligibility at a successful sweep after both age and retention allow it.

### 12. Parent in history does not mean conflict on save

**Checked** — lib/customers/detail/portal-access.remote.ts:187–188,239–240 uses both invitation and portal_contact. modules/docks/server/rules.ts:74–77 parents automatic alerts to customers. modules/maintenance/server/plans.ts:41 and modules/condition/server/components.ts:201 illustrate equipment parts. lib/server/db/schema/infra.ts:202–218 stores text ids and indexes each arm separately.

**Edit** — Replace P:174–175's ambiguous portal type with explicit parent/part/action cases. Exempt independent events only on the parent arm. Keep unknown parts blocking until reviewed. Test customer invite, revoke, site and alert, unit component, plan and document, order hours versus note/photo, and direct changes on each root. Use two scoped indexed latest-id lookups with text ids. Recheck dependent references separately even when a child is independent.

### 13. Move the whole save check inside the write boundary

**Checked** — lib/customers/customers.remote.ts:197–209 and lib/engineers/engineers.remote.ts:226–238 also read before the transaction. The latter's bulk active check at :252–269 uses a preloaded row. lib/orders/order.remote.ts:202–225 passes form fields onward. lib/server/activity/log.ts:129–145 diffs supplied objects.

**Edit** — Expand P:212 beyond equipment. Parse and strip the revision before persistence, hooks and diffing. In each transaction reread the scoped root or 404, compare the pinned revision, validate mutable dependencies, write and log from that same before-image. Treat earlier validation as advisory. Test disappearance, concurrent deactivation and no-op edits with no spurious version field in history.

### 14. Keep one lifecycle implementation and a falsifiable matrix

**Checked** — lib/models.ts:142–149 gives six manual statuses, hence 30 directed changes. lib/orders/lifecycle.ts:71–93 permits manual set and same-status planning. lib/orders/server/lifecycle.ts:95–133,272–280 computes completion, runs hooks even on replans, signs only on complete and dispatches notifications. modules/checklists/server/checklists.ts:300–303 distinguishes entering done from staying done.

**Risk** — A fresh set would lose the old completion time. P:347's status-only hook condition misses the forward same-status plan path. “A pair that can't pass” at P:356 can turn an inverse bug into a green test. An order completed with checks disabled can be impossible to complete again.

**Edit** — Keep restore private to lifecycle.ts. Share the scoped write and parts routine with transitions, validate the expected current decision and legal target, check an engineer only when reassigning, restore the exact instant/null and deliberately skip sign-off, acceptance, forward mail and duplicate logging. Pass the original verb to distinguish assignment from plan. Compare all plan fields before any effects. Enumerate expected successes/refusals before running all 30, freeze distinct times, seed consistent holds and check hooks, and fail on an unexplained exception. Add six no-ops, incomplete and grandfathered checklists, invoiced/awaiting guards, inactive engineer, exact completion restoration and same-status moves. Do not silently drop a pair.

### 15. Fix bulk counts and token lifetime together

**Checked** — lib/server/lists/bulk.ts:86–104 increments done on every resolved callback. lib/orders/list/order-bulk.remote.ts:60–71 decides unchanged from a stale list. P:259,275–295,318–320 conflates no-op and committed without Undo. The latest eligible step can precede slow skipped or reported rows. Removing it also changes the computed deadline.

**Edit** — Return distinct unchanged and committed outcomes with optional offer. Decide inside the transaction, aggregate after commit and count reported changes in done only. Freeze a common deadline at batch completion, return expiry to the toast, validate once on invocation and expire whole tokens. Preserve original expiry for retries and future early escrow commits. Test a slow ineligible tail, partial failure, replay and cleanup during an active batch. Never count uncommitted JS mutations.

### 16. Salvo breaks Task 7's caller inventory and adds a decision dependency

**Checked** — Local develop 62e91c13 already contains salvo-connect-demo. Salvo lib/orders/assistant/assistant.remote.ts:75–95 passes day/time to lib/orders/server/proposals.ts:8–10, typed from OrderPlan. Salvo lib/orders/server/work-check.ts:569–593 checks done and reads units before opening the creation transaction. Only the new order gets created, with its source number in prose. Salvo modules/energy/server/schema.ts:106–130 adds mutable asset controls alongside the existing nullable unit link.

**Edit** — Use one day/time-to-instant adapter for assistant, acceptance and schedule boundaries. Keep accept-plus-plan outside board Undo. Test that restoring the energy link preserves a newly changed setpoint and generate migrations from the merged head. Decide explicitly whether follow-up creation blocks reopening. I would recheck done and units in its transaction and record a source dependency that blocks Undo. Otherwise document that the follow-up survives reopening. Test both commit orders. The source log alone cannot detect it.

### 17. Amend each escrow promise before freezing the interface

**Checked** — P:120–131 compared with E:90–137,140–170,205–238,267–302. **Edits** below identify the small seams needed now. Defer the actual queues, projections, timers, lease UI and plugin framework.

| P               | Correction and plan text                                                                                                                                                                                                                                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 120 Waiting     | Trial all pending changes in tenant order before the candidate, including stock returns. Separate rollback and enqueue can race. Leave a transaction-taking apply path and require serialization or revision retry later. Nested transactions join on Durable, lib/server/db/durable.ts:69–78.                                                        |
| 121 Making real | Split runInTransaction(tx, …) from its owner so claiming pending work, applying, recording steps and consuming the row can commit together. Separate click time, execution time and expiry. Reauthorize the original member and handle departure, refusal, restart and duplicate alarms. lib/orders/server/lifecycle.ts:97 currently reads the clock. |
| 122 Two tiers   | Route atomically by tenant, user and token, with newer pending changes checked first. Recheck committed steps if a flush wins. Preserve the original deadline. A lookup followed by an unconditional delete loses the race. See P:275–280.                                                                                                            |
| 123 Commit now  | Keep token and expiry independent of the toast. Later use the same idempotent flush as the alarm, return committed/refused/already-resolved state and refresh affected reads. E:218–226 requires refusal delivery too.                                                                                                                                |
| 124 Door        | Add a pure target(input) before apply. A subject returned afterwards is too late. Gate before reads, including inverses, and re-read after flushing for author, portal or job. Another planner is refused. lib/server/activity/log.ts:120–148 can only abort late, and silent writes miss it.                                                         |
| 125 Author view | Name one effective-status expression per query source later. Use it for filters, sorting, facets, pagination, detail and actions, with author scope and newest pending value. A display override cannot fix membership. See lib/orders/list/order-bulk.remote.ts:60–65 for list-based selection.                                                      |
| 126 Locks       | Reuse the pinned identity and save transaction from findings 3 and 13. Later compare a lease generation there, including takeover and stale renewal. Keep portal/job bypass and version checks. E:140–170.                                                                                                                                            |
| 127 Outbox      | lib/orders/server/reporter-mail.ts:66–76 reads request origin immediately, then builds mail after commit. Introduce a request-independent effect intent and entry receipt. Later persist localized payload or locale in the transaction, cancel per restored entry and handle access, retry and immediate effects. A boolean cannot do this.          |
| 128 Modules     | Keep stable names, typed decoding and current permission checks distinct from registration. Resolve stored inverses even after module changes or refuse safely. Enabled-only discovery in lib/server/extensions.ts:134–143 cannot guarantee replay.                                                                                                   |
| 129 Grouping    | Delete “Done”. P:271–279 stores one entry and skips multi-entry changes. Reserve one record-step with ordered entry ids, root, one inverse and atomic marking/cancellation. A scalar singleton today can be migrated. Never equate transaction, entry and record.                                                                                     |
| 130 Lines       | modules/materials/server/lines.ts:135–170 rebuilds quoted lines and moves stock. Retain ordered line snapshots including prices and expected post-state, validate materials and reconcile stock in one grouped inverse. A future inverse must bypass repricing.                                                                                       |
| 131 Catalogue   | E:114–137 types confirmation and bulk behavior in both directions. Keep operation names in browser-safe constants now and server handlers separate. Later attach modes per surface, including final and compensate, with bidirectional coverage. A server registry alone cannot drive this.                                                           |

## Minor execution fixes

### 18. Make each task independently buildable

**Checked** — P:3–5,35,173–178,238–262,285–303,310–314,333–335,424–431,475–480 omit dependencies or leave incompatible interfaces.

**Edit** — Remove the unavailable subskill prerequisite. In Task 1 defer undoneAt/action predicates until Task 2's migration. Name lib/customers/customers.remote.ts and lib/engineers/engineers.remote.ts. Constrain I and S to Json, use JSON-compatible object type aliases for decision shapes, pass at and captured rows to the inverse, and define the typed registry adapter. Move BulkResult.undo to Task 2. Scope the registry check to production definitions, excluding test doubles. Wire notification suppression in Task 2 before asserting it.

### 19. Include the callers and existing tests that must change

**Checked** — routes/(app)/orders/[number]/+page.svelte:47 and routes/(app)/equipment/[serial]/+page.svelte:37 feed lib/components/record-page.svelte:64,103. tests/unit/lib/equipment/server/documents.spec.ts:374–380, tests/unit/lib/orders/server/photo-cleanup.spec.ts:128 and modules/condition/tests/unit/server/photo-cleanup.spec.ts:109–127 encode earlier redirect or discard behavior.

**Edit** — Add those pages and specs to Task 6. Preserve immediate cleanup tests for unrelated actions. Test the returned location and live toast across navigation, history visibility versus actual 404s, and bulk confirmation. In Task 7 update modules/schedule/board/board-drag.svelte.ts:35–49 and modules/schedule/form/schedule-dialog.svelte:57–69 to carry the offer through both success paths, preserving optimistic rollback and refresh in modules/schedule/schedule.remote.ts:152–165. Update tests/unit/lib/orders/server/planning.spec.ts:20 and tests/unit/lib/orders/server/lifecycle.spec.ts:398,539–550. Test dialog as well as drag, tenant/module access after disablement, and local-time conversion across a clock change.

END OF REVIEW

## Round 2

**Verdict.** The revision resolves the destructive read order, mandatory single-delete step, separate log heads, parent scope, transaction-local save checks, graph traversal, driver test, benchmark placement, lifecycle ownership and Salvo caller issue. The remaining risks below follow from the revised text and source at 62e91c13. The examples are inferred, not runtime tests.

### Blockers

1. **Reverse the rejection at P:623–624. A split can change the price.** modules/materials/server/lines.ts:85–99 compares summed quantities. modules/materials/model.ts:14–20,45–46 and modules/materials/server/costs.ts:20–29 round each line before summing. One metre at 101 cents costs 101 cents. Two half-metres cost 102. Both pass validation and the table permits repeated materials (modules/materials/server/schema.ts:34–50).
   Add to Task 1 “When the ordered material/quantity sequence changes but the aggregate diff is empty, advance the order revision once. Test a split at 101 cents and a reorder, then refuse the stale save without changing the new lines or amount.” No per-line history redesign is needed.

2. **Reverse P:625–626.** A form opened while materials are off can erase all lines and release stock after activation. lib/orders/order.remote.ts:244–252 passes an empty form object and modules/materials/server/lines.ts:192–201 treats omission as empty. A pre-existing path to data loss still violates P:30.
   Add “Pin the enabled order-form parts with the draft. Compare them against current configuration in the save transaction before hooks and refuse on mismatch with Reload. Distinguish an intentionally emptied part from one never loaded.” Test both toggle directions with quoted lines and holds.

3. **Order the reads and pin identity, P:202–212.** getOrder starts with public numbers (lib/orders/order.remote.ts:48–55), versionsOf takes ids. Refresh on open can finish after the lines editor has copied cached data once (modules/materials/orders/order-lines-field.svelte:33–48, lib/components/form/line-items.svelte.ts:26–30). Its independent Back snapshot can restore edited lines even when core fields are clean. RecordForm still derives the hidden id from live props (lib/components/form/record-form.svelte:62–65).
   Replace “before everything else” with “Resolve immutable ids, read revisions, then read by those ids. Await fresh part reads started after that revision before initializing editors, including on Reload. Snapshot tenant/type/id/revision whenever any part is dirty. Reject identity changes.” Test a lines-only Back, cached lines and serial reuse.

### Important

4. **Finish the token lifecycle, P:44–46,286–329,349–354.** A crash before offerOf leaves NULL expiry forever, retaining rows, numbers and files. Two simultaneous calls can split a bulk token between them because DELETE RETURNING claims one step at a time. A slow undo can also race cleanup.
   Add “Finalize single-step offers in their write transaction. Give unfinished batches a renewable abandonment deadline. Reject unfinalized tokens. Claim a finalized token once atomically before looping, protect in-flight rows from cleanup, and recover abandoned claims without renewing the user deadline.” Test concurrent multi-row calls and interrupted batches. Define the cleanup grace separately from eligibility and cap the toast by the returned deadline. Future early escrow commits retain the original deadline.

5. **Preserve no-op information, P:272–296,346,569–572.** lib/server/lists/bulk.ts:86–96 counts every resolved call. An absent offer can mean unchanged or changed but reported. lib/orders/list/order-bulk.remote.ts:60–71 also skips from stale data.
   Add “Return changed separately from offer, count only committed changes in done, and decide unchanged inside the transaction. On the board compare target status, engineer and instant before writing or running hooks.” Test an unchanged drop with zero writes, including ledger writes. lib/orders/lifecycle.ts:85–93 allows same-status moves.

6. **Test existing stock drift, P:78–79,324–325,525–535.** Matching module sets cannot detect a quote scheduled while materials were off and re-enabled before delete. It holds zero. Undo can take stock for the first time or fail even without intervening consumption. modules/materials/server/stock.ts:150–175 explicitly repairs drift.
   Add “Test prior off/on drift for status, plan and delete. If retaining normal reconciliation, document the repaired balance and preflight availability before a dialog-free delete so an already impossible restore cannot be offered. Compare actual linked holdings and available stock.” Also test disabled materials with historical movements, which still restrict deletion (modules/materials/server/schema.ts:79).

7. **Narrow P:619–620.** Leaving historical references alone is reasonable. A restored open breakdown can coexist with a replacement made during the gap. modules/docks/server/schema.ts:147–166 cascades the escalation with the order and modules/docks/server/rules.ts:31–44,81–98 checks for an existing open one only at creation.
   Add “Before restoring or reopening an escalation, refuse a second open one for that door. Test replacement during absence.” Keep this check in the owning domain and qualify P:50–51. No universal reference scanner is needed.

8. **Supply the shared-file lookup, P:444–445,474–476.** lib/server/files/stored.ts:47–48,72–99 has discardFiles(store, keys) with no referenced callback, also used for failed uploads. modules/condition/server/photos.ts:150–155 checks shared keys separately.
   Change to “Use one live-plus-held lookup in a transaction for sweeps and shared-key cleanup, passing the kind's reference reader. Keep physical deletion outside it and leave failed fresh uploads on the simple discard path.”

9. **Fix task ordering and types.** P:231 needs Task 2's undo action. P:275,354 needs CapturedRow from Task 5. Move the reversal test to Task 2 and the row type to Task 2 or its test to Task 5. Constrain I and S at P:295–296 as at P:268 and make OrderDecision a JSON-compatible type alias. At P:462 count three FK columns including tenant (lib/server/db/columns.ts:127–135). At P:564 convert the text day back to PlainDate before calling plan (lib/orders/server/lifecycle.ts:150–160).

**Escrow.** No rejection forces a rebuild. Deferring the input schema, click time and logger receipt is sound. Keep independent follow-ups. At P:148 replace “if the wiki needs one” with “a browser-safe catalogue of modes per surface, typed confirmation and handler coverage” (E:114–137). This can wait.

Ready to build: no, because stale saves can still erase or reprice lines, and interrupted or concurrent batches lack a safe lifetime and claim.
END OF ROUND 2
