# The kit: one way per recurring problem

Each heading below is a problem the app solves often, with the one way it's solved. A guard spec
refuses the hand-written form; when one fails, its message names the helper. Find your problem here
before writing the code.

## Pages and components

- **A record's page** is a `<RecordPage>` (`#lib/components/record-page.svelte`). It holds the
  header, trail, Edit, a menu with Delete, `<ChangedElsewhere>`, the two columns (`main`, `side`), the
  modules' slots and the activity card. A card that would only offer to add its first thing isn't on the page: give it
  in `cards` (`OptionalCard`: `empty`, `follow` to hear of the first added elsewhere, and `add` for its
  button in the page's "Add" row, which presses the card's button marked `data-start`). A module's
  card renders nothing then, with an `<AddFirst>` (`add-first.svelte`) in
  `slots/<domain>.detail.add/`. A card whose emptiness says something (not covered by a contract)
  stays. A card's long list is a `<FirstFew>` (`first-few.svelte`: the first five, then "Show all"). Steps
  that a record goes through are `<StepMark>`s (`steps.ts`), as an order's `<OrderProgress>` and
  the customer portal's timeline. Its cards live in the domain's `detail/`. Its form is a
  `<RecordForm>` with `<FormSection>`s (`#lib/components/form/`), and its props are a union of the
  create and update forms, never a cast. Its edit page puts it in an `<EditedRecord>`, whose
  `refresh` reads the queries that fill the form afresh and whose `type` is the form's `snapshot`,
  and the save refuses a record that changed since the form was filled: the query reads `versionsOf()` before the
  record, the form posts it as `version`, and the save calls `refuseIfChanged()` in its transaction
  (`#lib/server/activity/version.ts`). What a part of a form holds outside its fields (rows) comes
  back with the form's draft through `partSnapshot()` (`form-snapshot.ts`), never through
  SvelteKit's `snapshot()`. A key figure is a `<StatTile>` (`layout="card"` on a page,
  `"figure"` in a card); with an `href` the whole tile opens the records behind the number. `PageHeader` titles the tab, so no `<title>` beside it
  (`src/tests/unit/record-pages.spec.ts`).
- **A refused form shows its first problem**: `<SubmitButton>` does that for the form it's in
  (`#lib/components/form/first-problem.svelte.ts`), so end every form with it, or with
  `<FormActions>`, which stays in view while a long form scrolls. A field of more than one control
  marks the one to focus with `data-problem-focus`.
- **Moving a row up or down** uses `<MoveButtons>` (`#lib/components/form/move-buttons.svelte`).
  Supply the form for each direction, the row's hidden fields, `first`, `last` and both labels.
  Name the item in each label and include its number if names can repeat.
- **A button that prints the page** is a `<PrintButton>` (`#lib/components/print-button.svelte`), which
  the mobile app, where nothing prints, leaves out.
- **A bar at the foot of the screen** takes `{@attach footBar}` (`#lib/components/foot-bar.ts`), so
  that notifications and focused fields keep clear of it, and that on an iPhone its `<Button>`s join the
  tab bar once that shrinks. The tab bar's height is `--tab-bar-height` (`src/routes/layout.css`).
  `src/tests/unit/shell-chrome.spec.ts` checks it.
- **A dot at the start of an `{#if}`** is an expression, `{#if x}{" · " + x}{/if}`: Svelte drops
  the space of a line break there (`src/tests/unit/separators.spec.ts`).
- **A record's extension points** are one `defineRecordPoints("<domain>", { detail, listColumns,
bulk })` in its `extensions.ts` (`<domain>.detail.main`/`.side`/`.add`, `.list.columns`, `.list.bulk`),
  passed to `RecordPage` as `slots={points.detail}`. A point's contributions (slots, bulk actions,
  list columns) load with `$derived(await loadContributions(registry, point, getTenantModules()))`
  (`#lib/extensions/define.ts`, which awaits the query itself), never by filtering
  `contributions.gen.ts` by hand (`src/tests/unit/load-contributions.spec.ts`).
- **A link** that shows an order, customer, unit or engineer is its link component (`OrderLink`,
  `CustomerLink`, `EquipmentLink`, `EngineerLink`; in a table cell with `secondary`), never a
  `resolve()`d anchor: it gives the office the record's hover card (`RecordLink`). Breadcrumbs,
  page headers and buttons stay plain.
