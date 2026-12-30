# Orders

Read before you change which status an order can get, add a way its status changes, touch
orders awaiting acceptance, or read or show what was done on an order's site (its units, notes or
sign-off).

## The lifecycle

Which status may follow which, and for whom, is one table: `orderTransitions` in
`src/lib/orders/lifecycle.ts`, a row per verb. `set` is the office giving a status by hand (the
form, the list's status, bulk); `plan` the planner's; `accept` and `reject` a customer's report;
`depart` (scheduled → on the way, the portal's "On my way"), `start` (from scheduled or on the
way) and `complete` the engineer's; `invoice` and `uninvoice` invoicing's. A row says who makes
the move, from which statuses and to which, the activity entry's action, its refusal, and two
choices with defaults:

- `completedAt`: `"follows"` the status (kept while done, set when it becomes done, cleared
  otherwise), `"at"` the move's moment (the engineer's completion, the same instant as the
  sign-off), or `"untouched"`.
- `same`: a move to the status it has does nothing (`"skip"`), or is still made (`"move"`, the
  planner's, which changes the engineer and the time).

The pages ask the rules derived from the table (`mayEditOrder`, `mayDeleteOrder`, `statusChoices`,
`fieldActions`, `plannedStatus`, `can`) rather than testing statuses themselves, so a button and
the server agree. Core's status sets stay in `src/lib/models.ts` (`openOrderStatuses`,
`doneOrderStatuses`, …), shared with the schema and the queries; a module keeps a rule of its own
(materials' statuses that hold stock), and uses the core's set where it means the same.

A status command goes through `transitionOrder(tx, { verb, … })`
(`src/lib/orders/server/lifecycle.ts`), in the caller's transaction. It finds the order in the
verb's scope (the tenant's; for the engineer's verbs, their own), checks the row, writes the decision or sign-off, makes one update,
asks the modules through `saveOrderParts()` for each order and logs one entry.
The modules get an `OrderMutation` with a `kind` of `create`, `edit`, `decision`, `undo`, `delete`
or `restore`. Only form saves carry `form`. Only edits include the previous customer.
`statusChange()` gives the move only when the status changes, `becomesDone(move)` whether it finishes
the work (issuing and voiding an invoice don't: checklists and the customer's mail leave them alone),
and a `decision` names its `verb`, for what the statuses don't tell: voiding makes an order completed
again without setting off the automations of "Completed". A module that reads the order as a whole,
the other modules' parts too, takes its turn at `orders.saved`, after every module's `orders.saving`:
partners takes a finished job's parts there, once. Refusals are thrown: a
404, or `invalid()` with the row's message, a module's (an `OrderRefused`'s message, after the
order's number for invoicing's, which moves several), or, for the planner, the engineer's problem
at the field `engineerId`. A command turns them into a 400 itself, as the
list's status cell does. The caller still emits `orders.committed` and refreshes its queries.

**The customer follows** a move when `customerUpdate()` (`src/lib/orders/server/reporter-mail.ts`)
says so: accepted, rejected, planned or moved, on the way, resolved, cancelled. `transitionOrder()`
and the form's `finish()` then call `tellReporter()`, which mails the contact who reported the
order (in the language of `order_request.reporter_locale`, while they may still read it) after the
commit; accepted and planned in one step is one mail. The customer portal's bell tells the same
moves from the log, by the `customer` rules in `#lib/server/notifications/rules.ts`: keep the two
in step.

The order form saves its own fields and units (`createFromForm()` and `updateFromForm()` in
`server/save-order.ts`), so it takes a handle instead:
`beginOrderChange(tx, id, to)` guards the order (a 404, invoiced, awaiting acceptance) and gives
the status columns to write with the form's; `finish()` asks the modules with the form's parts
(also when the status stays) and logs the one `updated` entry of an edited order (a new one's
creation is logged by `createOrders()`).

Undo uses `restoreDecision()` in the same file to put back the status, completion time, engineer
and appointment. It checks that the status can still be set and the returning engineer can be
assigned. A status or appointment change runs `saveOrderParts()` again. The engine logs the undo.
For a deleted order, Undo and Recently deleted both use `orderDelete` in `server/operations.ts`.
With Materials on, deletion releases stock before the rows are copied. After `restoreRows()`,
`saveOrderParts()` takes stock at today's level. A shortage rolls back the restore.

A draft invoice allows Undo of completion. Issuing it then fails and names the affected orders.
An order on a draft can't change customer (invoices' `keepsCustomer()`).

