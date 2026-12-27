# Mobile UX implementation notes

First pass on 27 December 2026, from `693e78be`. The [plan](mobile-ux.md) remains the release
checklist. **Keep release 1 out of real customer sign-off.** A device can clear stale marks
it knows about. The server still needs to bind both approvals to one reviewed revision and
keep the approved copy through corrections.

## What changed in the Simulator

These are observations from successive debug builds on synthetic data. Use the scenarios
below for a fresh seed. Order numbers in a fresh trial may differ.

- **Engineer, Dutch, iPhone 13 mini.** Recorded a defect on door D-17 at 87%, chose the
  final stage and saved. The next point was marked inapplicable. A note saved with the
  server stopped survived a restart and appeared once in the database on reconnect.
- **Engineer, Dutch, iPhone 13 mini.** Selected one cylinder with two on the van. Stopping
  the service before saving kept the choice on screen without a consumption. Reconnecting
  and saving added one line and one movement of −1. A separate time entry with 25 minutes
  outbound suggested 25 back. Two minutes of work could not overwrite 36 h 30 min.
- **Planner, Dutch, iPhone 13 mini.** Resumed “Inspect door tracks” at Extra after changing
  tabs. The database held one order and one creation receipt for the resulting number.
  On the SE in English, the same order opened via search and via the list with the same
  viewport and 44 × 44 pt search control.
- **Customer, Dutch, iPhone 17.** Scrolling a quotation hid Back and Notifications during
  the first pass. Both remained visible after the fix. Reopened invoices, quotations and
  energy through More. The chart title, date range and legend each fit on their own row.
- **Engineer, Dutch, iPhone 17.** On the 16-unit inspection, the open-work list took the
  engineer to the missing reason above the keyboard. Saving the reason cleared just that
  warning. D-17 still showed 3 of 9 answers.

## What to try

| Plan   | Interaction                                                                                                                        | Observable result                                                                                                                                                                                  |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1, M1 | Reject a point, choose the largest extent and final stage, enter a percentage, save, then skip the next point.                     | Controls fit at 375 and 402 pt. Check the actual fieldset and button contents in both languages. Unit identities wrap in the planner as well.                                                      |
| R2     | Use the installed app's local note action with and without a connection.                                                           | The exact text enters the existing owner-scoped queue. A newer edit stays in the field. A local receipt survives relaunch.                                                                         |
| R3, H1 | Choose a part and go straight to completion. Try the same with a defect, advice, an unsaved note or a photo.                       | Save, review or explicitly discard. The customer cannot sign over that edit. Choosing a part leaves the stock untouched until Save.                                                                |
| H1     | Open completion on an unfinished inspection. Tap a unit missing a rejection reason. Fail a remark save.                            | Progress identifies the missing answer. Tapping the unit focuses the reason. A failed remark stays available for retry or discard back to the last acknowledged text. A failed module shows Retry. |
| R4, R5 | Tap a pad, cancel a drag, confirm a short mark by name, then leave or correct the job.                                             | A tap or cancelled stroke cannot become a signature. Leaving asks before clearing. A refusal clears both marks. The unsigned route requires a reason.                                              |
| R6     | Submit an empty report, then correct one field at a time. Try a time range and a photo upload.                                     | Local rules recheck after submission. Remaining errors stay visible and the first problem is reachable.                                                                                            |
| R7     | Stop the server before Save. Separately drop a response after commit.                                                              | A proven connection failure retains the input. Lost material and completion responses offer a server check. Checking sends no second write. An uncached job has a way back to saved work.          |
| H2     | Add travel to an order with entered hours, then try adding two minutes of work.                                                    | Return defaults to outbound and can be cleared. Travel preserves the entered labour. Replacing it shows the delta and requires office reconciliation.                                              |
| R8, P4 | Start an order, visit Day and Customers, then start New order. Resume and submit. Lose the response or fail the first detail read. | The active planner session restores the step and unit selection. Retry the same creation to recover its number. After acknowledgement only the detail read needs a retry.                          |
| M2     | Search on the SE with the keyboard shown. Open Invoices, Quotations or Energy on the customer phone.                               | Compare the opened order to one opened through Orders. Detail pages retain their Back control and bell when the tabs shrink.                                                                       |

