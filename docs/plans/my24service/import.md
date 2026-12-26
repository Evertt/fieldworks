# Moving one My24Service tenant into Fieldworks

Use a private working directory outside the checkout. The folder, report, database and files contain personal information. Keep a protected copy of the original snapshot for reconciliation. The [schema map](schema-map.md) lists the parts that need review.

## Prove the workflow without customer data

Use Node 24, pnpm and Playwright Chromium on macOS or Linux. Run from the repository root. Allow space for the build and about 310 MiB per sample. The proof uses a new private, ignored `.my24-proof-*` directory each time.

```sh
pnpm install
pnpm run generate
pnpm exec playwright install chromium
ANTHROPIC_API_KEY='' NODE_ENV=production pnpm build
pnpm prove:my24
```

The last command generates a deterministic four-year snapshot, migrates an empty database, creates a temporary owner, runs the actual CLI three times and verifies the reports and database hashes. It starts the production preview on loopback port 45791 under the shared browser lock, signs in with the generated password passed over stdin, checks 15 pages, then closes the browser and preview. Browser requests and server fetches are confined to the preview. It fails on HTTP or page errors, unexpected redirects, absent sample content or more than 2 seconds to reach DOM content loaded and read the visible main section. This measures local single-user navigation. The small repeated PDF and image exercise file handling without simulating a large photo archive.

Open the printed folder's `rehearsal.json`, `import.json` and `replay.json`. Expect 52 populated tables, 20,000 orders, 400 customers plus three branch accounts, 1,500 buildings and rooms, 6,000 units and 150 accounts. Check that the summary says the database stayed identical on replay. The browser check subsequently creates a login session. Review the counts below, then remove just that generated directory when finished. To generate only the snapshot at a different scale, use `node scripts/my24/sample.ts /path/to/new-folder --orders 20000 --seed 2401`. The browser proof uses the default sample.

### Reference run with seed 2401

The local proof on 24 December 2026 read 249,608 source rows. It incorporated 230,405 and skipped 19,054 shared sales, 146 zero quantities, the implicit warehouse and two rows for one inactive portal account. Replay verified 336,128 unchanged destination records. All 15 pages returned HTTP 200 in 153–1,178 ms.

| CLI pass  | Elapsed | Peak resident memory |
| --------- | ------: | -------------------: |
| Rehearsal | 14.60 s |              688 MiB |
| Import    | 19.34 s |              809 MiB |
| Replay    | 13.94 s |              824 MiB |

The sample balanced 2,063,810 work minutes and 480,000 travel minutes, 202,583 pieces across 26 bins, €302,016.00 in offers and €370,453.60 in draft invoices including VAT. These are local measurements for a generated snapshot. Measure the actual frozen export separately.

## 1. Owner export

Freeze writes and file changes together. Use Python 3.11+ with psycopg 3, IANA time zone data and a preconfigured read-only libpq service. Give that role SELECT on the specified tenant's tables plus the registry columns needed for schema, member and peer names. Use the actual schema name from the tenant registry. Confirm the office's scheduling zone.

```sh
umask 077
PGSERVICE=my24_readonly python3 scripts/my24/export.py example_tenant /private/cutover/snapshot \
  --zone Europe/Amsterdam --media /private/frozen-tenant-media
```

Supply a frozen **tenant-only** tree with paths relative to Django's media root. Never point it at a shared store containing other tenants. To stage files separately omit `--media` and place the referenced files under `snapshot/files/` at those same relative paths. No absolute paths, traversal or symlinks. The exporter lists referenced files it finds no copy of under `missing` in the manifest, and the import skips those as `missing file`. A file absent from both blocks import. The exporter requires a new output directory.

The exporter streams a PostgreSQL repeatable-read, read-only snapshot. It uses explicit schema and column names from [tables.json](../../../scripts/my24/tables.json). It does not import Django, read password hashes or export sessions. Each table needs a UTF-8 `<table>.ndjson` even when empty. Each line contains a positive decimal `id` and the selected fields as text or null. Peer names come from the public registry. Dates use ISO, timestamps carry UTC offsets, intervals are decimal seconds, money is decimal major units. The last file is `manifest.json` with version 1, member ID as a string, schema, zone, contract year and row counts. A missing table or column means the source revision needs review. Export a fresh complete folder after resolving it.

