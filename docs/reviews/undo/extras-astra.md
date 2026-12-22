# Astra on inexpensive additions and recovery after deletion

I would ship the first two additions with Undo. For a month of recovery, I would keep deleting live rows and give recoverable deletions their own lifetime and access rules. I would make recovery the default for supported business records, with a deliberate decision for every other delete.

I checked the plan at d4152e4c and develop at 62e91c13. P refers to docs/plans/undo-groundwork.md. Code paths start under src/ unless stated otherwise. Estimates assume the relevant groundwork task is complete. S is under half an agent day, M is about a day and L is longer.

## 1. Extras, in order of value for effort

### 1. Tell the planner exactly which changes will stay. S, in Tasks 2–4 and 7.

“Undo covers 39 of 40” leaves a planner guessing which customer to call. Show “ORD-12 stays planned. Reported orders have no Undo.” For a batch, offer a details list of the exceptions. Distinguish a successful change without Undo from a refused change.

P:306–325 already separates changed from undoable. lib/components/data-table/bulk-actions.ts:39–56 already carries labels and reasons for skips. Return a separate list of changed records without an offer, with a small reason code, and render it alongside the result. The main risk is saying a mail was sent when the system only tried to send it. lib/orders/server/reporter-mail.ts:66–78 allows delivery to fail.

### 2. Open the recovered record. S, in Tasks 3 and 6.

A planner who deletes the wrong unit can click “Open restored unit” and carry on where they were. Leave them on the list unless they click. This also helps when filters hide what just came back.

P:325 returns the successfully undone subjects. lib/server/activity/feed.ts:125–153,169–178 already resolves current labels and links. Return an authorized link for one successful root restore and put it on the success toast. The main risk is opening a replacement with a reused serial. Resolve by the restored id, check access and omit the link if the identity no longer matches.

### 3. Recover a lost Undo button. M, just after Task 3.

A planner who refreshes after a deletion, loses the response or closes a toast can reopen their recent offers from the office shell. Show the action, record or count and remaining seconds. Keep the existing deadline.

P:306–332,343–355 already stores the author, label, operation, token and expiry. Add a forMembers query on demand, grouped by the current tenant, user and finalized token. Return only still-open offers, with no row contents. Reuse the existing command and refresh the list after use. The main risk is duplicate attempts from another tab. Treat a consumed step as unavailable and never restart the clock or silently change the shortcut’s target.

### 4. Undo engineer availability changes. M, after Task 4.

A manager or planner can reverse an accidental Active toggle or a bulk deactivation, restoring each engineer’s previous setting. Existing assignments stay put.

lib/engineers/engineers.remote.ts:248–293 already shares setActive between the list cell and bulk command. Follow equipment.status, read the current flag in the transaction, log only an actual change and refresh the list and engineer detail. The main risk is implying that Undo withdraws assignments made during the interval. Label the action “Restore availability” and test an intervening assignment and an intervening profile edit separately.

### 5. Let a planner undo just one row of a bulk action. M, after the recent-offers view.

A planner who reassigned 40 orders and spotted one mistake can put just that order back without disturbing the other 39. Keep one-click Undo for the whole remainder.

P:343–355 already claims and restores one step at a time. Add a record picker to an open offer and an optional step id to the command. Intersect it with the caller’s eligible steps for that exact token. Refresh the count without extending expiry. The main risk is acting on more rows than selected. An invalid, stale or empty selection must never mean “all”. Test this against two simultaneous tabs.

### 6. Restore an individually removed equipment document. M, after Task 6.

An office user can recover a wrong attachment removal without finding and uploading the original. This also restores the title and kind.

lib/equipment/server/documents.ts:132–149,173–184 already checks access, logs the document with its parent and then discards its file. Use Task 5’s retained key instead. Extend operation targeting to the document itself, check the parent and current permission again, retain its parent on the reversal entry and refresh the unit. The main risk is making a private file available after its parent or access changed. Refuse on a missing parent or file and test direct file access during absence.

### Ideas I considered and dropped

- I dropped full redo because a replay can send mail or consume stock under different conditions.
- I dropped automatic merging of a stale form because two seemingly separate edits can change the same price or assignment.
- I dropped portal photo Undo for now because the uploader’s rights depend on the order’s current state (lib/orders/server/photos.ts:202–233).
- I dropped a generic database trigger for every DELETE because an ordinary order save deletes and recreates its material lines (modules/materials/server/lines.ts:135–170).

