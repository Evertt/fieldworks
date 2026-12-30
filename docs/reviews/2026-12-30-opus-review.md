# Independent review of Fieldworks

30 December 2026 · local `develop` at `410205e9` · reviewed by Claude Opus 5.6

This was a source review: nothing was built, tested or run in a browser or on a phone, and the code sketches haven't been compiled. HEAD and the working tree were the same at the start and end.

## Answers to the questions

1. **Rename `(field)` to `(engineer)`:** yes, before anyone else installs the app.
2. **Shared layout or shell component:** use a shell component in each role's layout. Don't add `(mobile)`; combining the two adds risk for little gain.
3. **Three components per route directory:** 12 of the 15 directories with companions already comply, but I'd drop the rule. Ownership predicts the right place better than a count.
4. **Where components go:** keep today's mix. Don't move everything out of `src/routes`.
5. **TypeScript threshold:** 200 lines of code, not counting blanks and comments. Use it as a prompt to look, not as a test.
6. **Readability:** individual functions are mostly good. The harder parts are words with two meanings, a few central writes and hidden hooks.

## Findings, most helpful first

### 1. "Portal" means two opposite things

|                     | Engineer              | Customer                  |
| ------------------- | --------------------- | ------------------------- |
| URL                 | `/my`                 | `/portal`                 |
| Route group         | `(field)`             | `(customer)`              |
| Shared code         | `src/lib/portal`      | `src/lib/client`          |
| Remote file         | `my/portal.remote.ts` | `portal/client.remote.ts` |
| Messages            | `m.portal_*`          | `m.client_*`              |
| Slot ids            | `portal.*`            | `client.*`                |
| Module manifest key | `field`               | `portal`                  |

The modules' gated sets disagree as well. The customer's is `forCustomers` in seven modules and `portal` in invoices and quotations. The engineer's is `forEngineers` in four, `field` in map, trips and workforce, and `forDrivers` in transport.

- **Cost today:** you can open the wrong audience's file by trusting its name, and audience is the permission boundary. I found no bug caused by this.
- **Change:** use `engineer` and `customer`, the words `src/lib/auth/shells.ts` already has, for:
  - the route group
  - `src/lib/portal` and `src/lib/client`
  - the modules' `portal/` and `client/` folders
  - the manifest keys and gate names
- **Leave alone:** URLs, message keys and database names.
- **Downside:** a wide mechanical diff.
- **Best reason to keep it:** the current names are documented and block nobody.
- **Confidence:** high that now is the cheapest moment, medium on how much it helps.

**What breaks**

- **Remote IDs** hash the file path. The route group changes 18 of them, and the module folders another 28.
- **Today:** update `src/mobile/remotes.json` by hand (builds only add entries), then replace the one installed app and the server together.
- **Once others have the app:** keep the old remote files, or raise `APP_API` and later `OLDEST_APP_API`.
- **A trap:** `src/lib/server/modules/hooks.ts:28` matches `(field)` in a regex, and `hooks.spec.ts` uses the same literal. Miss both and the spec stays green while engineers are refused module files such as condition photos.
- **Other plain strings to change:**
  - `src/lib/auth/shells.ts:35`
  - `src/routes/+layout.svelte:79`
  - `src/routes/error-view.svelte:60`
  - the `group` prop in the engineer's layout
  - `scripts/mobile-routes.ts:25`
  - `scripts/modules/routes.ts:141,164`
- **Not affected:** URLs and sessions. I found no reference to the group in the Rust or Tauri configuration.

### 2. The customer portal is outside the shared shell

Engineer and planner use `PhoneShell`; the customer portal builds its own. The frame and tab bar are already shared by all three. I found no user need behind the split. The guard spec only says its pages "have an app bar each, and print" (`shell-chrome.spec.ts:95`).

| Difference                                                                     | Reason found                                                                   |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Coloured title bar on the web (customer only)                                  | A choice made in `1b0e3a3d`; the installed app already drops the colour        |
| Back goes to the named parent (customer) or the previous page (others)         | Unknown                                                                        |
| Account menu under More (customer), in the header (engineer) or both (planner) | Unknown for the split                                                          |
| Scan raised (customer), set apart (engineer), under More (planner)             | Documented for the customer only: it is "the app's main way in"                |
| Module pages are tabs (engineer) or under More (others)                        | A deliberate commit (`dac462de`); user need unknown                            |
| Print layout drops flex (customer only)                                        | Documented: flex stops a sheet's named `@page`. The shared shell can do it too |
| Feeds, undo, order drafts, note outbox                                         | Real role differences; keep them in the role layouts                           |