My24's work records have no signed instant (`mobile/models.py:452–473`). To promote a verified signature, add a `signedAt` object to the manifest keyed by the **work record primary key**, for example `{"42":"2025-02-10T09:30:00+01:00"}`. Keep that evidence with the snapshot. One completed order can receive one named customer PNG and optional worker PNG with a verified time. Other signatures stay private order documents. An assignment end or PDF path alone proves no signing time.

## 2. Rehearse and apply

Use the repository's Node 24 runtime (tested with 24.24, including `node:sqlite` deserialization). Start with a migrated, offline local libSQL file and a provisioned organization. Use a separate bootstrap owner address. For a fresh destination use the [first organization instructions](../../../README.md#the-first-organization) after migrating the file.

```sh
export DATABASE_URL=file:/private/cutover/fieldworks.db
pnpm db:migrate
pnpm run org:create -- --org "Example" --slug example --owner-email owner@example.invalid --owner-name "Owner"
pnpm import:my24 /private/cutover/snapshot --organization example --media /private/cutover/photos --dry-run > /private/cutover/rehearsal.json
```

Stop the application and background jobs first. Back up the database and matching store together. Close all connections and checkpoint the file normally if it still has a WAL. Never delete a journal to force the check. Disable existing automations for this organization. Use `--database /path/to/local.db` to override DATABASE_URL. The file store defaults to PHOTOS_DIR or `.photos`. The command does not load environment files.

Check the member, destination organization ID, source counts, inserts, updates, unchanged rows, skipped reasons, review items and errors. The review list is advisory. Check especially access, signed records, closing stock, prices and open jobs. Corrections belong in a reviewed copy of the source folder. Repeat the rehearsal before writing.

```sh
pnpm import:my24 /private/cutover/snapshot --organization example --media /private/cutover/photos > /private/cutover/import.json
```

Mobile images default to private order documents. Add `--publish-photos` to **both** commands only after approving every mobile image for customers. This includes checklist photos. Equipment documents inherit the unit's readership. Order documents and work PDFs stay private. Content must pass the Fieldworks document signature and size checks.

### What real data looks like

The first rehearsal on a production dump (24 December 2026: 27 tenants, 46,071 orders) stopped 23 tenants. The import now takes these in, and names each in `review` or the skip reasons:

- **Customers.** A code shared by several customers gets the source ID as a suffix, on all but the first. An order's link to its customer wins over its code. Without a link the order's customer comes from a code only one customer has, else from the copied name and address. A deleted customer is made again from the order's copy, as `MY24-O<order ID>`, once per name. Units, places and orders that name nobody belong to `MY24-NONE`.
- **Orders.** My24 has no closing step: an order is past once its last day is. So an order whose last day lies before the manifest's `day` is completed, unless it was cancelled, rejected or never accepted. Check these before enabling billing. A planned end that isn't after its start is left out. Status history without a code keeps its text under one status, `My24`.
- **Units.** A unit whose place belongs to another owner gets a place of the same name at its own. A unit that changed customers since an order is named in that order's notes.
- **People.** A second account with the same email address gets a placeholder on its worker and no invitation. Hours of a deleted account go to an inactive worker with its old name.
- **Materials.** A repeated article number gets the source ID as a suffix. Part of a piece is kept as booked.
- **Files.** Lost, empty, too large and unsupported files are skipped and counted.

A local copy of the media folder may be partial or nested differently from the server's. Compare the `missing file` counts with the server before cutover.

## 3. Replay and recovery

After a successful import and before opening the app, repeat the same command with the same options and a different report path.

```sh
pnpm import:my24 /private/cutover/snapshot --organization example --media /private/cutover/photos > /private/cutover/replay.json
```

Keep all three reports private. Check the exit status and success message on stderr each time. The JSON describes the rehearsed transaction, so a report alone cannot prove commit. Timing and peak memory are for each CLI process.

- For each source table, `read = imported + skipped + failed`. A row folded into a parent counts once when that projection changes. A row imported in part may still have an advisory or a skipped field. Look at `reasons`, the detailed `skipped` list and `review`. Expect shared stock sales once, zero quantities without movements and the implicit warehouse. Check inactive users individually. On replay all source rows should be skipped and every target should show zero inserts and updates.
- Compare `controls` on all three runs. Only mapped records for the chosen organization count. Differences block the transaction. Check the order counts **after** mapping statuses against the tenant's own interpretation of renamed status roles. Check visit work including extras and signed corrections, other work and travel separately in minutes. Compare closing stock in hundredths by source location ID. The importer also checks each material in each bin and its catalog balance.
- Financial controls compare eligible header net, VAT and gross against destination lines in EUR cents. Add excluded amounts separately and investigate every unpriced or excluded document. Older exports missing both invoice files have unavailable invoice controls. Export again before relying on them.
- When branches and customers coexist, verify internal accounts with codes like `BR-1` and check who receives access. An order with both a branch and a known customer code, or with two explicit owners, blocks import.