- **A dialog** is `FormDialog` (a form with fields) or `ConfirmDialog` (a question), from
  `#lib/components/form/`. A `DeleteDialog` with a `title` always asks, even with `undoable`.
  Omit the title only with `undoable` to delete immediately (orders and units).
  Dialogs handle submission, toasts and refusals, and one taller than the screen scrolls: give a
  `FormDialog` a width at most. Each has a history entry so back closes it. `Dialog.Root` and
  `AlertDialog.Root` live only in `src/lib/components/` (`src/tests/unit/dialogs.spec.ts`).
- **A single choice among a few options** is `FilterChips` (chips, each with an `href` when the
  choice is kept in the URL) or `SegmentedNav` (a page's views), from `#lib/components/`. A
  hand-made row of buttons or links is refused (`src/tests/unit/choice-controls.spec.ts` refuses
  `aria-pressed` and tabs).
- **What comes, goes or moves in a page** (`transition:`, `animate:flip`) takes its settings from
  `motion()` (`#lib/motion.ts`), which is still for who asked for less motion. Menus, dialogs and sheets have
  theirs in CSS already.
- **A page's year** is a `<YearNav>` (`#lib/components/year-nav.svelte`): with `href` for one kept in
  the URL, read back with `askedYear()`, or with `bind:year`. A month is a `<MonthCalendar>`, whose
  counts are the server's `plannedPerDay(day)` (`#lib/orders/server`).
- **A shell's chrome** is shared, never copied (`src/lib/shells/` unless noted). The parts are:
  - `<BrandMark>` for the icon tile before its name;
  - `<AppearanceSwitchers>` for the language, theme and mode;
  - `<SearchDialog>` (`#lib/components/search-dialog.svelte`) for a header's search over everything
    (`/`, Ctrl+K), the office's and the wiki's;
  - `<SignOutButton>`, using the one `signOut` in `#lib/auth/session.remote.ts`;
  - `<NavSidebar>` for a sidebar's navigation;
  - `<OrganizationChoices>` for switching organizations;
  - `<PublicShell>` for sign-in and other public pages;
  - `<PhoneFrame>` for the phone preview on a desktop and the full screen on a phone;
  - `<PhoneShell>` for all three phone layouts. The role layout supplies tabs, actions and any banner,
    and owns the live subscriptions. The shell places the frame, loading skeleton, toaster and tabs;
  - `<AppBar>` first on phone pages, including module pages, except the full-screen QR scanner. Give it the page's title (its only
    `<h1>`), optional subtitle and actions. Below a tab, supply `back={{ href, label }}` with a
    working parent link. The installed app goes to the previous page when there is one;
  - `<PhoneLinks>` for a phone shell's list of pages to go to (the More tabs);
  - `<TabBar>` for the tabs at a phone shell's foot, the customer portal's too;
  - `getCurrentUser` (in `#lib/auth/session.remote.ts`) for who's signed in;
  - `useTenantOrderTypes()` for a layout to name the order types.

  `src/tests/unit/shell-chrome.spec.ts` checks these.

  Their pages share `<FootAction>` (what the page is for doing next), `<PhoneRows>`
  (the parts it leads on to, in the app) and `<ContactButtons>`. Import `<JobCard>` and
  `<WorkCard>` from `#lib/orders/components.ts`. `<SiteCard directions>` offers the way to a site.

- **Where a role lands**, and which pages are its shell's, is `shellOf(roles)`
  (`#lib/auth/shells.ts`: `{ name, home, owns(routeId) }`, which the guard in `hooks.server.ts`
  goes by). The link to the login page and back is `loginUrl(target)`. A role check for a home
  path, or a hand-built `/login?redirectTo`, is refused (`src/tests/unit/lib/auth/shells.spec.ts`).

## Loading data

A component's script awaits once. Svelte runs the `<script>`'s top-level awaits one after another,
so two queries there load in sequence; the template's awaits already run in parallel.

- **Independent queries** load together in one `$derived`:
  `const [a, b] = $derived(await Promise.all([getA(), getB(id)]))`, with `cond ? getC() : null` for
  one that's optional. A value of one part is a plain `$derived` of it.
- **A query that needs another's value** waits for it in a `$derived` of its own. Where the callee
  can, it takes the query unawaited and awaits it itself (`loadContributions(…, getTenantModules())`).
- **One `await` per `$derived`**: two in one expression leak Svelte's reaction context
  (`docs/upstream-bugs/README.md`, 16); `await Promise.all([…])` is one.