**The three designs**

- **Shared `(mobile)/+layout.svelte`:** could own the frame and skeleton. It can't own the role's change feed, the note outbox, or the planner's tenant query, which redirects anyone outside the office. Access checks also match the start of the route ID (`src/lib/auth/shells.ts:22-41`), so nested groups would:
  - let office users through the customer page guard;
  - redirect engineers and customers in a loop;
  - change all 41 portal remote IDs.
- **Shell component per role:** no route or remote IDs change. This is my choice.
- **Both:** has the costs of the first. It would only keep the shell mounted between engineer and planner. The planner's most common crossing, More to an office page, still remounts it.

**Access stays where it is.** Gated remotes and the access registry protect the data. `handleGuard` in `hooks.server.ts` guards full page loads, and `guardModule` guards the modules' server routes. Layouts are a convenience. Even with the page guard open, `forCustomers` would refuse the data.

**Each page should render its own bar in all three portals, as customer pages do now.**

- A layout renders before its page, so on the server it can't know the title.
- The engineer and planner mechanism, `titlePhoneBar()`, therefore does nothing on the web (`phone-bar.svelte.ts:31`). A scanned unit in the engineer portal has no Back control there.

```text
src/lib/shells/
  app-bar.svelte, app-bar.ts   # module pages can import these
  engineer/  customer/         # were lib/portal and lib/client
src/routes/
  phone-shell.svelte           # frame, column, skeleton, print; no header
  (engineer)/+layout.svelte    # feed, note outbox, bell, tabs
  (customer)/+layout.svelte    # feed, bell, tabs
  (planner)/+layout.svelte     # office check, feed, undo, drafts, tabs
  (app)/                       # keeps its layout-owned header in the app
```

```svelte
<!-- A page: title, Back and action -->
<AppBar
	title={label("orderType", order.type)}
	subtitle={order.number}
	back={{ href: resolve("/(customer)/portal/orders"), label: m.client_nav_orders() }}
>
	{#snippet actions()}<PrintButton icon />{/snippet}
</AppBar>
```

```svelte
<!-- A role's layout: tabs, and what every bar ends with -->
<script lang="ts">
	provideChangeFeed(watchPortalChanges);
	provideAppBarActions(bell);
</script>

{#snippet bell()}<NotificationBell />{/snippet}

<PhoneShell group="/(customer)" caption={m.client_frame_caption()} {children}>
	{#snippet foot()}<TabBar />{/snippet}
</PhoneShell>
```

- **Simpler:** one page API, one Back rule, no customer exception in the guard, and less duplicate header styling in `native.css`.
- **Downsides:** engineer and planner pages must be converted, keeping one `<h1>` each. The bell remounts on every page, so subscribe to the planner's live count in its layout.
- **What stays:** office pages in the app keep `titlePhoneBar()`, because desktop pages have no phone bar. Both headers should share their markup.
- **Best reason to keep today's split:** customers see only one portal, and its bar works.
- **Confidence:** high on one shell, medium on the effort.

**Opening a detail**

|                 | Notification                                                | Direct link or QR              |
| --------------- | ----------------------------------------------------------- | ------------------------------ |
| Engineer        | `/my/[number]`                                              | Same page; a QR opens the unit |
| Planner         | Bell opens the planner page; web push opens the office page | A QR opens the office page     |
| Customer        | Portal order                                                | Same page; a QR opens the unit |
| Back in the app | Previous page; for customers, the named parent              | The named parent               |
| Back on the web | A link to the named parent                                  | Same                           |

A customer who goes Home → bell → order → Back lands on Orders, while an iOS swipe from the same screen returns Home. Use the previous page first everywhere, with the named parent as fallback. The app has no real push yet. Before it gets one, it needs its own `/notifications/[id]`, as it has for `/q/[token]`.

**Other checks**