## 2. A month to recover deleted records

**Choose C below.** Give support a way to restore one business record and its dependent rows for 30 days. Keep ordinary Undo short, personal and unchanged. “Recoverable for 30 days” should mean support can attempt a checked restore, with a clear reason if current data prevents it. It cannot guarantee that every old relationship can safely be recreated.

### A. Leave rows in place with deletedAt

This is attractive for a self-contained table. The original columns and ids survive migrations, existing unique indexes reserve values, and restoring an unchanged leaf can be one update. The database holds typed rows without a second JSON representation.

Here it changes the meaning of every read and write. An UPDATE does not trigger CASCADE or SET NULL. A hidden order still has lines counted by modules/materials/server/costs.ts:24–29. A hidden unit still blocks deleting its customer through lib/customers/server/customers.ts:21–35. A month gives new writers time to attach more children. Every portal, aggregate, job, raw query and optional module must respect liveness. A final purge can then cascade through newer work.

Marking every descendant needs a deletion group so restoring a parent never revives a previously deleted child. Partial unique indexes allow reuse but reintroduce restore conflicts. Stock still needs explicit release and reacquisition. I would reserve this pattern for a genuine domain state such as inactive. App-wide adoption is L, with the highest ongoing module burden.

### B. Keep every undo_row for a month

This has the best starting point. Reads, foreign keys and current delete refusals keep their meaning. The snapshot already covers disabled modules and indirect tables, and file keys can remain held. Extending retention for the two current roots is much easier than changing every query.

Simply extending expiry is unsafe. P:329–355 couples rows to a step that belongs to a user, cascades on account removal and is consumed by Undo. Some confirmed deletes may have no step. A month of author-owned steps would make support recovery depend on who still works here and on an unrelated log eligibility rule. Scanning every old JSON row on number allocation and every sweep would also get steadily slower.

Capturing every SQL delete would retain ordinary edits, expired sessions and revoked access. Even a business deletion can cascade into portal permissions (lib/server/db/schema/portal.ts:9–39). A separate expiry alone solves none of these. Making B safe across the app is L and leads to C.

### C. Keep one tenant-owned copy per recoverable business deletion

Use the same capture and restore code as B. Change who owns the copy. A deletion has an immutable id, tenant, root type and id, deletion entry, optional actor, deletion time, recover-until time, format version and state. Its rows belong to that deletion. An ordinary undo step can point to it. Never copy the payload twice.

Create it in the delete transaction, even for an eligible confirmed deletion without a short offer. Losing the actor or expiring the offer must leave recovery intact. Both routes claim the same available deletion conditionally inside the restoring transaction. On success consume the copy, release reservations and record who restored it. On refusal roll back the claim. Test Undo racing support and support racing expiry.

Start with orders and equipment. Extend the shared removal path in lib/server/records.ts and individual file removals next. Require each user-facing removal to use the shared path or have a documented exception. A guard should flag new, unclassified business deletes. Keep internal replacements, credentials, invitations, access revocations, explicit erasure and expired operational data outside recovery. Never weaken a current delete blocker.

Most modules need no new code. Their cascaded rows travel with the root. Give unusual business rules a focused check where needed. A table’s foreign keys cannot say whether bringing back a second open breakdown is safe.

### What changes over 30 days

**Numbers and uniqueness.** Keep internal ids. Reserve generated order numbers, customer codes and component sequences in an indexed tenant-and-sequence lookup until recovery ends. lib/server/numbering.ts:38–46 takes the live maximum today. Include the reserved maximum without scanning snapshots. Avoid blocking a month of work to reserve user-entered serials or email addresses. If reused, refuse automatic restoration and show the conflict. Never replace or merge by matching text. Check global QR uniqueness too (lib/server/db/schema/equipment.ts:104–121 and engineers.ts:21–29).

**Parents and later edits.** Preview missing customers, units, contracts and file keys. Offer a separate authorized parent restore first. Never silently resurrect a customer or attach an order to a new customer with the old code. Restore a cleared link only if the surviving row still represents the same relationship and has no conflicting subsequent edit. Null alone is weak evidence after a month. List any skipped links. Require review of changed contract coverage and check for a replacement open escalation (modules/docks/server/rules.ts:31–44).