### Invoice scope

Only a single preliminary draft on a completed order with a compatible numeric quantity, one VAT rate and exact line and header amounts can transfer. It reserves that order for billing. Verify every draft before issuing. An issued date alone cannot establish payment, so definitive invoices and unsupported drafts stay in the archive and report. Check those orders against the old ledger and set the invoicing start date before enabling billing to avoid charging twice. No PDF, payment or credit history is inferred. See `invoice/models.py` for Invoice and InvoiceLine.

### Failure handling

The importer reads the complete file into memory, rehearses the SQL on a private copy, verifies source files, checks foreign keys and reports before changing the destination. Budget RAM for the database copies, input rows and planned writes. This is an offline cutover for a tenant that fits in memory. A dry run opens no writable destination and creates no files. The real run rechecks the baseline under a write lock, writes immutable media and replays prepared statements from a cache shared across one transaction. Each statement binds at most 100 values. Foreign keys are checked again before commit. No application hooks, jobs, mail, log notifications or sync calls run. A normal failure rolls back and removes newly created files. A process crash can leave unreferenced objects. Restore the backup pair if needed.

The stable external key is the member plus source table and primary key, qualified by destination and child identity for splits. Keep those IDs stable across exports. Business identifiers are retained separately. The organization-scoped `import_record` keeps a locator and hashes of the mapped input and full destination row. Matching rows are skipped. Changed projections update untouched rows. A local edit, missing target, changed account grant, wrong member, uniqueness collision or disappearance of an imported projection stops the whole run. There is no implicit deletion, adoption by name or force switch. This includes changes that would drop links, such as removing a colleague. Reconcile such changes with the owner on a restored staging copy. Finish replay **before** inviting people or starting live operations.

Orders retain their original numbers. The next native order uses the largest trailing decimal sequence across live and undoable orders, plus one. Numbers without a numeric suffix remain searchable but contribute no sequence. Customer codes and order, purchase, quotation and invoice numbers must fit one URL segment (up to 255 characters) and avoid fixed page names in every shell. Rehearsal flags sequences of 10¹⁵ or more at the position used by numbering.

Re-export leave with the whole-day flags, hours and minutes for both boundaries. The importer checks totals against weekday hours in the manifest year's contract and the 40-hour default in other years. Whole days stay together. A range with a partial boundary becomes separate weekday entries, each with its own approval state. A whole day that states its own length uses that length, and a first or last day in the weekend is left out. Rehearsal stops on any other ambiguous split. Check `leaveMinutesByWorkerYearStatePaid` by worker ID, calendar year, state and paid flag. The totals cover only imported leave. For older entries already in Fieldworks without boundary data, the sheet fills weekdays in order and assigns any remainder to the last weekday.

## 4. Owner checks before opening access