- **Scrolling:** the window scrolls on a phone, and an inner element scrolls in the desktop phone frame. SvelteKit resets the window's scroll, so the frame may keep its position between pages. I haven't seen this happen.
- **Safe areas:** already shared, through `--safe-area-*`.
- **Printing:** headers, tab bar and toaster are hidden. `PhoneShell` must adopt the customer layout's `print:block`, or `<PrintSheet>` page rules stop applying.
- **Office screens through More:** these stay in `(app)`, with the planner's tab bar and a header that falls back to More.
- **Module routes:** the generator contains the group names as literals (`scripts/modules/routes.ts:140-164`).

### 3. The placement rule describes the wrong thing

"The nearest folder that contains all its users" matches 749 of 1,693 imported files (44%). Most mismatches are correctly placed; the sentence is wrong. The real rule is ownership.

**Svelte companions per route directory**

| Companions  | 0   | 1   | 2   | 3   | 5               | 10          | 25           |
| ----------- | --- | --- | --- | --- | --------------- | ----------- | ------------ |
| Directories | 76  | 3   | 3   | 6   | 1 (`dashboard`) | 1 (`(app)`) | 1 (the root) |

- The dashboard's five components each have one user and belong together. The root is the real clutter: phone chrome, order cards, demo and account pieces in one flat list. It grew from 11 to 25 components in a week.
- With `.ts` and remote files included there are 115 companions, of which 55 have exactly one importer.
- Module and core-domain route folders hold only `+` files, enforced by `domain-boundaries.spec.ts`.

**The three strategies compared**

| Component used by one page | Files | Edits | Edited together with its page |
| -------------------------- | ----- | ----- | ----------------------------- |
| Beside the route           | 27    | 64    | 36%                           |
| In a core domain           | 34    | 86    | 37%                           |
| In a module                | 67    | 111   | 33%                           |

These figures leave out commits of more than 30 files and each file's creation. The samples are small, but they give no reason to move everything. Findability and reachability should decide.

**Unreachable code appears to get copied.** `orders/ui/shrink.ts` and `condition/ui/shrink.ts` differ only in a comment. Transport has its own signature pad, which missed the shared pad's later fixes (see bug 3). That they were copied because the original was out of reach is my inference.

**The rule for the next component**

> 1. Belongs to an optional module? Put it in that module.
> 2. Used by one page or portal? Beside the lowest page or layout covering its users. A core domain's own pages use that domain's feature folder.
> 3. Shared across portals or modules? About a record: that domain's `ui/`. About the app's frame: `src/lib/shells/`.
> 4. Knows no record and no portal? `src/lib/components/`.
>
> Move it when its owner changes, not its number of users. Never copy a file because you can't import it.

| File                                       | Answer              | Verdict                                          |
| ------------------------------------------ | ------------------- | ------------------------------------------------ |
| `(field)/my/[number]/complete-form.svelte` | Stay                | Good                                             |
| `(app)/(dashboard)/licences-card.svelte`   | Stay                | Good; a count would complain                     |
| `routes/work-card.svelte`                  | `orders/ui`         | Good                                             |
| `lib/client/app-bar.svelte`                | `lib/shells`        | Good; module pages need it                       |
| `orders/ui/shrink.ts`                      | Generic code        | Good; prevents the copy                          |
| `components/step-bar.svelte`               | Stay                | Good; the old rule would move it to its one user |
| `lib/portal/visit-edits.svelte.ts`         | `lib/shells`        | Awkward: an orders component imports it          |
| `routes/phone-rows.svelte`                 | Beside its one user | Poor: it is clearly shared chrome, so leave it   |
| `routes/demo.remote.ts`                    | None fits           | Poor: a feature of its own                       |

**Where a newcomer looks in the wrong place**

| Looking for                             | Would try                         | Actually in                                            |
| --------------------------------------- | --------------------------------- | ------------------------------------------------------ |
| Extension points of the customer's home | `lib/portal`                      | `lib/client/extensions.ts`                             |
| Customer title bar                      | `routes/phone-header.svelte`      | `lib/client/app-bar.svelte`                            |
| How long Undo lasts                     | `lib/undo`                        | `lib/activity/undo.ts`                                 |
| Office bell data                        | `(app)/notifications.remote.ts`   | `(app)/shell.remote.ts`                                |
| Budget data                             | `lib/budgets`                     | `lib/customers/budget.remote.ts`                       |
| Photo limit per order                   | `lib/server/files/photos.ts`      | `lib/orders/photos.ts`                                 |
| Adding a customer site                  | `customers/sites/sites.remote.ts` | `customers/detail/sites.remote.ts`                     |
| Completing a job as an engineer         | `orders/detail`                   | the engineer's order page and `orders/server/field.ts` |