`src/tests/unit/script-awaits.spec.ts` refuses a top-level await that names nothing an earlier one
gave (its allow-list says why each exception stays), and `one-await-per-derived.spec.ts` two awaits
in one `$derived`.

## Lists

A list, in the browser or on the server, is built from these parts:

- one `defineList()`, with `mode: "client"` for a small list loaded whole;
- its columns from `withListColumns()`, a customer's with `customerColumn()`;
- its table from `createServerTable()` or `createClientTable()`;
- its page's shell `<ListLayout>`, with the toolbar `<ListToolbar>`;
- its page's queries from `listQueries()`;
- on the server, `planList(…).answer()`.

A hand-written toolbar, or a table without a definition, is refused (`lists.spec.ts`). Read
`docs/agents/lists.md` first.

## Forms and commands

- **A command a button runs** is `ran(cmd(), fallback)`, and a form's `enhance` awaits
  `submitted(submit)` (`#lib/components/form/submitted.ts`). Both toast the error's own message
  (`errorMessage()`) or the fallback, and answer whether it went through. A try/catch toast of its
  own is refused (`src/tests/unit/command-toasts.spec.ts`).
- **A form's rows that can be added and removed** are `lineItems(() => initial)`
  (`#lib/components/form/line-items.svelte.ts`: keyed `rows`, `add`, `remove`, `restart`). Their
  field components take the row's value and give it back with `onvalue`; a bare input takes the
  field's attributes with `withoutValue(field.as(…))` and binds the row's value
  (`src/tests/unit/line-items.spec.ts`).