A new way to change an order's status is a row and a verb in `transitionOrder()`, never an update
of `order.status` of its own. Not transitions: creating an order (`createOrders()`,
`requestOrder()`), deleting it (`removeOrder()`, in `operations.ts`) and assigning it
(`assignOrder()`, in `order-changes.ts`), which keep their own checks.

The top of the order's page (`<OrderProgress>`, `src/lib/orders/detail/`) shows the steps
(`progressSteps()`), who does it and when, and one button for what comes next: accepting a report,
or a module's (`orders.next`). The status beside its number is set there as in the list
(`<StatusSelect>`, `changeOrderStatus()`).

## Orders awaiting acceptance

An order a customer's contact reports in the customer portal (a breakdown) is made by
`requestOrder(tx, draft)` (`src/lib/orders/server/acceptance.ts`): through `createOrders()`, with the
status `awaiting_acceptance` and an `order_request` (who reported it, and the kind of `fault` they
chose, `reportFaults`, optional). The portal's form calls `reportOrder()`, which puts the contact's
photos in the photo store first, outside the transaction, then makes the order and records them
(see "Photos" below). Until a planner decides, it's
no open work (`openOrderStatuses` doesn't have it; `pendingOrderStatuses` is the customer's view of
what's still to be done): it's off the planning board and its backlog, holds no stock (materials'
`holdsStock()`), gets no checklists, can't be given a status by hand (`statusChoices()` is empty),
an engineer or a plan, or be edited (`mayEditOrder()` is false; the server refuses with
`acceptFirst()`); it can be deleted. The office's order page and the planner's app accept it (`<AcceptanceActions>`, `transitionOrder()`'s
`accept`: a quote, logged `accepted`; with an engineer and a day it's planned at once, `plan`,
logged `scheduled`) or rejects it (`reject`: cancelled, logged `rejected` with the reason, which the
customer reads). A contract's response time counts from the report (the order's creation), not
from its acceptance: the contracts module counts an order awaiting acceptance as not responded to
yet, like a quote (`waitingStatuses` in `src/modules/contracts/coverage.ts`). Orders made in the
office start as quotes, past acceptance.

## Time

Time worked on an order is `order_time` (`src/lib/orders/time/`, `src/lib/orders/server/time.ts`): a
row per engineer's visit or day, with their times, break, travel, distances and extra work.
`saveOrderTime` and `deleteOrderTime` (`forAnyRole`) serve both the engineer portal and the office's
order page, each with `<TimeCard>`; `<TimeTable>` lists it, also on the printed work order.

- `order.laborHours`, which prices, invoices and the work check read, follows recorded labour
  (work, extra work and correction). Travel alone leaves hours entered on the order intact.
  The first labour entry replaces entered hours only with the matching preview basis. The
  form shows the old and new totals on its submit button. Older clients without a preview
  cannot overwrite an entered amount. The office can still edit it when only travel exists.
  The form sends the latest displayed `labourBasis()` key on save and the basis shown by
  the confirmation dialog on delete. The server verifies both inside the transaction.
  After completion `orders.hoursChanged` reports the new total in the same
  transaction, without running stock or status rules.
- The access registry's `order_time` is a part of `order`: the office changes any entry until the
  order is invoiced, the engineer those of the order's engineer (`fieldActions()`'s `time`, also
  once it's completed, for the way back). The customer portal reads none.