**Leave as it is**

- **Boundaries:** core never imports a module, except in `scripts/my24`, and all 61 cross-module imports go through `api/`.
- **Barrels:** they are cheap and guarded. Only `orders/server/index.ts` deserves named exports: 54 of its 112 aren't used by non-test code outside the domain.
- **`src/lib/components`:** it is large because of shadcn (212 of 380 files) and the data table (77). `activity/`, `undo/`, `notifications/` and `simulation/` are really app features; fold them into `lib/<feature>` when you next rework one.
- **Tests, `src/mobile`, `src/wiki`, `scripts` and `cloudflare`:** clear owners.

### 4. A few files mix unrelated reasons to change

**Physical lines**

| Group                       | Files | Median | p75 | p90 | p95 | Max   | Over 200 | Over 300 |
| --------------------------- | ----- | ------ | --- | --- | --- | ----- | -------- | -------- |
| Components (without shadcn) | 686   | 69     | 113 | 180 | 233 | 568   | 54       | 11       |
| Remotes                     | 144   | 55     | 104 | 192 | 244 | 461   | 14       | 3        |
| Server TS                   | 381   | 77     | 153 | 270 | 335 | 626   | 66       | 28       |
| Client and shared TS        | 459   | 40     | 91  | 168 | 267 | 705   | 39       | 15       |
| Schema TS                   | 31    | 92     | 191 | 264 | 370 | 444   | 7        | 2        |
| Seeds                       | 62    | 109    | 269 | 494 | 541 | 817   | 20       | 12       |
| Unit specs                  | 530   | 102    | 202 | 362 | 494 | 1,025 | 135      | 73       |
| E2E tests                   | 139   | 148    | 207 | 320 | 392 | 560   | 38       | 18       |
| Scripts                     | 76    | 94     | 173 | 298 | 511 | 707   | 17       | 7        |

**Lines of code** (no blanks or comments)

| Group                      | Median | p90 | p95 | Over 150 | Over 200 | Over 250 |
| -------------------------- | ------ | --- | --- | -------- | -------- | -------- |
| Components                 | 57     | 160 | 205 | 72       | 38       | 13       |
| Remotes, server and client | 38     | 160 | 221 | 112      | 65       | 39       |

Counted over `git ls-files`, without `docs/`. Generated code is kept out: about 1.57 million lines of Drizzle SQL and snapshots, declaration files, and the 212 shadcn files. Paraglide output and `*.gen.ts` aren't tracked.

- **Why 200 lines of code:** it flags 65 of 984 remote, server and client files, a list you can read. Comments and blanks are 27% of this TypeScript, so a physical limit rewards deleting explanations.
- **Why not a test:** the easiest way to pass is moving lines into a file with one user.
- **A second signal:** functions over 60 lines of code. There are 86 outside the seeds, many in files a size limit never shows.
- **On your 200 lines for components:** keep it as a taste. More than 100 lines of script says more; markup is mostly cheap. Fix commits per 100 lines were about the same above and below 200, though that evidence is weak.

**What I'd extract**

| File                                                   | Extract                                                                                                                | Keep together                                                |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `orders/order.remote.ts` (461)                         | `saveOrder(edited, input, photos?, intent?) → Promise<string>` into `orders/server/save-order.ts`                      | The whole transaction                                        |
| Engineer's `[number]/+page.svelte` (460)               | `watchSignedVisit(visit: () => Visit): void`; `visit-actions.svelte` (order, completion link); `visit-contacts.svelte` | Providers before the first `await`; every part stays mounted |
| `orders/server/triage.ts` (536), `work-check.ts` (595) | `judge(facts, ruled) → Promise<Judgement \| null>` and one shared `askClaude()` call                                   | Cache key and prompt input; never cache a failure            |
| `condition/server/conditions.ts` (626)                 | Pure `conditionsFound(points, parts, drafts) → { conditions, unusedPhotoKeys }`                                        | The caller's transaction; file cleanup after commit          |
| `invoices/server/invoices.ts` (484)                    | `invoiceById`, `creditNoteById` and both subjects into `records.ts`, ending a four-file import cycle                   | Price check and order transition in `issueInvoice`           |
| `orders/form/order-steps.svelte` (568)                 | `draft-list.svelte` and `planning-step.svelte`, markup only                                                            | Draft, step and navigation state; every step stays rendered  |
| `mobile/app-touch.svelte` (246)                        | `followKeyboard() → (() => void) \| undefined`                                                                         | The pull and bounce listeners                                |