- Compare reports and open a sample of work orders, history, signatures and documents. Reconcile balances, holiday allowances, illness end dates, worker rates and time policies. Enable the required modules, including materials, workforce, partners and automations. Imported rules are disabled drafts. Review conditions, recipients, timing and templates before enabling any. Pair partner organizations separately.
- Imported identities are expired, unsent invitations. No password, active membership or verified email is manufactured. Review sales and employee access carefully because an office member can have broader access. Cancel inappropriate invitations. In Settings → Members resend approved office and engineer invitations. After acceptance link the account on the engineer edit page. Use the customer's Portal access form to invite expired customer contacts again with the correct site scope. Existing users sign in normally and new users set a password through the invitation.
- For a **new, empty** Cloudflare Durable Object, stage the entire destination locally and use the existing [Cloudflare transfer](../../../README.md#on-cloudflare) with `node cloudflare/export-database.ts file:/private/cutover/fieldworks.db /private/cutover/photos > /private/cutover/export.json`. Check the payload fits the endpoint limits. The operations import replaces tables across organizations. Never use it to merge one tenant into a populated object. A live per-tenant transfer would require a separately authorized, batched server operation.

## Places and quotations

The location with a unique exact name or identifier of Warehouse, Magazijn or Hoofdmagazijn (case insensitive) is the implicit warehouse. Otherwise every source location gets its own row. Missing line locations use the warehouse. The report states the choice. Keep labels stable between runs and assign van owners before activating engineers. Opening stock per place equals the source balance plus held lines at that place. Their consumption brings it back to the snapshot. Shared mutations must agree on place. See `inventory/models.py:286–311`, `order/models/order_line.py:28` and `mobile/models.py:685–705`.

Each compatible quotation becomes version 1. Expiry counts from the definitive day or local creation day. Acceptance takes precedence, a definitive offer with a sent delivery becomes sent, and others remain drafts. Verify these states before granting portal access. No mail or new order is generated. The importer links a unique existing order of the same customer. It checks EUR net and VAT against every line and the header. Check skipped offers for unsupported quantities, fractional tax percentages, inconsistent totals, missing customers or ambiguous links. Keep the original chapters, PDFs, signatures, descriptions, internal costs and correspondence in the archive. See `quotation/models.py:60–119,136–149,313–341,454–470`.

## Action filters

The exporter includes querymode. The importer recognizes literal equality against `{{ order_type }}`, `{{ priority }}` and `{{ customer_id }}` for known types, priorities and customer codes. See `statuscode/ttsa_base.py:284–356,729–754`. It accepts AND across groups and OR within a single group. Mixed OR, conflicting AND, regex, unresolved values and other expressions leave the disabled rule matching no customers. Rebuild them before enabling. Review type aliases, numeric codes with leading zeros and priorities because imported orders start at normal priority.

## Purchasing

Re-export with the current table list. Enable purchasing to use the imported records. Supplier names must be unique here, so duplicate or empty names get a source ID suffix. The material's supplier foreign key wins. Legacy text matches only a single name or identifier, ignoring case. Review unresolved text and costs with no supplier. Prices use EUR `price_purchase` in cents. The source purchase line has no price snapshot, so check its imported catalog cost against the original paperwork.

An entry counts against its purchase line even when its own purchase order key is blank. A conflicting key blocks import. Entry totals set `received` from scratch, including overdelivery. Stock comes from the closing snapshot alone. The most recent status by instant and then source ID supplies cancellation, draft or ordering evidence. Cancellation wins, fully delivered orders become received, partial receipts and explicit ordering become ordered, and other orders remain drafts for review. A received label with missing quantities needs reconciliation. Split drafts with over 50 lines before import. Ordered purchases can be received in batches of 50. Review before placing any draft. Creation and edit labels can be tenant templates, as seen in `inventory/serializers.py:686–699,788–795`.

Keep the export for the full status text, individual receipt dates, internal descriptions and line notes. Only supplier remarks go on the outgoing purchase order. No receipt, supplier mail or activity is replayed. See `inventory/models.py:25–45,85–99,182–220,238–276`.

### Building and room labels

Export again to include `equipment_locationdocument` and its files. Each building becomes a scannable site location, even without rooms. Rooms retain the building name as a prefix and an editable field. Renaming a building does not rename its rooms. Check any suffixes added to distinguish duplicate names. The labels on doors and units stay good: their ids come along (`uuid` to `old_qr_code`), and the portals' scanner opens them at once. A phone's own camera follows the link on the label, so it only gets here once `link.my24service.app` and `link.shltr-group.app` lead to Fieldworks (their DNS is with Branch now). New labels hold our own address. Review plans before publication as everyone who can open the location can download them.

### Yearly budgets

Use a fresh export including `company_budget`, `customer_maintenancecontract`, `customer_maintenanceequipment` and `equipment_equipmentstate`. Each member budget sets one company limit for that calendar year, across all customers and internal branches. Years outside 2000–2100, negative budgets and currencies other than EUR block import.

For each budget year the importer totals each customer's undated maintenance tariffs times visits per year, as in `company/models.py:107–126` and `customer/models.py:173–196`. These become **Other maintenance**. They never generate invoices. Reduce these estimates when entering billable contracts to avoid counting the same fee twice. Confirm partner charges manually because peer schemas are outside this export. The source's latest manual state by ID overrides the installation cycle. We add its replacement months to the assessment day in the manifest zone (`equipment/models.py:122–133,167–178`, `company/models.py:128–157`). Checklist scores do not change this date. Review units whose installation day was derived.