- A new entry starts with `suggestEntry()`: from "Start job" until now or the completion, and the
  outward travel from that engineer's own effective, same-day "On my way" and start pair.
  `suggestReturn()` only copies a return for an explicit choice or a personal preference on
  a clear single-stop day. The office never uses that preference. Turning off the switch omits
  both return fields, which default to zero. Planning hints stay out of signed facts.
- `logHours` stays for installed apps from before this, and refuses once an order has entries.

## Colleagues

`order.engineerId` leads an order; `order_colleague` holds who works on it with them
(`src/lib/orders/server/colleagues.ts`), set by the office on the order's page
(`setOrderColleagues`). An engineer's orders (`engineerOrders()`, so the access registry, the portal
and every scope built on it) are both, and a colleague does all the lead does: starts, registers
their own time, completes. A query about the engineers of an order asks `worksOn(id)`, not
`order.engineerId`. The board and phone day show a visit for every colleague. Pricing and assigning go by the lead. The log's `colleagueIds` tells
those added and removed, in the bell and on their open page.

## Jobs of several days

A job's days run from `scheduledFor` to `scheduledUntil` (`jobSpan()`, `../appointment.ts`), at most
`MAX_JOB_DAYS`. An engineer's own days on it, the lead's too, are `order_worker_days` rows, counted from
its first day (`setWorkerDays()`, `src/lib/orders/server/crew.ts`); no row means every day.

- **A day's orders**: select with `plannedOn({ from, until })` (a filter's ranges: `plannedIn()`), never
  by `order.scheduledFor` alone: `hand-written.spec.ts` refuses it.
- **Who is there**: `crewOf(ids)` reads each order's engineer and colleagues with their days, and
  `crewOn(order, crew, day)` picks who works on it that day, in the browser too. Don't join
  `order_colleague` and `order_worker_days` by hand.
- **Moving**: `movedWindow(previous, start, until?)` is the one rule, for the server (`moveWindow()`
  checks it too) and what a page shows before the answer: a job of several days keeps how many and the
  time it ends, one within a day how long it takes. A plan names a last day with `OrderPlan.until`.

## The work order as a PDF

`readWorkOrder(id, viewer)` (`src/lib/orders/server/work-order.ts`) reads a done order's, and
`workOrderPdf()` (`work-order-pdf.ts`) draws it: what `signedMail()` attaches and `/work-orders/<id>`
serves (`serveWorkOrder()`). The page to print starts from the same `readPrintedOrder()`. A module adds a
part with `contribute(workOrderParts, …)`, reading through the `runner` it gets: the customer reads it, so no
prices and nothing internal. The mail reads it in its transaction, with the addresses, and draws it after
the commit; what draws is imported dynamically (it brings pdf-lib). A form that mails sends the customer and
address it showed (`signedMailFields`), and the office's the order's version. An installed app from before
the attachment sends no customer: its recipients get the link only. An unsigned sign-off is the record's
`unsigned`, not `signoff`, which older apps show as signed.

An order can be visible through one unit. For customer-facing free text, unassigned photos, documents and
order-wide parts, also check `wholeOrder()` from `#lib/server/auth` on that visible order. It counts
the units’ sites and the chosen meeting site. Keep unit-specific parts within the supplied unit ids.
`orderMailReaders()` checks each recipient before attaching a PDF. Other addresses get a portal link.

The printed order includes photo upload details. The condition module contributes the score
and customer advice recorded for that visit. Both use the viewer’s permitted data.

## Photos