- **Start with the visit page.** It has had 27 commits since 18 November, and `9e920a50` and `62c9b169` changed it for unrelated reasons: signatures and phone layout.
- **Downside of every split:** one more jump. The visit page should still end around 300 lines, which is right for it.
- **Tests today:** order saving, conditions and invoices have good specs. I found none for `checkWorkOrder`; write one first.

**Leave alone**

- `orders/server/lifecycle.ts` (447) keeps the order of checks, writes, hooks and logging in one place.
- `list-definition.ts` (705) is a stable contract with 59 importers and a 936-line spec.
- `materials/server/lines.ts` (391) already reads as a recipe.

**Split too finely:** learning what planning an order does takes six files. `assignOrder` and `dropOrder` each have one production caller, `orders/server/operations.ts`, and could live there. The appointment helpers in `creation.ts` belong in a file named for appointments.

### 5. Central writes don't yet read like the best code here

`changeLines` in `materials/server/lines.ts:237` is the model: read, check, permit, price, replace, move stock, log. `createOrders`, `dropOrder` and `priceOrders` are good too.

**`issueInvoice`: an easy first candidate**

```ts
// Before, invoices.ts:391-420 (abridged)
const orderIds = orderIdsOf(found);
if (orderIds.length) {
	const orders = await tx.select({ … }).from(order).where(idsInTenant(order, orderIds));
	refuseMoved(orders, found);
	const undone = orders.filter((o) => !can("invoice", o.status)).map((o) => o.number);
	if (undone.length) throw new Refused(m.invoices_orders_not_completed({ … }));
	const changed = await changedOrders(found.lines);
	if (changed.length) throw new Refused(m.invoices_orders_changed({ … }));
	await transitionOrder(tx, { verb: "invoice", orders, note: invoiceNote(found) });
}
```

```ts
// After: the same queries, order and messages
async function invoiceOrdersOn(tx: Transaction, draft: Awaited<ReturnType<typeof invoiceById>>) {
	const orders = await ordersOn(tx, draft);
	if (!orders.length) return;
	refuseMoved(orders, draft);
	refuseUncompleted(orders);
	// Priced inside the transaction, so nothing changes before its orders are invoiced.
	refuseRepriced(await changedOrders(draft.lines));
	await transitionOrder(tx, { verb: "invoice", orders, note: invoiceNote(draft) });
}

function refuseUncompleted(orders: readonly { number: string; status: OrderStatus }[]) {
	const open = orders.filter((each) => !can("invoice", each.status)).map((each) => each.number);
	if (!open.length) return;
	throw new Refused(
		m.invoices_orders_not_completed({ count: open.length, orders: open.join(", ") }),
	);
}
```

`ordersOn` holds the existing select and returns `[]` when no line has an order.

**`saveOrder`: extract the two branches, keep the sequence**

```ts
// Before, order.remote.ts:314-336 (abridged)
let previousSite: number | null = null;
let orderId: number;
let number: string;
if (existing) {
	// … delete the site, release units if the customer changes, update, set units and site
} else {
	[{ id: orderId, number }] = await createOrders(tx, [ … ]);
}
```

```ts
// After, in orders/server/save-order.ts
return db.transaction(async (tx) => {
	const recordCreation = intent ? await beginCreation(tx, intent) : undefined;
	const change = await beginOrderChange(tx, edited?.id ?? null, input.status, edited?.version);
	const existing = change.before;
	if (edited) await refuseOtherParts(tx, "orders.form", edited.parts);
	const siteId = await checkedWorkSite(tx, input);
	refuseHalfWindow(input);
	refuseHiddenType(input.type, existing?.type);

	const unitsBefore = existing ? await unitsOn(tx, existing) : [];
	const values = { ...(await orderValues(tx, input, existing)), ...change.columns };
	checkWindow(values.scheduledFor, values.scheduledUntil);

	const work = { equipmentIds, siteId };
	const { saved, siteBefore } = existing
		? await rewriteOrder(tx, existing, values, work)
		: await insertOrder(tx, values, work);
	// The modules' parts and the stock that follows the status, then the log entry.
	await change.finish(saved, {
		form: input.modules ?? {},
		before: { siteId: siteBefore, equipmentIds: unitsBefore },
		after: { ...values, ...work },
	});
	await addOrderPhotos(tx, saved, photos);
	await recordCreation?.(saved.number);
	return saved.number;
});
```