**Stock and modules.** Keep the original return and detached ledger history. Use the existing stock routine to take current stock once, with the original quoted lines, inside the restore transaction. Refuse a shortage without partial writes. modules/materials/server/lines.ts:201–224 and stock.ts:150–177 explain why replaying old movements would be wrong. Keep the short Undo module check. For support, compare relevant hook availability and versions, block incompatible restores and ignore unrelated module changes. Recheck current assignees and current portal visibility. Never replay old customer mail.

**Migrations.** A rename, new required column or changed unit can make old JSON unreadable. Record a schema version with each copy. For a breaking migration, supply a tested conversion of retained rows or migrate them before switching readers. Test a pre-migration deletion through both migration streams and restore it under the new schema. Validate names and values against the current schema. A failed conversion should leave the copy unavailable for automatic restore and visible to operators until its original expiry.

**Authority and privacy.** Start with a tenant manager gate plus explicit recovery permission. Give customer service a time-limited, tenant-approved grant tied to a case. Use the same checked command for a DBA, with exceptional direct access separately audited. A normal Undo token grants no support rights. Show minimal searchable metadata, require a reason and confirmation, recheck permissions at commit and log access, failures and successful restores. Never return raw snapshots to the browser.

Customer sites contain access notes, engineers have account links and orders contain signatures (lib/server/db/schema/customers.ts:35–58, engineers.ts:9–29 and orders.ts:140–164). Do not restore account links, invitations or portal rights automatically. Before enabling personal-record recovery, implement early purge by person or tenant across related copies and files. Include retained copies in deletion notices and review activity labels, backups and exports separately. A database purge alone cannot promise erasure everywhere.

**Capacity.** README.md:230,295–299 describes a single object for the whole app, with file bytes in R2 or local storage. [Cloudflare’s limits](https://developers.cloudflare.com/durable-objects/platform/limits/) give 10 GB per paid SQLite object and 1 GB on Free, an 8 MB row limit, 100 bindings per statement and 30 seconds of CPU by default. Capacity is shared across tenants. [Point-in-time recovery](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/) rewinds the entire database for up to 30 days. It cannot selectively recover one tenant’s order or its R2 files.

Estimate retained bytes from measured serialized rows, indexes and separately held files. At 500 deletions daily averaging 40 KB each, 30 days holds about 600 MB before indexes. One 2 MB attachment per deletion adds about 30 GB outside SQLite. These are examples, not measured traffic. Keep one row per captured row, count inline signatures, track headroom and oldest overdue purge, and alert before saturation. If retention cannot be recorded, fail a promised recoverable delete safely. Consider moving cold payloads to private object storage only when measurements justify the extra failure handling.

**Expiry and files.** Use the existing daily run in lib/server/jobs/daily.ts:44–71. Expire eligibility exactly 30 days after deletion. Weekly cleanup can retain data nearly 37 days and monthly cleanup nearly two months. Purge in bounded, restartable batches before sweeping. Index retained keys and release them atomically with the copy. Delete bytes outside the transaction only after checking live and other retained references. Retry failures and include disabled modules, since today’s module sweeps run only for enabled modules. Keep failed-upload cleanup separate.

### Changes I would make to the plan

- In Decisions, say “A recoverable deletion owns the captured rows. The user’s Undo offer and support’s recovery period expire independently. Only the first successful restore consumes the deletion.”
- In Task 2, replace the direct step-to-row cascade for deletion payloads with the tenant-owned deletion and optional step reference. Keep the existing short deadline. Until recovery is authorized and shipped, expire the copy with the short retention policy.
- In Task 5, add the format version, indexed number and file reservations, per-tenant byte counts and a bounded purge. Test actor removal, expiry races, shared files and a schema change.
- In Task 6, capture supported business deletes independently of offer eligibility. Share the transactional restore routine. A later support restore gets its own activity entry linked to the deletion. Teach subjectStates() to use the latest deletion or restoration for liveness (lib/server/activity/feed.ts:125–153). Preserve the original audit trail.
- Add a follow-up release for the support search, preview, permission, audit, privacy controls and migration fixtures. Enable 30 days only once these work. Expand coverage by business action, starting with documents and photos, then customers and engineers after access and erasure tests.

**Effort.** I estimate M for separating ownership and adding the version while the schema is still new. The first usable 30-day release for orders and units is L, roughly 5–8 additional agent days including both drivers, cleanup, permissions and support tooling. Wider coverage is another L. Budget about a day per straightforward removal family and estimate identity, stock and module exceptions after inventory. A universal promise today would be misleading.

END OF EXTRAS