An order's photos are `order_photo` rows (`src/lib/orders/server/photos.ts`), their files in the
photo store (`photoStore()`, `#lib/server/files/photos.ts`: the `PHOTOS` R2 bucket, else
`PHOTOS_DIR`), keyed `<tenant>/orders/<uuid>.<ext>`. A customer's contact adds them to a report
(`reportOrder()`); the order's engineer (while `fieldActions()`'s `photo`) and the office (until it's
invoiced) later with `addPhotos`, and anyone may try `deletePhoto` (both in `photos.remote.ts`,
`forAnyRole`). The limits and `mayAddPhotos()` are in `#lib/orders/photos.ts`; the UI is
`OrderPhotosCard`, `OrderPhotos`, `PhotoPicker` (it shrinks in the browser) and `PhotoCount`
from `#lib/orders/components.ts`; a unit's timeline shows an order's as thumbnails (`#lib/equipment/timeline/`).

- **Who:** the access registry's `order_photo` is a part of `order` for reading, narrowed by `sharedOrderPhoto()`
  for contacts. Unassigned photos require every site. A unit photo requires access to the site
  saved in `order_photo_unit` and a matching unit still there. Internal photos stay separate from
  customer output, timelines, partner selection and signature facts. `orders.photoPoints` lets
  Checklists validate and link an optional point in the upload or reassignment transaction.
  A photo’s change is the
  office's for all, and, through `partOf()`'s `changedBy`, the adder's own while the order is in
  `pendingOrderStatuses`. `photosOf()` answers each photo's `deletable` for the viewer. Serving is
  `/photos/<id>` (`servePhoto()`), a 404 for anyone else.
- **Files and transactions:** never write the store in a transaction. Adding:
  `withStoredPhotos(files, (photos) => db.transaction(… addOrderPhotos(tx, order, photos)))` stores
  first and deletes the files if the transaction fails. Deleting a photo (`removeOrderPhoto()`): the
  transaction answers its key, deleted after it commits (a failure is logged and left to the sweep).
  Deleting an order keeps its photos available for restoration for 30 days. After expiry or
  Delete for good, the sweep removes unreferenced files within two days.
- **Sweep:** `runDaily()` calls `sweepOrderPhotos()` per tenant: files under the tenant's prefix
  (`FileStore.list()`) that no row points to and that are over a day old.
- **Shared helpers:** these are the photos' uses of the records' files' one way,
  `#lib/server/files/stored.ts`, which the records' documents (`defineDocuments()`, the kit) use too: `withStoredFiles(store, files, record)` (store,
  then record; discard on failure), `storeFiles()`, `discardFiles(store, keys)` (after the commit),
  `sweepFiles({ store, prefix, referenced })` (the day-old files under a kind's prefix that the
  `referenced(keys)` query doesn't answer) and `serveStoredFile(subject, find, store)` (the access
  registry's 404, `nosniff`, and a `Content-Disposition` with the file's name when the row gives
  one). A file is what its bytes say (`fileSignatures`, `sniffType()` in `files/types.ts`); keys are
  `files/keys.ts`'s, each kind under its own prefix (`<tenant>/orders/`, `<tenant>/equipment/`), so
  one kind's sweep never lists another's. A deleted record can come back, so its
  removal (`defineRemoval()`) leaves its files to the sweep, whose `referenced` counts the rows kept
  of a deletion too. A module with files on a core record its keys cascade from adds its prefix's
  sweep to the daily run (`jobs.sweeps`, condition's `sweepConditionPhotos()`), which asks the
  modules that are off too.

## The work record

What was done on an order's site (its units in their order at their sites, with each one's
category and location, the notes engineers wrote, and the sign-off with both signatures) is read
in one place: `readWorkRecord(scope)` (`src/lib/orders/server/work-record.ts`, in
`#lib/orders/server/index.ts`). Its readers are the office's order page (`getOrder`), the engineer
portal's (`getMyOrder`), the customer portal's (`getPortalOrder`) and the checklists module's
printed work order (`loadWorkOrder`); each reads its own header beside it (the order's columns, the
customer, the request, prices, tags, history, checklists), on the scope's `where`.