`rewriteOrder` is the old edit branch unchanged, including the comment that units belong to the old customer and must go before the customer changes. `insertOrder` wraps `createOrders`.

**`transitionOrder`: one extraction at most**

```ts
// Before, lifecycle.ts:196-199
// Save hooks can read the decision and signed work in the same transaction.
if (transition.verb === "accept") await decide(tx, found.id, null);
if (transition.verb === "reject") await decide(tx, found.id, transition.reason);
if (transition.verb === "complete") await signOff(tx, found.id, transition.signoff, at);
await writeDecision(tx, found, values, "decision");

// After
// First, so the modules' save hooks can read it in the same transaction.
await writeEvidence(tx, found.id, transition, at);
await writeDecision(tx, found, values, "decision");
```

One function per verb would scatter the ordering that matters.

**Borrowing from Swift**

- Gate's `john.can(.update, post)` reads as a sentence. `can("complete", status)` and `mayRead({ type, id })` already do.
- Every domain command has the same beats: ensure the rules, derive, apply. A run of `refuseX()` calls is the TypeScript version of `ensure(...)`, and `transitionOrder(tx, { verb: "reject", id, reason })` matches the command enum.
- Skip extending prototypes, fluent builders, which hide an `await` and a query, and `.no(...)`: `!can(...)` already says it.

**Where a wrapper hurts**

- `changeRecord(subject, fn)` would hide the transaction, which on Cloudflare holds every other request, and the rule that logging comes after the write.
- `ensure(order, [rules])` would lose the message on each form field.
- Extract a one-line helper when its name states a decision, such as `refuseUncompleted`. Leave it inline when the reader would only have to jump.

**Names that mislead today**

| Name                             | What it does                                    | Better                                   |
| -------------------------------- | ----------------------------------------------- | ---------------------------------------- |
| `refuseProblems()`               | Returns the work site                           | `checkedWorkSite()`                      |
| `isEngineer(id)`                 | Asks "is this me?"                              | `isSignedInEngineer(id)`                 |
| `engineerOrderNotFound()`        | Throws, while `notEditable()` returns text      | One convention for throwing names        |
| Two exported `OrderChange` types | An event's payload, and the order form's handle | `OrderFormChange` for the second         |
| `orderCommitted()`               | Refreshes the invoice card on an order's page   | Rename it; its only listener is invoices |

A convention worth writing down: `refuseX()` throws and returns nothing, `xOrNotFound()` returns the row or throws a 404, and `xProblem()` returns a message.

**Workflows followed**

| Workflow                        | Files, roughly | Hardest part                                                |
| ------------------------------- | -------------- | ----------------------------------------------------------- |
| Office status change and Undo   | 29             | `runIn` infers what happened from log entries               |
| Engineer completes an order     | 23             | A module can veto it; the mail result arrives after commit  |
| Completion to invoice           | 19             | Completion pushes nothing; pricing and invoicing ask for it |
| Customer report to push message | 21             | The log entry triggers push through a startup listener      |

**Comments**

- **Good ones to copy:** `lifecycle.ts:196`, `materials/server/stock.ts:233` and `server/db/serialize.ts:9-16`. Each gives a reason the code can't.
- **Out of date:**
  - `orders/server/hooks.ts:4-8` says each extension point has its one caller there, but `workOrderParts` is collected in two other files.
  - `access/viewer.ts:4` names `admitAs()`, which doesn't exist.
  - `order-changes.ts:74` says it returns the order as it was, but it returns nothing when nothing changed.

**Getting started:** `README.md` is still the `sv` template. The best introduction, including a glossary, is your own wiki, and the README never mentions it. A newcomer's order would be:

1. A rewritten README
2. The wiki's start pages, `report-to-invoice` and `one-change`
3. `AGENTS.md` and `structure.md`
4. `kit.md` and `modules.md`, for looking things up

The glossary still needs portal/client/customer, office/planner, subject/record and hook/slot/contribution.

## Bugs found

All five come from reading the code; I haven't reproduced them.

1. **Failed AI calls are remembered.** They return `null` rather than throwing, so the cache keeps the rules-only answer (`triage.ts:436-483`, `work-check.ts:544-556`).
2. **Work checks can go stale.** The cache key leaves out the signature, the text and the comparison jobs (`work-check.ts:544`).
3. **Transport accepts a blank signature.** One tap sets a value, and the server checks only the prefix and length (`transport/driver/signature-pad.svelte:40`, `driver.remote.ts`).
4. **Planner pages mount two toasters**, so messages probably show twice (`routes/+layout.svelte:79`, `phone-frame.svelte:86`).
5. **On the web, a planner can start a bug recording but has no stop button.** Only the engineer's layout and the office header render it.

I found no tenant or authorization hole.

## Where I disagree with the Codex reviews

I opened the [structure](2026-12-30-structure.md) and [clarity](2026-12-30-clarity.md) reviews after writing down my conclusions. We agree on the rename, one shell, order saving, the visit page and the invoice cycle.

| Codex                                                                        | My view                                   | Deciding evidence                                                                      |
| ---------------------------------------------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------- |
| Use the layout's `PhoneHeader` everywhere                                    | Let pages own the bar                     | The layout's title mechanism does nothing on the web                                   |
| `(mobile)` is optional and can coexist                                       | Avoid it                                  | It breaks prefix-based page guards                                                     |
| Put the phone header and heading in `routes/phone`                           | Put what module pages use in `lib/shells` | Module pages can't import from routes (`app-bar.ts:2-4`)                               |
| Use clearer words, but don't call for renaming `lib/portal` and `lib/client` | Rename them now                           | It costs one rebuild today                                                             |
| Review TS above 150 physical lines                                           | 200 lines of code                         | Theirs flags 216 of 1,152 files                                                        |
| Triage is the example for caching judgement                                  | Fix triage too                            | It also caches failures                                                                |
| Move the order wizard's draft handling out                                   | Extract only markup                       | It reads the step, customer, site, units and navigation state                          |
| Move the list contract to `lib/lists`                                        | Later                                     | It's a fair naming complaint, but 59 files import it and it had 4 commits in six weeks |

Codex was better on two points: it reproduced a stale work check, and it proposed one missing-field rule per wizard step. Adopt both.

## Plan

| #   | Change                                            | Tests and checks                                                                                                                      |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Fix the five bugs, each separately                | New specs for a failed AI call, changed facts and a tapped signature; one toast on planner pages                                      |
| 2   | Rewrite the README and correct the placement rule | The wiki link spec if files move                                                                                                      |
| 3   | `issueInvoice` recipe, then `records.ts`          | Invoice, credit-note and order-move specs                                                                                             |
| 4   | Move `saveOrder` whole, then tidy it              | Order change, receipt, photo, unit, tenancy and undo specs                                                                            |
| 5   | Extract signed facts and visit actions            | Portal e2e: kept edits, invalidated signatures, Back                                                                                  |
| 6   | Rename to engineer and customer                   | `shells`, `hooks`, `mobile-routes` and `mobile-remotes` specs; rebuild the app                                                        |
| 7   | One shell and page bar                            | Remove the exception in `shell-chrome.spec.ts`; update `portal-headings.spec.ts`; check Back, print and module pages on web and phone |

Steps 1 to 5 can run in parallel, except that the AI fixes come before any split of those files. Do 6 after 5, and 7 after 6, because they touch the same files.

**To decide before step 7:** should the web bar be coloured, as customers have now, or plain, as in the app? I'd go plain, so web and app match.

## Coverage

- **How:** four Opus 5.6 reviewers took one area each. I checked their main claims in the source and recounted the companions and file sizes. Smaller details, such as individual entries in the tables, rest on one reviewer's reading.
- **Measured across the repository:** imports, companions, file sizes and history since 5 October.
- **Read closely:** the portals, the order, invoice and condition writes, access, Undo, notifications, and the workflows above.
- **Read lightly or not at all:** the internals of docks, energy and workforce, most of transport and the Rust code, data-table internals, and most tests.
- **CodeGraph:** used only in part. Importer counts needed a script that sees through barrels.
- **Intent:** where I give a reason, it comes from commits, comments, specs or the guides. "Unknown" means I found none.