- **A schema** takes its fields from `#lib/schema.ts`:
  - a number in bounds: `numberIn({ min, max, above, message })` or `wholeIn()`;
  - from a hidden field: `hiddenInt()`;
  - a quantity, to two decimals: `quantity()`, with `numberIn()`'s bounds, and what one of it costs:
    `unitPrice()`; their maxima keep every amount exact (`MAX_QUANTITY`, `MAX_UNIT_PRICE`);
  - a year: `year()`;
  - an id: `id()` (a command's: `recordId()`), and several in one hidden field: `idList()`;
  - an email address: `email()`.

  Fields hand-built from `v.minValue()`, `v.integer()` and the like are refused
  (`schema-helpers.spec.ts`).

- **A form replaces only what it loaded and let you edit.** Choices that another module offers may
  have failed to load, be off or be retired, and then arrive as nothing chosen. Post which of the
  record's own choices the form showed in a hidden field (`idList()`), and save
  `replaceShown(before, { shown, chosen })` (`#lib/server/forms.ts`), which keeps the others: the
  component's and the shop product's dialogs do. A form with whole parts of modules (the order's)
  is refused instead when a part is missing: `ExtensionSlot`'s `shown` and `refuseOtherParts()`.

- **A dialog that edits or confirms a record that stays live behind it** keeps showing the record as
  it was when it opened: `new ShownRecord(() => record)` (`#lib/components/form/shown-record.svelte.ts`),
  with the dialog's `open` bound to its `open` (or pass `() => open` as the second argument if a
  parent owns it). Read the fields from `shown.record`, key the form with `.for(shown.key)` so
  Cancel discards input, and post `version: shown.version`. The server
  checks as for a page's form (`versionsOf()`, `refuseIfChanged()`). What else it showed and acts on
  (the address of a mail) it posts too, and the server refuses with `outdated()` if that changed.
  A module's table comes from its access rule. In a select already scoped to readable rows,
  `editVersion(type, table.id)` gets the same version alongside each row in one statement. Call it inside the
  request, since it reads the tenant. Use `saveAndLog(tx, table, { before, values, version, type, label })`
  (`#lib/server/save.ts`) for a tenant insert or update. It checks the version on update and logs the difference.
  Read `before` in the same transaction. Use `after` for a comparison including child rows. See `records.spec.ts` for the exceptions.

A full reload during creation doesn't restore a draft already being sent (see `form-snapshot.ts`).

## Undo

- Only core can register operations today. A module can still use `defineRemoval()`.
- Define a change once with `defineOperation()` in the domain. Give it a stable name and add it
  to `operations()` in `src/lib/server/undo/operations.ts`. Use JSON for the input (including
  `id`) and saved state. Run it with `runOperation()` or, inside a transaction, `runIn()`.
- Every caller uses the same write path as `apply`. Return nothing from `apply` if nothing changed.
- In `bulkChange()`, pass the batch from `change(record, batch)` to `runOperation(op, input, { batch })`.
- Log one change for the subject. A second entry makes the change final (`more_changed`).
  Send nothing outside the app, or return a `Final` reason in `undoable` and send after commit.
  Implement `undo` and compare `tenantDump()` before the change and after Undo
  (`src/tests/unit/lib/server/undo/round-trip.test-support.ts`).
- A new `defineRemoval()` gets Undo and Recently deleted through `record.delete`. Set
  `restorable: true` and an `icon` on its subject type. `restorable.spec.ts` checks that the
  list covers exactly the subjects of these removals and the order delete.
- If a form checks a rule the database doesn't enforce, reuse that check in the `restoring`
  vote (`#lib/undo/extensions.ts`). Read through the supplied transaction after the rows are back.
  A refusal rolls back the whole record, for Undo and Recently deleted alike.
- Only orders and units skip confirmation and pass `{ required: true }`. A confirmed delete
  can succeed without an Undo offer. Recently deleted still keeps it for 30 days.
  Return `deletedTo(location, result)` when leaving the page and refresh the destination list.
  For a server list use `refreshRequested()` with the form's `updates` (see materials).
  It refreshes the four newest entries per query and ignores older ones, which can stay stale.
- Capture `const sentAt = Date.now()` just before sending the command. Call
  `toastChange(message, answer.undo, { sentAt })`. The offer ends at `sentAt + offer.runsFor` (ms).
  The toast's `updates` callback may return only queries the core `undo` command answers
  (`getOrders`, `getOrderFacets`, `getEquipmentList`, `getEquipmentFacets`). SvelteKit fails
  unanswered queries. Module lists follow `refreshOnActivity` (see "Staying live").
- Add new core detail and list refreshes to `src/routes/office/undo.remote.ts` when adding a type or list.
- Another tab can still offer an undone change until expiry. The server refuses a second Undo.
- A bulk command delayed over 30 seconds before its first write can return without a button.

## Permissions

An office page hides manager-only controls with `await canManage()` (`#lib/auth/can-manage.ts`,
from `getCurrentTenant()`'s roles); a query never sends a `canManage` flag (`can-manage.spec.ts`).
A page of settings only managers see is a `<ManagersOnly>` (`#lib/auth/managers-only.svelte`), or
`managersOnly` on a `<ModuleSettingsPage>`. It only hides controls: the gate (`forManagers`) still refuses everyone else. Portals don't use it,
because `getCurrentTenant()` sends anyone outside the office to their own home.

**Who may read or change a record** is `#lib/server/access` (the barrel, for pages and core). The
gated sets still decide who may _call_ a function; this decides which _records_ they reach. Ask with:

- `await mayRead(subject)`, or `await readOrNotFound(subject)` for its 404;
- `await readable(subjects)` for a batch: the `type/id` keys the viewer may read, one statement per
  type. It trusts a rule that reads the whole type, so a feed's or the log's own-tenant subjects
  need no query (a single `mayRead` always checks the table);
- `await visible(type)` for the viewer's condition on its table (`undefined`: none), for a list's
  `scope`, a join or a subquery; `visibleOrNone(type)` is the same for a `where`, where `undefined`
  in an `and()` would let everything through; `await readableTypes()` for the types the viewer reads
  at all (the log's readers drop the rest);
- `mayChange`, `changeOrNotFound`, `changeable` and `visible(type, "change")` for a change. Status
  rules stay in `lifecycle.ts`: this says the record is theirs to touch, `can()` that the move is
  allowed now;
- `as`: `mayRead(subject, as)` and `visible(type, which, as)` answer for another viewer. A scope
  maker names its audience's with `viewerAs("office" | "engineer")` (`#lib/server/access/viewer.ts`,
  which refuses a request of another audience). `viewerIn(organizationId, userId)` (same file)
  builds a member's viewer in a tenant that isn't the request's (the QR scan), and
  `mayReadIn(organizationId, viewer, subject)` asks as them there.

Each subject type has one entry of rules per audience (`office` with its managers, `engineer`,
`customer`, `system`; no rule for an audience is no access). It is made from the audience scopes
(`engineerOrders()`, `customerOrders()`, `customerUnits()`, …) with the makers in
`src/lib/server/access/rules.ts`: `rows(table, idColumn, byAudience)` for a type with a row,
`partOf(parentType, table, parentColumn, narrowedBy?)` for a part (its parent's rule, `narrowedBy`
narrowing it per audience), `tenantWide(byAudience, { change: "manager" })` for a type without a row.
The core's entries are in `src/lib/server/access/core.ts`. A module's are in its `server/access.ts`,
contributed in its `server/index.ts` with `contribute(accessRules, () => rules)` (point
`access.rules`, `modules.md`); it imports the makers from `#lib/server/access/rules.ts`, not the
barrel, which is circular for modules. A type of a module the tenant lacks has no rule, and unknown
is not found.

`src/tests/unit/lib/server/access.spec.ts` guards it, with `access/matrix.spec.ts` and each module's
`access.spec.ts` for the behaviour:

1. every logged type has a rule (core and each module's `subjects`, no more, no fewer);
2. a file that reads the log or feeds changes (`recordChangedAt`, `liveFeed`, `watchEvery`, the
   `activity` table, a `v.picklist(loggedTypes)` input) imports the registry (an allow-list gives
   a reason per file);
3. no hand-written module check (`subjectTypes(…)`) in a `*.remote.ts`;
4. portal files (`(mobile)/(engineer)`, `(mobile)/(customer)`, a module's `engineer/` and `customer/`) never scope a table
   that has a rule by the tenant alone;
5. `portal_contact` is looked up only in `server/auth/` and the portal-access feature;
6. no literal `"owner"`/`"admin"` comparison outside the files that own roles (`isManager()`).

**Feeds:** a shell's feed presents with `liveFeed(types, feedFor())` (`#lib/server/live.ts`).
`feedFor(viewer)` keeps the changes to records the viewer may `readable()` and says what each
audience hears of them (the `hears` table: the office the name of who did it and the full action,
engineers and customers neither, and only the office changes announced for a type alone). When a
change takes a record off someone who knew it (an order off its engineer), that person's feed gets
one `access_revoked` change (`ACCESS_REVOKED`), then the record is unreadable; the open page handles
it (see "Staying live").

## Server code

Read `docs/agents/tenancy.md`, "One way"; `hand-written.spec.ts` refuses the rest.

- **Refusing:** services in `server/` throw a `Refused`, which `gated()` turns into the form's
  issues or a 400. Remote files hold no transactions.
- **Looking up a record:** `unitBySerial()`, `customerByCode()` or `orderByNumber()`.
- **Deleting a record:** `defineRemoval()` includes Undo and Recently deleted.
  `deleteAndLog()` alone supplies neither.
- **Ordering:** `nextPosition()`/`reorder()`.
- **Checking a name:** `nameTaken()`.

These live in `src/lib/server/records.ts`. A lookup done once per request is `perRequest(find)`
(`#lib/server/per-request.ts`).

**An order's material lines** change only through materials' `changeLines()`
(`src/modules/materials/server/lines.ts`; for another module, `addOrderLine()` and
`applyQuotedMaterials()` in its `api/lines.server.ts`): it reads the lines the order has, checks and
prices the new ones, moves their stock and logs them. A line sent with its `id` keeps its own price
(`linePrices()` in the module's `model.ts`, which the form shows too). The caller says who may (`permit`), at which
prices, and where the lines are in its form (`at`). Another write of them is refused (the module's
`line-writes.spec.ts`).

**A part that isn't in the catalogue** is a `loose_part`, a record of its own on the order, without
stock: `saveLoosePart()` and `removeLoosePart()` (`src/modules/materials/server/loose-parts.ts`). An
engineer adds one without a price. A cost that isn't known yet says so in `OrderCost.open`, and
invoicing refuses the order until it is.

**A choice from a searched list** in a form is a `<Combobox>` with `<ComboboxOption>`s
(`#lib/components/form/`); the caller finds the options, in the browser or with `SearchWhileOpen`.

**Mail** (`#lib/server/mail`; `hand-written.spec.ts` refuses `sendMail()` and `ORIGIN` elsewhere):

- A file goes along in the mail's `attachments`; make it in the function given to `mailAfterCommit()`.
- A PDF is drawn with `pdfSheet()` and answered with `pdfResponse()` (`#lib/server/pdf.ts`).
- A mail about a change is `mailAfterCommit(mails)`, called in its transaction. It answers a function
  that says, once the transaction is done, whether all of it went out. Where a person pressed Send,
  return that from the form and tell them; a courtesy (`tellReporter()`) ignores it.
- `deliverMail(mail)` sends now, outside a transaction, and answers the same: for a change that waits
  for the mail (an invoice is shared once it was sent) or a job's reminders.
- Neither throws. Without `SMTP_URL` the mail is written to the server's log and counts as not sent.
- A link in it is `mailLink(path)`. One that gives access (an invitation, a new password) is
  `accountLink(path)`, sent with `sendMail(mail, { requireTransport: true })` so it isn't logged.

**A record's stored files** (an order's photos, a unit's documents) go through
`#lib/server/files/stored.ts`: `withStoredFiles()` stores before the transaction that records them,
`discardFiles()` deletes after the one that lets go of them for good, `sweepFiles()` is the daily
sweep of a kind's prefix (also what a deleted record's files wait for, since it can come back), and `serveStoredFile()` serves one to whoever
may read its record. A file's type is what its bytes say (`sniffType()`, `files/types.ts`). See
`docs/agents/orders.md`, "Photos".

**A record's documents** (files with a title: a unit's, a location's, an order's) are one
`defineDocuments({ type, table, prefix, parent, fields })` (`#lib/server/files/documents.ts`), which
gives `add`, `update`, `remove`, `list`, `serve` and `sweep`, with the access registry's rule, the
log on the parent and the files' one way in it. `fields` are its columns besides the title (a unit's
`kind`, an order's `customerVisible`). Around it:

- its remote file keeps its own gated `addDocument`, `editDocument` and `deleteDocument`, on the
  schemas of `documentSchemas(parent, fields)` (`#lib/document-schemas.ts`);
- its card is a `<DocumentsCard>` (`#lib/components/documents-card.svelte`): the `fields` snippet
  adds its inputs, `beside` says something at a document, `rows` lists them another way;
- its route `src/routes/documents/<kind>/[id]/+server.ts` serves it, its route in
  `src/mobile/files.json` opens it in the mobile app, and `daily.ts` sweeps it.

`src/tests/unit/documents.spec.ts` refuses a hand-written service, schema or card, and a kind that
misses one of these.

**A tenant's table** is declared with `tenantTable()`, its references with `tenantRef()` or
`optionalTenantRef()`, and their relations with `tenantOne()` (`#lib/server/db/columns.ts`). The
references are composite foreign keys that include the tenant.

**Units and locations** are read by audience, as the work record is with `readWorkRecord()`:

- `readUnits(scope, where)` and `readLocation(scope, id)`, with `await officeUnits()`,
  `await engineerUnits()` or `await customerUnits(access)` (`#lib/equipment/server`);
- the units of orders: `listedUnitsOf(ids, seenBy(scope))`;
- shown with `<WorkUnits>` and `<UnitRow>`.

A portal's own select of them is refused (`hand-written.spec.ts`).

**A module's settings** use these parts; a module's own copy is refused (`hand-written.spec.ts`):

- its settings row: `defineTenantSettings()` (`#lib/server/modules/settings.ts`);
- its daily automatic orders: `dailyOrderRun()`;
- its settings page: `<ModuleSettingsPage>`;
- its integration tokens: `<IntegrationTokensCard>`;
- its feed's endpoint: `jsonIngest()` (`#lib/server/modules/integrations.ts`).

## Staying live

A page or card that shows one record stays live by it through its shell's one feed of changes:
`refreshOnRecordChange(() => ({ type, id }), () => getX(key).refresh())`
(`#lib/components/activity/change-feed.svelte.ts`). This works in every shell: the office, the
engineer portal and the customer portal each have one (`provideChangeFeed()` in the layout), and
they tell a viewer only the records `#lib/server/access` lets them read ("Permissions"). A part is
logged with its record as its parent, so its changes count too.

A list, a bell or a page that shows records it doesn't key by id refreshes with
`refreshOnActivity(() => getX().refresh(), { types })` (`live-activity.svelte.ts`: any change the
feed tells, of those `types` if given, one refresh for a burst). A part of a record's page that
also does skips the record's own changes (`skip`), which its `refreshOnRecordChange()` follows:
else the record's deletion refreshes it into a 404 while the page goes (the unit timeline). A page of an order that can be
taken off the viewer (the engineer's) leaves on `ACCESS_REVOKED` (`onRecordChange()`), which
`refreshOnRecordChange()` skips, so nothing refreshes it into a 404 first. Followers of every stream
hear a record's end, before any other record's changes; what else the page follows (the order's
customer) checks that it hasn't left.

**What an action means to followers** is declared once, in `actionPolicy()`
(`#lib/activity/policy.ts`): which of the record's streams it's in (`record`, or `thread` for an
order's private messages), and whether it outdates an open edit form. Who hears of a change belongs
to its stream: a burst tells the latest change of each, so one never replaces another's. An action
without an entry is an ordinary change. A page follows one stream with
`refreshOnRecordChange(() => ({ type, id, stream: "thread" }), …)`, or all of them without `stream`.
No other code names such an action to treat it differently (`src/tests/unit/lib/activity/policy.spec.ts`).

The only live queries left outside a shell's feed are those of a whole type for a module's own
page (`watchSchedule`, `watchMap`, `watchPositions`, `watchEnergy`, `watchDocks`); a portal page never uses `live()` directly.

There is no live query per record: SvelteKit keeps its stream open until the browser collects it
(`docs/upstream-bugs/README.md`, 14). So:

- a form or command keeps no list of queries to refresh: a form without one refreshes its page, and
  a refresh sent along with a redirect stays;
- no `server/` file imports a `*.remote.ts` to refresh a card from a hook.

`src/tests/unit/live-by-subject.spec.ts` checks both.

**A live query's gate runs once, when its stream opens.** So whatever changes what someone may open (a
role, a membership, an engineer's account, the tenant's modules) calls
`afterCommit(() => endStreams({ organizationId, userId }))` (`#lib/server/streams.ts`; without `userId`
for everyone in the organization): their streams end, the browser asks again, and a shell whose feed is
refused, or answered for another organization, then loads its page again; with other roles or modules it
refreshes all it shows. A stream lives about half an hour. Never end one by breaking it off
or only closing it: on Cloudflare both tell the browser it's done, and it stays silent. After a reconnection the feed's
followers refresh once, as it can't tell what it missed.

## Text, values and time

- **Format** through `#lib/i18n/format.ts`, by its named formats where one fits: `formatShortDay`,
  `formatLongDay`, `formatMonth`, `formatWholeEuros`, `formatPercent(value, { basis })`,
  `formatStopwatch(ms, { hours })`. `named-formats.spec.ts` refuses a copy.
- **A spreadsheet to download** is `toWorkbook(rows)` and `saveWorkbook()` (`#lib/spreadsheet.ts`), an
  Excel file: text stays text, amounts are `new Cents(…)`, days and moments go in as they are. A list
  has one already (`docs/agents/lists.md`, "The spreadsheet").
- **What a line comes to** (a quantity times a price, a cost or an hourly rate) is
  `lineAmount(quantity, unitPrice)` (`#lib/amounts.ts`), in SQL `lineAmountSql()`
  (`#lib/server/amounts.ts`): whole hundredths of a unit, halves of a cent away from zero, so both
  answer the same cent. A multiplication of its own is refused (`src/tests/unit/line-amounts.spec.ts`).
  In a schema they are `quantity()` and `unitPrice()`.
- **Show enum values** with `label(kind, value)`: as a badge with
  `<EnumBadge display={…Display} value />`, as a table column with `column.enum()`.
- **Ask whether a value is one of a list's** with `isOneOf(values, value)` (`#lib/one-of.ts`, which
  narrows it). A cast `.includes()` is refused (`is-one-of.spec.ts`).
- **The earlier or later of two moments** is `earlier(a, b)`/`later(a, b)`. A moment's whole
  seconds, as the database keeps them, are `momentSeconds(moment)` (back:
  `fromMomentSeconds(seconds)`). These come from `#lib/dates.ts`.
- **A kebab-case or dotted name in camelCase** is `camelCase()` (`#lib/camel-case.ts`, shared with
  `scripts/`; `src/tests/unit/camel-case.spec.ts`).

## Colours and themes

- **Colour a state** with the theme's tone tokens: `text-success`, `bg-warning/10`,
  `border-info/30`, `bg-destructive` (`success`, `warning`, `info`, and `destructive` for
  `danger`), or a `Badge` / `Callout` tone. A raw palette such as `text-emerald-600` looks the same
  in every theme, so `state-colours.spec.ts` refuses it.
- **A theme restyles a component part** through its `data-slot` in `src/lib/themes/<name>.ts`. Run
  `pnpm themes:sync` after adding or updating a shadcn-svelte component. A new theme is registered in
  `built-in.ts` and offered in a brand's `brand.json` (`docs/agents/brands.md`).

## Reactive utilities

Use runed (`runed`) first, for debounce, resources, observers, persisted state, idle detection and
state machines:

- a debounced function: `useDebounce`; a debounced value: `Debounced`;
- a search on the server as you type: `SearchWhileOpen` (`#lib/hooks/search-while-open.svelte.ts`),
  which tells an old answer (`searching`) and a failed search (`failed`) from "nothing found";
- idle detection: `IsIdle`.

A context is `createContext()`, and a time that moves on is `Clock` (`#lib/hooks/clock.svelte.ts`).
A hand-rolled `setTimeout` debounce or observer is refused (`src/tests/unit/runed.spec.ts`).

## Wiki

- **A wiki page** is an mdsvex `.md` file, `src/wiki/pages/<section>/<page>.md`, served at
  `/wiki/<section>/<page>`. Its front-matter (`title`, `summary`, `section`, `order`, `status`:
  `built`, `partly built` or `planned`, and `covers`: `module:<id>`, `domain:<name>`,
  `shell:<name>`, `theme:<name>`) is checked by `buildPages()` (`src/wiki/pages.ts`), which names
  the file that's wrong. The route renders the title, so a page starts at `##`; its `##` headings
  are what the search finds. `coverage.spec.ts` fails until a page covers each module, domain,
  shell and theme; `links.spec.ts` checks every link literally.
- **Its Dutch twin** is `<page>.nl.md` beside it, the same page in Dutch (docs/plans/wiki-dutch.md).
  Its front-matter is only `title` and `summary`; the rest is the page's. It is built like its
  page: the same components in the same order with the same `path`, `doc`, `section`, `line`,
  `symbol` and `as`, the same imports, as many `##` headings, links to the same wiki pages and the
  same inline code and code blocks, and its prose is a translation, not the page copied
  (`twins.spec.ts`). Write it per
  `docs/agents/i18n.md`, "Dutch". A page without its twin shows in English with a note, which is
  how it appears while you write it, locally: CI's twins spec fails a page without its twin.
- **Short strings** (the shell, the parts, the search, the widgets) are Paraglide messages:
  reuse the app's own first (`label()` for enum values, the manifests' module names, `common_*`),
  and add what's new to `messages/{en,nl}/wiki.json` (`wiki_*`). Code in a message goes between
  backticks; `src/tests/unit/wiki/messages.spec.ts` refuses braces inside it (Paraglide would read
  them as a variable) and code that differs between the languages.
- **A page's parts** come from `#wiki/parts/`: `<HowItWorks />` between the half for users and
  the half for developers, `<SourceLink path="…" line={…}>` to the code at the commit the wiki was
  built from (`links.spec.ts` checks that the line still holds the identifier the label names, or
  its `symbol="…"` where the label names none: an edit above it moves it),
  `<DocsPointer doc="…" section="…" />` to the rules, `<TryIt as="planner" />` (one click signs
  in as that demo role, shown only where the demo's sign-in is on and the visitor isn't in it)
  and `<Diagram viewBox label>` with SVG coloured by the theme's variables. A line that starts
  with a component tag ends the Markdown paragraph before it: keep a tag on the line of the text
  it belongs to.
- **An explained word** is `<Term id="gate" />`: dotted underlined, it opens a card that says what it
  is and links to its pages, code and tables. The words are in `src/wiki/terms.ts` (every module is
  one by its id). In a message, write `[[gate|the gate]]` and show it with `<TermText>`. A step-by-step
  diagram is `<Sequence>` with its lanes and steps, a box in a diagram `<Box>` (`#wiki/parts/`).
- **The data model's diagram** reads the tables from the schema's newest snapshot
  (`virtual:wiki-app`, `scripts/wiki-app.ts`). A new table needs a part in
  `src/wiki/widgets/data-model/data-model.ts` and a line in both languages (`wiki_table_<name>`,
  `table-notes.ts`), and a new module a place in `widgets/module-links/module-links.ts` and a note in
  `module-notes.ts`: `data-model.spec.ts`, `module-links.spec.ts` and the types say so.
- **A widget** is a folder in `src/wiki/widgets/`: a `.ts` that reads what it shows from the app's
  own code (the transition table, the module graph, the themes), so it can't drift, with a spec
  in `src/tests/unit/wiki/widgets/`; and a `.svelte` that renders it with the kit's components,
  needs no props, and has a component spec when it has state.