- **Who sees what** is the `audiences` table, the only place it's declared: `office` (the notes, the time,
  who in the office collected the sign-off, the engineer in full), `engineer` (the notes, the time, not who
  collected it, no engineer: it's them), `customer` (no notes or time, the engineer by first name) and
  `workOrder` (no notes, the time, the engineer in full) and `colleague` (a done order of someone else,
  see "Earlier work for a customer": the notes, no time, who did it). Its units and their sites are as the units'
  audience it names sees them (`units`, see "Units and locations" below): the office's and the
  engineer's (at their own order, so at its sites) with the sites' `onSite` columns, the customer's
  and the printed work order's with the address; only the office sees a unit's warranty date. A key
  the table says no to isn't in `WorkRecord<A>`'s type: a customer's record has no `notes`. A new
  column a portal mustn't see is a key in the table, not a select of its own; a key that doesn't
  change the record's shape (prices) doesn't belong there.
- **A scope** finds the order and names its audience, and only these make one, each async: they take
  the order's condition from the access registry (`visibleOrNone("order", …)`, `#lib/server/access`),
  so a page, a list and `mayRead()` agree. `await officeOrder(number)` (the tenant's),
  `await engineerWork(ref)` (the engineer's own), `await customerWork(access, number)` (with only the units
  at the contact's sites, `atSites()`) and `await printedWorkOrder(ref, await viewer())` (the
  office's any, a contact's done orders only: that rule lives there). An order the scope doesn't
  reach reads as `undefined`: the caller 404s with its own message (`engineerOrderNotFound()` on
  the portal). A batch query reads several in as many statements as one:
  `readWorkRecords(await officeOrders(numbers))` answers them by number (`getOrder`, which the
  order's page and its hover card share).
- **Sites**: the units' distinct sites. With no units, use `order_site`, falling back to a
  customer's only site. Office and engineer see a chosen meeting site first. Dispatch uses `workSitesOf(ids, tx)` with already scoped order ids. It returns addresses without site notes and puts the meeting site first. Contacts only
  fall back to the explicit site when there are no units. See `customerOrders()`.
- **Job details** live on `order`. The form defaults the site to the first chosen unit.
  Contact fields fall back individually to the site then customer. Keep planning remarks, PO
  and overrides out of customer queries and print. Use `appointment(day, time)` for the start and end, and `moveWindow(previous, start)`
  for a move (see "Jobs of several days"). It clears both ends for a null start. Partners exchange
  calendar days in Europe/Amsterdam, including when reconstructing the receiving office's start. The document access rule checks sharing on both list and file requests.
- **Showing it**: `<WorkUnits units href? showSite? />` (`#lib/orders/components.ts`) lays the
  units out in every shell, each a `<UnitRow>` (`#lib/equipment/components.ts`) linked to its page
  in the shell (`href`), the office's titled by `EquipmentLink` with its warranty below (snippets);
  `<SignOff signoff />` ("Signed off by <signer> on <date>", both signatures side
  by side, "collected by" when the sign-off has it) and `<NotesList notes empty? footer? />`, in
  `#lib/orders/components.ts`; a unit's line under its title is `unitLine(unit, { category, site,
location })` (`#lib/equipment/index.ts`), the extras the page shows, always in that order.

### Work performed

The assigned crew shares one optional report in `order_work`. `writeWorkPerformed()` checks the
order, customer, account and revision in the save transaction, including on clear. Only a
change to the text advances the revision, the id of the latest `work_reported` entry on the order.
The log never gets the text. `completeJob()`
checks the reviewed revision again before signing. An older client can complete only when
there is no report to review.

The work record checks `wholeOrder()` for the shared text. The customer portal shows it only
after completion. The office check displays the same report to the planner without including
it in model input. Keep private notes and planning remarks separate.

### Earlier work for a customer

An engineer with an order for a customer reads what was done there before, by anyone:
`earlierOrders(number, before?)` and `earlierOrder(number, earlier)` (`src/lib/orders/server/earlier.ts`,
the portal's `/my/<number>/earlier`). Which orders is `doneAtCustomerOf(ref)`
(`src/lib/server/auth/engineer.ts`): the done ones of the customer of an order that's theirs and still
open, asked again on every read, in one transaction. The registry's `order` rule stays the orders they work on, so those orders'
photos, chat and changes stay closed to them. No prices and no signatures: the materials come from
`orders.workOrderParts`, which has none.

## Units and locations

A unit or location read for a page is read as its audience sees it, beside the work record:
`readUnits(scope, where?)` and `readLocation(scope, id)` (`src/lib/equipment/server/units.ts`, in
`#lib/equipment/server/index.ts`). Their `audiences` table says what each sees: the office the
sites' `onSite` columns with their customer, the warranty and a location's QR token; the engineer
the `onSite` columns, the customer, and the address of every other site (the `onSite` columns come
back `null` there: a site is theirs when it has a unit on one of their orders, is chosen on an order, or is the customer's
only site for an order without units, the access registry's `site` rule); the customer's contact
the sites' address. The scopes pick the rows, async, from the registry's `equipment`, `site` and
`location` rules: `await officeUnits()` and `await engineerUnits()` (the tenant's),
`await customerUnits(access)` (the customer's, at the contact's sites). `UnitOf<A>` is the row's
type, without the keys the table says no to.

The units of a batch of orders are `listedUnitsOf(orderIds, options?)` (`#lib/orders/server`): what
the lists show, plus `columns` (from the unit, its category, site and location) and `where` (on
`equipment`); `listedUnitsOf(ids, seenBy(scope))` reads them as the scope's audience sees them, as
the customer portal's lists and the work record do. Never a select of `orderUnit` joined to
`equipment` of a page's own. One-line addresses are `siteAddressLine(site)` (`#lib/customers`).

## Statuses of the tenant's own

The automations module (`src/modules/automations/`) keeps a tenant's own statuses beside the
lifecycle, never instead of it: `progress_status` (the tenant's list), `order_progress` (what an
order got, the last being how it stands). People give one through `setStatus()`
(`server/engine.ts`); an automation through `giveStatus()`, which sets off no other.

An `automation` waits for a step (`orders.created`, `orders.saving`), an own status or a date (the
daily run). Event and date triggers share `matches()`. Each nonempty type or priority list must
contain the order's value. With `limit_customers` the order must have an `automation_customer`
match, even if the last selected customer was deleted.

Use `ruleFromForm()` on save and `ruleFromRow()` for settings and execution. Only date triggers have
signed whole days. Draft text without recipients leaves `mail` null. Every edit advances the revision.
Both paths use `enqueue()` to capture that revision and the matched customer. After commit the system's
`claimRun()` checks both, the filters and any reminder date before preparing mail and applying the status
and alert in one transaction. A missing or outdated snapshot means the run is skipped. SMTP follows
commit, with a transport required. The module's `rules.spec.ts` guards these paths.

The orders list has the last one as a column and a filter
(`columns/orders.list.columns.ts`, on `currentStatus()` in `server/progress.ts`).

Undo and voiding an invoice set off none. A new way to change an order's status needs nothing, as
long as it goes through `saveOrderParts()`.

## Office and field conversation

The order's internal conversation lives in `order_message`. Both sides use `orders/messages/thread.svelte`. Separate member and engineer gates select the audience. The service checks the access registry in the same transaction as the read or append. The order's log records direction only (`field_message` or `office_message`). Both actions are in the order's `thread` stream (`actionPolicy()`; the kit, "Staying live"): its feed refreshes the thread, customers hear nothing, and neither action invalidates an open order form. The opposite audience's bell links back to the order. Keep bodies out of the log, printed work, portal projections for customers, partner copies and exports.