## Server work and remaining limits

- **H3** has a gated, read-only `getVisitReview` and an explicit public projection. Its parts come
  from the PDF contributors. It checks open checklists and missing stock without simulating a save.
  Printable copies list photo numbers and upload metadata. The preview flags a missing result when
  no completed checklist describes the work. The result field, its storage and the engineer review UI
  still need to be connected to the versioned completion path.
- **H4–H6** are next. Keep existing clients working while introducing the disabled completion
  path, transactional comparison, receipt, immutable document and re-signing. Test concurrent
  changes, narrower site access and every print or delivery path before enabling handover.
- **H1, H2** still need a recoverable time draft, all contributors disappearing mid-edit and the
  billing decision. Keep the entered amount protected until that decision is made.
- **R7, R8** still need failure testing across all writes and device storage policy. The planner
  draft list lives in its shell. It doesn't promise recovery after termination. Selected files must
  be picked again. Preserve the two note actions pending the decision in O2.
- **M1, M2** cover specific bounds, text wrapping, navigation and keyboard fixes. The broader
  visual hierarchy, copyable numbers, every long-name fixture, larger text and deliberate zoom
  still need work or verification. The Simulator checks used light appearance. The two language
  checks on 375 and 402 pt inspection forms are browser tests.
- **P4** uses a tenant-scoped receipt in the order creation transaction. Deploy the generated
  SQLite and Cloudflare migrations with the server before distributing a client that sends the new
  fields. The original occasional post-create error remains unattributed. The reproducible cases
  are a failed detail read, a lost response and Back across the wizard's shallow history.

## Repeat the checks

On 27 December, the full unit and component run passed 5,062 tests with one skipped.
The 30 browser suites below passed all 174 tests, including 20 consecutive planner creations.
The native library passed all nine tests. The project check and Knip passed. The project
check still reported one lint warning and 207 Svelte warnings. This was the mobile subset
of the browser suite. The earlier inspection timeout did not recur after separating the
layout and grading cases and waiting for the saved answer. Its exact cause remains unproven.

Use the [verification matrix](mobile-ux.md#how-to-verify-and-release) and the isolated trial
with mail disabled. The longer planner race test is opt-in. Run the mobile regression group
on macOS with the shared lock. The file groups use zsh or bash brace expansion.

```bash
pnpm run check
pnpm knip
pnpm test:unit --maxWorkers=2
PLANNER_STRESS=1 lockf -k /tmp/fieldworks-tests.lock pnpm exec vp test run --project e2e \
  src/tests/e2e/{portal,portal.unsigned,portal.frame,portal.photos,portal.earlier,portal.live}.test.ts \
  src/tests/e2e/{client,client.layout,client.tenancy,client.photos,client.acceptance}.test.ts \
  src/tests/e2e/{client.head-office,client.sites,client.progress}.test.ts \
  src/tests/e2e/{planner.new-order,planner,planner.more,i18n,orders,errors}.test.ts \
  src/modules/checklists/tests/e2e/checklists.{portal,work-orders}.test.ts \
  src/modules/condition/tests/e2e/condition.portal.test.ts \
  src/modules/materials/tests/e2e/materials.{portal,orders,tenancy}.test.ts \
  src/modules/energy/tests/e2e/{energy,energy.portal}.test.ts \
  src/modules/invoices/tests/e2e/invoices.test.ts \
  src/modules/quotations/tests/e2e/quotations.test.ts --maxWorkers=2
```

For the [native build](../agents/mobile.md), use a disposable simulator and the trial server
as `MOBILE_BACKEND`. After the mobile build, run
`cargo test --manifest-path src-tauri/Cargo.toml --locked --lib` with that same origin.

Simulator coverage used iOS 26.5, default text size, a 13 mini, SE (third generation) and 17.
Real reception loss, camera, physical handover, assistive technology, Android, staged upgrades
with outstanding writes and the full release matrix remain separate checks.
