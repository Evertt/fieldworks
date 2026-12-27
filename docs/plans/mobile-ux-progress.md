# Mobile UX implementation notes

Work on 27 December 2026, from `693e78be`. The [plan](mobile-ux.md) remains the release
checklist. **Keep release 1 out of real customer sign-off.** The reviewed signing path is
disabled by default. Only build a disposable local trial with `VITE_VISIT_APPROVAL=1`.
Use an isolated database, synthetic jobs and the trial's disabled mail transport.
Turning off the pilot leaves existing approved copies and their write protections intact.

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

## Second Simulator pass

On iPhone 17 at 402 pt, open **Nog te doen** with one rejected point still missing its
explanation. Door D-17 showed **1 afkeurpunt zonder uitleg** under **3/9 punten**. Selecting
the warning focused the explanation above the keyboard. Saving it cleared just the warning.

In the signing pilot, open an in-progress job without a checklist. Leave the result blank
and try to continue. Give a result and select a recipient. After checking the review,
set a temporary code, draw and confirm the engineer's mark. The customer should see the
top of the work order with the keyboard closed. Try Back and **Make a correction**.
The result and chosen destination should survive returning with the right code. Both
people need to sign the revised text again.

The Simulator exposed a keyboard issue during return. The webview moved the buttons and
revealed the page below the modal. The private page now leaves layout while the customer
has the phone. Sign out appears only for recovery. On the final pass an incorrect code
kept the page hidden, the correct code opened the saved copy, and its PDF opened in the
native viewer. For the test repair, compare the repair description and result, unit L-02,
one emergency stop switch, 5 h 45 min and the two names and marks. One separate trial
with a selected recipient logged the PDF attachment locally. No external delivery was tested.

## Corrections after signing

The office starts from a completed, signed pilot job. Choose **Reopen for correction**,
adjust the team total or the description of the work performed, and explain the change.
The customer can see that reason and the editor's name. **Request a new signature** opens
a proposal. An unsigned first visit, an old sign-off without a stored version and an
invoiced job have no correction action.

The following checks used the isolated Dutch trial on an iPhone 17 with iOS 26.5.
The office submitted the changes in the desktop browser.

1. Open a request from the customer's bell. Confirm a drawing without submitting it.
   Have the office change the deduction from 45 minutes to 30. The portal should clear
   the drawing, explain what happened and show the new proposal at the top. On job
   01961 the total changed from 41 h 30 min to 41 h. The customer also reviewed the
   updated sentence about the emergency stop. Sign as the logged-in contact.
2. Open **Earlier signed versions**. The first version still has both names and marks.
   The current version has only the customer's new mark. Check the author, reason,
   total and signatures in the native PDF preview. The first PDF showed a question
   mark in the time comparison because Helvetica lacks the arrow glyph. The final
   preview showed both totals separated by a printable `->`.
3. On **My work**, open a request for an older job. Pick a six-digit code privately and
   hand over the phone. On job 02466 the customer signed for 5 h 15 min instead of
   5 h 45 min. A wrong code kept the private page hidden. After the online unlock,
   the request left the list and the signed history was available.
4. Withdraw another request from the office while the customer still has the phone.
   A stale submission must return control to the engineer without confirming anything.
   Job 01951 retained its one signed version, 36 h 30 min and one cylinder.

## Server work and remaining limits

- **H1** now calls out each missing explanation separately from the answer count. Reproduce
  with 3 of 9 answered and one rejected without a reason. Tap the warning, enter the missing
  reason, then return. The warning clears while the count stays at 3 of 9.
- **H3** uses the gated read-only preview and the same printable contributors for
  `prepareVisit`. The latter takes the result and recipients in a request body. A job without
  a checklist needs a result. Review includes materials, advice, time and numbered photos.
  Follow-up and email are shown separately. No scheduled follow-up is inferred from this visit.
- **H4** rechecks access, readiness, recipients and the exact document inside the completion
  transaction. It compares again after saving module changes. One operation ID and payload
  can recover a receipt without another transition or email. Delivery on retry is unknown.
  The existing form remains available when the switch is off.
- **H5** stores the wording, marks or unsigned reason and scope at acceptance. PDF, mail,
  print and portal views can use this copy. A narrower site audience must be denied a full
  copy. Legacy records never acquire a fabricated approval.