## Addendum: duplicated structure across modules

Added on 30 December 2026, after the report above was finished. Nothing above this heading has changed.

The file-size reviewer was first asked to look for structure duplicated across modules too. I dropped that question early on because it wasn't in the review brief. Evert later asked what the answer would have added, so the same reviewer went back to it at the same commit, `410205e9`. Nothing was run. I checked the credit-note search, the button labels and the two commits named below in the source; the other details rest on the reviewer's reading.

**In short:** the ranking, the size threshold and the leave-alone list stand. It adds one probable bug, one accessibility flaw and two small shared pieces.

### Worth sharing

**1. The customer column in lists**

Eight lists write out nearly the same column, with the same value, grouping by customer code, spreadsheet column and card placement:

- `src/lib/orders/list/columns.ts`
- `src/lib/equipment/list/columns.ts`
- `src/modules/invoices/list/columns.ts`
- `src/modules/invoices/list/credit-note-columns.ts`
- `src/modules/contracts/list/columns.ts`
- `src/modules/condition/list/columns.ts`
- `src/modules/maintenance/list/columns.ts`
- `src/modules/quotations/list/columns.ts`

- **Probable bug:** searching credit notes by customer code should find nothing, although the code is shown. That list filters in the browser, which searches only a column's own text and its `alsoSearch`. Commit `60566d74` added `alsoSearch` to invoices and contracts, but not to credit notes (`credit-note-columns.ts:41`).
- **Smallest fix:** add that one line, with a test that searches by code.
- **To prevent a repeat:** a shared `customerColumn(column, label)` in the customers domain that always sets `alsoSearch`. It only matters for lists filtered in the browser.
- **Downside:** TanStack's column types may make the helper awkward. `column.enum()` and `column.money()` show that the pattern works.
- **Other differences, intent unknown:** contracts show the customer as plain text where the others link it, and condition leaves out the code.

**2. Move up and down buttons**

Five copies of the same two-form block:

- `src/lib/equipment/categories/category-row.svelte`
- `src/modules/automations/settings/status-row.svelte`
- `src/modules/checklists/detail/point-row.svelte`
- `src/modules/checklists/detail/points-card.svelte`
- `src/modules/condition/detail/component-row.svelte`

- **Repeated work:** `af37e863` made the same error-handling change in the four copies that existed then.
- **Accessibility flaw:** condition's buttons say only "Move up" and "Move down" (`component-row.svelte:56,63`), where a checklist's name the point. With several components, a screen reader hears identical buttons.
- **Change:** a `<MoveButtons>` component that takes the form, its hidden fields, `first`, `last` and both labels. The server half is already shared, in `reorder()`.
- **Downside:** typing a generic remote form.

**3. `asUser()` for better-auth calls, when next touched**

`src/lib/customers/detail/portal-access.remote.ts:101-110` and `src/routes/(app)/settings/members/members.remote.ts:178-187` differ only in their fallback message. Share the wrapper only; the two invitation flows differ for good reasons.

### Similar, but leave alone

- **Edit and delete row menus:** `ConfirmDialog` already holds the risky part, and the other items differ.
- **Equipment categories and automation statuses:** both already use the shared record helpers.
- **Site summaries in checklists, condition and maintenance:** the same output shape, but different queries and meanings.
- **Site removal and notifications in docks and energy:** short, with different rules.
- **Order and unit document remotes:** the substance is shared, and the thin remotes keep permissions visible.
- **The two order charts:** reconsider if a third appears.

### What this changes in the report

- **Bugs:** add the credit-note search as a sixth, also found by reading and not reproduced.
- **Plan, step 1:** include that fix and condition's button labels.
- **Extractions:** add the customer column after the shared Claude call, and the move buttons when one of those rows next changes.
- **Threshold:** no change. These copies sit mostly in files of 100 to 150 lines, so no size limit would have found them.

### Coverage

The search compared text, so it can miss the same idea written differently. It left out seeds, schemas, tests, messages and `docs/`. The reviewer read the strongest matches, not all of them, and did not read the matching edit dialogs or the contract and material detail pages.