- **H5 corrections** reopen the document in a separate tenant-scoped proposal. The last
  approved facts and completion date remain in place. The underlying order stays
  `completed` for historical reporting. The office sees a waiting badge, and billing
  excludes the order and rejects issuance of an existing draft. Replacing a proposal
  invalidates the previous review. Withdrawal preserves the original even with the
  pilot off. Only a fresh customer signature can accept changed work. The server
  rechecks the order, access to the whole signed copy, revision and signing identity.
  Approval appends a copy, updates the current sign-off and hours and closes the
  request in one transaction. Recorded time gets an adjustment, and typed time stays
  a single total. No stock or completion hooks run again.
  Deploy the matching migration with the server before distributing this build.
  Use `drizzle/0077_work-order-corrections.sql` for SQLite or
  `cloudflare/migrations/0069_work-order-corrections.sql` for Cloudflare.
- **Limits** Corrections cover total labour and the public result. Individual time lines,
  parts, checklist answers and photos stay locked. Reapproval sends no automatic email.
  The office can resend the current PDF. Delivery receipts and the next stop belong to H7.
- **H6** uses a modal customer page and a temporary six-digit return code chosen privately
  by the engineer. Returning also checks the engineer session online. A tab reload can only
  offer sign-out. The code and signatures are held in memory. Treat this as a prototype.
  Test app switcher previews, forced termination, platform navigation and accessibility
  on hardware, and agree the acknowledgment method with operations before enabling it.
  Signing needs a connection.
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

All 218 checks in the 40 browser suites below passed together with three workers.
They include 20 consecutive planner creations, recovery after reload, a lost
completion response and two successive corrections of the same job.

The signing tests create their own jobs. Using the engineer's scheduled jobs left
other tests without a visit to start on the same worker.
The office status test now checks the active option after each keystroke. The
dashboard crash recovery test timed out twice with two workers. It passed in the
six-suite, 32-test run on one worker and in the final full group. The cause of
that timeout is still unknown.

The full unit and component suite passed 5,072 tests with one skipped. It includes
withdrawal, site and company access, duplicate submissions, rollback, and refusal to
issue an existing invoice draft while a correction is pending. The native library
passed all nine tests. Knip passed. The project check reported one lint warning
and 207 Svelte warnings.

Use the [verification matrix](mobile-ux.md#how-to-verify-and-release) and the isolated trial
with mail disabled. The longer planner race test is opt-in. Run the mobile regression group
on macOS with the shared lock. The file groups use zsh or bash brace expansion.

```bash
pnpm run check
pnpm knip
pnpm test:unit --maxWorkers=2
PLANNER_STRESS=1 lockf -k /tmp/fieldworks-tests.lock pnpm exec vp test run --project e2e \
  src/tests/e2e/{portal,portal.unsigned,portal.review,portal.frame,portal.photos,portal.earlier,portal.live}.test.ts \
  src/tests/e2e/{client,client.layout,client.tenancy,client.photos,client.acceptance}.test.ts \
  src/tests/e2e/{client.head-office,client.sites,client.progress}.test.ts \
  src/tests/e2e/{planner.new-order,planner,planner.more,i18n,orders,errors}.test.ts \
  src/tests/e2e/{notifications,orders.undo,orders.bulk,orders.inline,orders.list,orders.page,orders.tenancy}.test.ts \
  src/modules/checklists/tests/e2e/checklists.{portal,work-orders}.test.ts \
  src/modules/condition/tests/e2e/condition.portal.test.ts \
  src/modules/materials/tests/e2e/materials.{portal,orders,tenancy}.test.ts \
  src/modules/energy/tests/e2e/{energy,energy.portal}.test.ts \
  src/modules/invoices/tests/e2e/{invoices,orders.bulk,invoices.list}.test.ts \
  src/modules/quotations/tests/e2e/quotations.test.ts --maxWorkers=3
```

For the [native build](../agents/mobile.md), use a disposable simulator and the trial server
as `MOBILE_BACKEND`. After the mobile build, run
`cargo test --manifest-path src-tauri/Cargo.toml --locked --lib` with that same origin.

Simulator coverage used iOS 26.5, default text size, a 13 mini, SE (third generation) and 17.
Real reception loss, camera, physical handover, assistive technology, Android, staged upgrades
with outstanding writes and the full release matrix remain separate checks.
