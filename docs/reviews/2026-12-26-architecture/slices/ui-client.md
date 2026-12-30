# ui-client: the client slice

Commit f29e6e3c. "Observed" has a `path:line` or a count; everything else is marked as inference.
Counting scripts are in this folder (`follow.mjs`, `coverage.mjs`, `lines.mjs`, `count.mjs`,
`ngram.mjs`, `rules.txt`). They read `*.svelte`/`*.ts` without tests, wiki and vendor `ui/`.

## 1. How the slice really works

**State and its owners.** The client holds server answers in four places, and edits in five:

| What                                  | Where                                                           | How it learns it's old                                                                                |
| ------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Answers on the page                   | SvelteKit's `query_map`                                         | hand-written followers, `.refresh()` in commands, `refreshAll()` after a form that names nothing      |
| Answers of pages seen before (office) | service worker cache (`src/service-worker/index.ts`, 657 lines) | 15 s, and "anything changed anywhere": every feed event outdates the whole cache (`noteServerChange`) |
| Answers in the app                    | IndexedDB (`src/mobile/offline.ts`)                             | a week, scope change, the `q` keys of a mutation's answer (`outdatedBy`)                              |
| When records changed                  | `ChangeFeed` (`activity/change-feed.ts:55-192`)                 | the shell's one live query                                                                            |
| Typed input                           | the remote form's own `$state`, per function or `.for(key)`     | never; it outlives the page (`form-snapshot.ts:157-159`)                                              |
| Rows                                  | `lineItems()`                                                   |                                                                                                       |
| Draft                                 | `sessionStorage`, through SvelteKit snapshots                   | `sent-drafts` in `sessionStorage`                                                                     |
| What a form or dialog was filled from | `RecordForm.filled`, `ShownRecord`                              |                                                                                                       |
| Note written offline                  | `(field)/note-outbox.ts`, IndexedDB                             | server acknowledgement                                                                                |

**Control flow of a change** (traced: an order edit).
`orders/[number]/edit/+page.svelte` waits in `EditedRecord` for `latest()` + `refreshAll()` →
`OrderForm` in `RecordForm` (fills `filled = {id, version}`) → `updateOrder` → `saveOrder()` →
`beginOrderChange()` → `refuseIfChanged()` → writes → module parts → `recordActivity()` →
`afterCommit(announceChange)` (`activity/log.ts:161`) → `watchTenantChanges` → the other tab's
`ChangeFeed.receive()` → each component that declared itself a follower calls `getX(sameArgs).refresh()`,
and the order page itself shows "Changed by …" with a button.

**Second trace, a dialog** (maintenance plan): list card → `PlanDialog` → `ShownRecord` freezes the row
and mints a key → `updatePlan.for(key)` → `FormDialog` posts id and version as hidden inputs →
`saveAndLog()` → the unit's card follows `equipment/<id>` and refreshes.

**Third trace, access lost**: an order is taken off an engineer → `revokedBy()` in the log entry →
`feedFor()` turns it into `ACCESS_REVOKED` for that engineer → `followOrder()` toasts and leaves;
`refreshOnRecordChange()` skips it; `followOrder`'s `revoked` flag keeps the customer/unit followers
from refreshing the page into a 404 first; `ChangeFeed.receive()` sorts ended records first for the same
reason. Four places cooperate to not ask one question.

**Failure halfway** (the server commits, the answer is lost). _Edit_: `submitted()` toasts and returns
false, the draft counts as refused and stays; pressing Save again is refused by the version ("You
changed this in another tab…", `common_save_changed_by_you`). Safe, but it blames another tab.
_Create_: nothing identifies the attempt, so pressing Create again makes a second order.
`form-snapshot.ts:16-17` guards only the reload case, and `docs/plans/my24service/offline.md` names the
gap: "A lost response might mean the server already committed it."

**Decisions that shape it:** remote functions with async Svelte; one feed per shell (forced by upstream
bug 14); versions from the activity log; dialogs with history entries; the app bundles pages and calls
the live server; guard specs instead of types where a rule is about composition.

## 2. Repeated solutions

| Problem                               | Implementations                                                                                                                                                                                                                                 | Shared                                                | Must stay different                                  | Share instead, owner                                                                                           | Goes away                                                          | Risk                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | --------------------- |
| "This answer is outdated"             | 58 `refreshOnActivity`, 30 `refreshOnRecordChange`, 10 `refreshOnChange`; `follow` in `optional-card.ts:20`; 120 server `.refresh()` in 49 of 144 remote files; `updates`/`refreshRequested` (19); `undo.remote.ts`                             | "when X changes, ask `getX(same args)` again"         | a page may hold still (drag); streams; ended records | Provenance on the answer (opportunity 1)                                                                       | ~100 follower calls (~350 lines), `types` lists, `skip`            | over-refreshing       |
| "Read before or after that change?"   | `readAt()` in 7 answers (checklists, coverage, partners card, schedule ×2, map ×2); `known`/`since`/`#changedBefore` in `ChangeFeed`; `askedAtHeader` in the worker; `askedAt()` in `offline.ts`                                                | compare read time with change time                    |                                                      | the same provenance's `at`                                                                                     | 4 clocks                                                           |                       |
| "What does this answer depend on?"    | hand-written `types`; `watches` in site summaries (`site-summary.ts:248-272` + 5 modules); `liveTypes` in the timeline (`timeline.ts:462`); ids returned only to follow by (`data.unitId`, `data.orderId`, `data.locationId`, `thread.orderId`) | the server already tells the client in several shapes |                                                      | same                                                                                                           | those fields                                                       |                       |
| "The record as it was when I started" | `RecordForm.filled` (`record-form.svelte:70`), `ShownRecord`, `ShownRecord`-by-hand with `$state start`/`removed` (time card, loose parts), `EditedRecord.version`, `Draft.filled`                                                              | freeze record + version                               | page forms may be reloaded                           | `Draft` (opportunity 2)                                                                                        | 5 concepts                                                         |                       |
| "This attempt" (a UUID per intent)    | `form-snapshot.ts:191`, `shown-record.svelte.ts:20`, `note-outbox.ts` `enqueue()`                                                                                                                                                               | one id per intent, kept until the server has it       | outbox survives restarts                             | `Draft.key`, sent and unique on the server                                                                     | `submissions`/`awaited`/`unloading` (~60 lines), duplicate creates | needs a server column |
| "Typed value, or else the record's"   | 24 `fields.x.value() ?? record.x`; `chosenUnitIds()`; 295 of 371 field tags pass an initial value                                                                                                                                               | default for an untouched field                        |                                                      | `Draft.values`                                                                                                 | all of these                                                       |                       |
| Rows of a form                        | `lineItems`, `withoutValue`, `onvalue` (in 4 field components), `partSnapshot` with `JSON.stringify` comparison (`order-lines-field.svelte:48-58`)                                                                                              | rows are state, names come from the index             |                                                      | `Draft` array fields                                                                                           | 3 helpers, 1 spec                                                  |                       |
| One-button form                       | 24 forms in 21 files: `enhance` + `submitted` + toast + hidden id + `SubmitButton` + `FieldError` (`accept-card.svelte`, `order-steps.svelte` in parts-shop, `my/[number]/+page.svelte` ×2)                                                     | exactly that                                          | wording, size                                        | `<ActionButton form hidden done>` in the kit                                                                   | ~15 lines each                                                     | low                   |
| Move up/down                          | `category-row`, `status-row`, `point-row`, `component-row` (verbatim `moves` array + loop), `points-card` variant                                                                                                                               | whole block                                           | labels                                               | `<MoveButtons form id {first} {last} labels>`                                                                  | ~35 lines × 4                                                      | low                   |
| Row menu + delete dialog              | `EllipsisIcon` menus in 9 files, `deleting`/`removing` state in 12                                                                                                                                                                              | Edit, extra items, Delete → `ConfirmDialog`           | extra items; phone sizes                             | `<RowMenu onedit remove items>`                                                                                | ~30 lines each                                                     | low                   |
| "Nothing yet, add the first"          | core: `cards` + a wrapping snippet + `follow`; modules: a card in `detail.side` and a twin in `detail.add` with `<AddFirst>` (6 pairs)                                                                                                          | empty? add button: card                               | statuses that aren't an "add"                        | card contribution (opportunity 4)                                                                              | 6 files, `data-start`, `follow`                                    |                       |
| Section card                          | 260 `Card.Root` in 193 files; 213 open with header+title. 18 files repeat the same six-line `Empty` block                                                                                                                                       | frame, title, description, action, empty              | layouts inside                                       | `<SectionCard title description empty>`; already wanted in `ui-consistency.md` ("One `EmptyState`"), not built | ~8 lines each                                                      | medium: a wide sweep  |
| Small table                           | `Table.Root` in 46 files, 20 with the same header block                                                                                                                                                                                         | columns + rows                                        | cells                                                | only if columns can be data; I'd not force it                                                                  |                                                                    | over-general          |
| Bell                                  | 4 wrappers (150 lines) of one component                                                                                                                                                                                                         | tray, unread, mark seen                               | the link of an entry, the queries                    | a shell context `{ orderHref, notifications }`                                                                 | ~100 lines                                                         | low                   |
| Tab bars                              | 3 lists of tabs around one component                                                                                                                                                                                                            |                                                       | the tabs                                             | fine as is                                                                                                     |                                                                    |                       |
| Restyling by part                     | `theme.classes(slot)` through a script, and `native.css`/`touch.css` (1,573 lines) selecting `[data-slot]`                                                                                                                                      | both address the same parts                           | the app's rules may be unlayered and win             | leave; see "Smaller"                                                                                           |                                                                    |                       |

## 3. Major opportunities

### 1. An answer carries what it was read from, so nobody declares freshness

**Observation.**

- Freshness is declared by each reader, in the browser, by naming types. About 100 calls, each
  repeating the query it belongs to.
- The lists have already drifted. Checked against the server code:
  - `getCustomers` counts open orders and units (`customers.remote.ts`, subqueries on `order` and
    `equipment`; both are columns, `customers/list/columns.ts:95,101`), and its page follows
    `["customer"]`.
  - `getEngineers` counts open orders; its page follows `["engineer"]`.
  - `getContracts` shows the customer's name; its page follows `["contract"]`.
  - `getMaterials` counts order lines (`orderCount`); its table follows `["material"]`.
  - `getPlannerDay` reads engineers; its page follows `["order", "customer"]`.
  - That's 5 of the 8 whose tables I could read in the remote file itself.
- Many answers have no follower: of 241 queries used in components, 94 are named in one. My script misses
  followers that call a local `refresh`, so I checked 13 by hand that have none at all, among them the
  pages of a contract, a material, a purchase order, an engineer and a shop order, and the lists of
  invoices, condition's units and maintenance's due visits.
- One page mixes both rules: on the office's order page the cards refresh live, but the order itself shows a
  notice; the planner's page of the same order refreshes it (`planner/[number]/+page.svelte:38`).
- The worker can't tell what a change outdates, so it outdates everything (`noteServerChange`).
  _Inference:_ in a busy tenant its cache rarely answers.

**Root cause.** The server knows what an answer was made from; it doesn't say, so the browser guesses.

**Design.** The hooks exist. Every statement already passes `logQuery` in `src/lib/server/db/index.ts:18`,
which counts it per request (`logs/counts.ts`, `AsyncLocalStorage`); every handler runs inside `gated()`
(`remote-functions.ts`); the access registry maps types to tables (`rows()`, `partOf()`).

```ts
// server: #lib/server/reads.ts
export function tracked<T>(work: () => T): { reads: Reads; result: T }; // gated() runs each query in it
export function noteStatement(sql: string): void; // logQuery: tables in from/join
export function about(type: LoggedType, ids: Id[]): void; // narrows a type to records;
// called by orderByNumber(), customerByCode(), unitBySerial(), readOrNotFound(), not by features
export function untracked<T>(work: () => T): T; // versionsOf(): reads the log
const typesOf: Record<TableName, LoggedType[] | "untracked">; // total: a spec checks the schema

// the response: x-app-reads: {"at":…, "<hash>/getCustomers":["customer","order","equipment"]}
//                            {"at":…, "<hash>/getOrder":["order#12","customer#7","engineer"]}

// browser, one per shell: replaces ChangeFeed's subscribers, live-activity and readAt
class Answers {
	receive(changes) {
		for (const [key, query] of active(query_map)) {
			const { on, at } = this.reads.get(key) ?? unknown;
			const news = changes.filter((c) => c.at > at && touches(on, c));
			if (news.some((c) => ends(c) && on.has(`${c.type}#${c.id}`)))
				this.ended.add(key); // never a 404
			else if (news.length) this.outdated.add(key);
		}
		this.schedule(); // today's rules: 400 ms, not while hidden, one at a time, later for slow queries
	}
}
```

The browser already reads `query_map` by id and payload (`(app)/swr-worker.ts:32-46`, `$kit-client`), and
both the worker and `transport.ts` already sit between SvelteKit and `/_app/remote/`, so storing a header by
key adds no new kind of dependency. The page rendered by the server embeds the same map per function;
its queries use the union until first refreshed.

What stays explicit: `answers.hold(() => drag.busy)`; `onEnded(subject, …)` for a page that leaves
or says so; `actionPolicy()`'s streams.

**Least convenient cases, tried.**

- _Schedule board_: must not refresh during its own move. `hold` covers it; its optimistic override
  stays. An escape hatch, one use.
- _Unit timeline_: assembled from modules, follows `liveTypes`, skips its own unit. Reads give the types;
  the "ended" rule replaces `skip`. Comes out as nothing.
- _An answer that is `null`_ (no quotation yet): the case where following matters most. It rules out
  hanging provenance on the value (my first idea, through the `transport` hook), hence the header.
- _`versionsOf()` reads the activity table_: without `untracked` every record query would depend on
  everything. This is the trap in the design; a test must assert `getOrder` doesn't depend on `activity`.
- _Sensor readings, positions, docks_: announced often, wanted by few. Keep their own live queries
  (5 today); putting them in the shell's feed would wake every tab.
- _Dashboard_: reads nearly everything, refreshes on anything, as today.

**One change, before and after: show a unit's open orders in the customers list.**

|                                        | Today                                   | Proposed |
| -------------------------------------- | --------------------------------------- | -------- |
| Edit the query                         | yes                                     | yes      |
| Know that the page's `types` must grow | yes; nothing fails if not (it happened) | no       |
| The planner's customers page, too      | yes, a second list                      | no       |
| Another user's screen                  | stale until reload                      | right    |

**What disappears.** ~100 follower calls in ~90 files, 7 `readAt`, `watches`/`liveTypes`/follow-only ids in
answers, `OptionalCard.follow`, `live-activity.svelte.ts`, most of `change-feed*.ts` and
`follow-order.ts`, 10 rules of `kit.md`, `live-by-subject.spec.ts`. The 120 server refreshes stay correct but
become an optimisation (one round trip less); they can go where that doesn't show.

**Trade-offs.** More queries become live, so more requests to the one Durable Object: measure with the
existing `TIMING_LOGS`. Type-level reads over-refresh; `about()` narrows. It leans on SvelteKit internals the
app already uses. Whether the office's order page then updates in place or keeps its notice is a
**product decision** (forms and dialogs are safe either way: versions and `ShownRecord`).

**Rejected.** _Declare `follows` on each query_: one place instead of many, but still a list to forget.
_SvelteKit's `requested()`_: a command must name every query it may refresh (docs, bundle and
denial-of-service reasons), so it can't cover other people's changes. _Refresh everything on any
change_: simplest, and what `refreshAll()` does, but every tab would re-ask ~10 queries per change.

**Confidence:** high on the problem, medium on the mechanism. To raise it, and worth doing on its own: run
the tracker in the server specs only, and report where derived and hand-written types differ.

### 2. One `Draft` for every form

**Observation.** Writing a form that behaves takes about 18 ideas: the remote form, its schema,
`RecordForm`, `FormSection`, initial values per field, `value() ?? record`, `EditedRecord` with `refresh` or
`latest`, the `{#key}` around it, `snapshot` = the record's type, `partSnapshot`, `lineItems` +
`withoutValue` + `onvalue`, `versionsOf` before the read, `version` in schema and post, `ShownRecord` with
`shown.key` and `shown.version`, `HeldDraft`, `submitted()`, `data-problem-focus`, `sentAt`. They leak:

- The edit pages of contracts and materials post a version but have no `EditedRecord` (4 of 6 edit pages
  do), so a refusal says "Load the latest version first" without the button that does it (section 7).
- `records.spec.ts:117-176` lists 36 dialogs by file and form name, and checks by regular expression that an
  optional `id` is posted as `""`, because "Kit fills an omitted id with the instance key".
- 39 schemas have `version: v.optional(hiddenInt())`; 8 dialogs type `version?: number`: whether the check
  happens is decided per form. (`saveAndLog` uses `version ?? 0`, so forgetting it refuses: good.)
- `equipment/[serial]/edit` must refresh two queries in a certain order, explained in a comment.

**Root cause.** SvelteKit's `form()` keeps input per _function_, for as long as the tab lives, knows only
fields that were touched (its docs: `value()` "does not reflect defaults"), and has no notion of the record,
its version, rows or a draft. The app adds each of these beside it. I'd put about half of the 1,172
lines of the form core down to that; the rest is dialogs and layout.

**Design.** The edit is an object with an identity; `form()` becomes its transport.

```ts
const draft = openDraft({
  form: (plan) => (plan ? updatePlan : createPlan),
  record: () => plan,                      // live; frozen while open, with its version
  open: () => open,                        // a dialog; omitted: as long as the page
  keep: "plan",                            // omitted: not kept with the history entry
  values: (plan) => ({                     // the one mapping from record to input, typed by the schema
    description: plan?.description ?? "",
    intervalMonths: plan?.intervalMonths ?? 12,
    nextDueOn: plan?.nextDueOn ?? currentDay(),
  }),
});
draft.record; draft.key; draft.outdated;            // someone changed it since: the notice and the button
draft.fields.intervalMonths.value;                  // typed, or else the record's
draft.fields.lines.rows; .add(row); .remove(i);     // rows are values like any other
```

`<FormDialog {draft} title done>` and `<RecordForm {draft}>` post `id`, `version` and `key`, and own
Reload, first problem, toasts and undo timing. `<TextField field={draft.fields.description} label />`
needs no `value`.

_The key goes to the server._ `gated()` stores the key of an accepted create with its log entry; the
same key again answers with the record it made. Then the browser needn't work out whether a lost answer was
accepted (`submissions`, `awaited`, `unloading`, a 60-second timer), a second press can't create
twice, and `note-outbox.ts` is the same thing with storage that survives a restart: `offline.md`
already specifies this contract for notes.

**The small dialog** (`maintenance/form/plan-dialog.svelte`): `ShownRecord`, `form.for`, the hidden
ternary, the hand-written prop type and four `value=`s become the block above; about 85 lines to 50.

**The order form.** Least convenient, because modules add parts whose values come from queries of their own.

- `ExtensionSlot` gives a module `draft.part("materials")`; the part calls
  `part.start({ lines: quoted.map(…) })` when its query is in. Typed rows that came back earlier win.
  That replaces `partSnapshot` with its `capture`/`restore`/JSON comparison.
- Which parts were shown is still posted (`refuseOtherParts`): real, stays.
- A new customer clears site and units: an `onchange`, stays. `let customerId = $derived(value() ?? …)` goes.
- The phone's steps (`order-steps.svelte`): 7 `value() ??` lines go; its history trail and "needs"
  stay, they're its own.
- Files can't be kept: stays.
- Without JavaScript: the first render takes `form.fields.value()` when the server answered a plain post;
  the key must be the same on server and client, so derive it from `$props.id()` there.

**What disappears.** `ShownRecord`, `lineItems`, `withoutValue`, `onvalue`, `partSnapshot`, `HeldDraft`,
`EditedRecord`, `RecordFormLike`, `DialogForm`, the 36-dialog list; 15 rules of `kit.md`. _Estimate:_ the form
core from ~1,170 to ~700 lines, and 10–30 lines in each of ~60 forms.

**Trade-offs.** One central piece that every form depends on; it must expose the raw `form` for the ~20
odd ones (signatures, uploads). It fights SvelteKit if `form()` later gains drafts. A server column for keys.

**Rejected.** _Leaving `form()` for `command()`_: simpler, but forms would need JavaScript, which the app
avoids (`select-field.svelte:3`). _Only moving `ShownRecord` into `FormDialog`_: worth doing first, it is a
third of the gain for little risk.

**Confidence:** high that the concepts merge; medium on the size. Build it for one dialog, then the order form.

### 3. The app takes its pages from the server it calls

**Observation.** An installed app calls remote functions by a hash of their file's path. `remotes.json`
pins 533, of about 542 declared: since the office is in the app, that is the whole API. Its spec checks
only that a name still exists ("What it doesn't see: … other arguments, or answers in another
shape"). So a file can't move, and any changed answer may break a phone silently. This also blocks
finding 7 of the October review (the renames). `APP_API` and `OLDEST_APP_API` are still 1.

**Root cause.** Client and server are released apart but typed together.

**Design, two steps.**

1. _Now, small:_ an alias map, so paths may move. `cloudflare/entry.ts:60` wraps `kit.fetch`; rewrite
   `/_app/remote/<old hash>/<old name>` there from `src/mobile/moved.json`
   (`"src/lib/old.remote.ts#getX": "src/lib/new.remote.ts#getX"`). SvelteKit reads the id from the request's
   URL before any hook (`respond.js:92-99`), so it must be here, not in `handle`. `remotes.json` then accepts
   a name that is present or moved.
2. _The real fix:_ the server hosts the build of `pnpm build:mobile` it was deployed with; the app starts with the
   last one it has, downloads a newer one in the background, and uses it at the next start. Pages and server
   then differ for minutes, not weeks. What must stay compatible shrinks to what is really native:
   `backend_fetch`, `files.json`, the vault. `APP_API` guards that.

**Offline** is unaffected: the bundle is on the phone, answers in IndexedDB. Writes stay limited to notes;
with drafts that have keys (2), others can follow one by one.

**Trade-offs.** Signed or hashed bundles, a fallback when one doesn't start, and Android's and iOS's store
rules on downloaded code. I didn't check those; it's a **product and legal decision**. The reasons
for bundling in `docs/agents/mobile.md` (not a hosted site in a webview) still hold: it stays a local bundle.

**Rejected.** _Contract tests of every answer's shape_: catches breaks but freezes even more. _Versioned
remote files_: 144 files' worth of ceremony.

**Confidence:** high on step 1; medium on step 2.

### 4. A record page's card is one declaration

**Observation.** A card that may be empty exists twice. In a module: `slots/orders.detail.side/loose-parts.svelte`
renders nothing when empty, and `slots/orders.detail.add/loose-part.svelte` reads the same query again, repeats
the permission, and renders `<AddFirst>` (6 such pairs). In core: the order page fetches five cards' queries
itself to know if they're empty, wraps each card in a snippet, and tells each how to `follow`
(`orders/[number]/+page.svelte:56-170`). `startIn()` finds the button to press by `data-start` in the DOM.

**Design.**

```ts
// slots/orders.detail/loose-parts.ts
export default recordCard({
	column: "side",
	title: m.materials_loose_title,
	icon: PackagePlusIcon,
	load: ({ number }) => getLooseParts(number),
	empty: (data) => !data.parts.length,
	add: (data) =>
		data.canChange && { label: m.materials_loose_add_first(), dialog: LoosePartDialog },
	body: LooseParts,
});
```

`RecordPage` renders frame, boundary, empty state and the Add row, for core's and modules' cards alike.
Inside, `<MoveButtons>` and `<RowMenu>` give rows their controls.

**Least convenient:** partners' card (`orders.detail.main/partners.svelte`): two followers, no frame of its own
kind, and an add button only while a partnership exists. It fits once following is gone (1); without 1 it
needs `follow` again. The order's status card (automations) has nothing to "add": it leaves `add` out.
A card with an unusual header gives `body` alone.

**What disappears:** 6 files, `cards` and its snippets on core pages, `AddFirst`, `data-start`, 4 rules.
**Trade-off:** a declaration is less free than a component; keep the plain slot for the rest.
**Confidence:** medium. Do it after 1.

## Answers to the questions not covered above

**Rules in `kit.md`.** I split it into 75 rules (`rules.txt`), leaving out Permissions, Server code, Wiki and
the server half of Undo (other slices).

| Group                | Count |                                                                                                                                                                         |
| -------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Could be structural  | 30    | drafts 15, freshness 10, cards 4, themes 1                                                                                                                              |
| Around the framework | 8     | bug 16 (2: one `await` per `$derived`), bug 14 (2: no live query per record), sequential script awaits (2), dropped space at `{#if}` (1), unanswered `updates` fail (1) |
| Real knowledge       | 37    | nearly all "use this part for that": the right job for a doc                                                                                                            |

Bug 16 is still there: I compiled `$derived(await f(await g()))` with the installed Svelte 5.63.0, and the
context is still restored before the outer `await`. Bug 14 is in the installed SvelteKit 3.0.0; I didn't try
a newer one.

**Shells.** Already well shared. `PhoneShell` carries the engineer's and planner's; the layouts are 44–113
lines and mostly say what differs. A shell as a full description would be a configuration language for
five users: rejected. What is missing is a small context, `{ home, orderHref, unitHref, notifications }`,
which would make the four bells one and let shared cards link correctly in every shell. `shells.ts`
names three shells and the planner's is an extra constant (`PLANNER_HOME`).

**Themes.** The script adds `theme.classes()` 148 times in 134 vendor files, 7 of them by hand. Its reason
holds: theme classes must win over the component's and lose to the caller's, which CSS can't order. But the
same pure function, `themeComponent(source)`, could run as a Vite `transform`, with the 7 as a table of
slots and props. Vendor files then stay as shadcn-svelte ships them, and updating is overwriting. The gain is
small (23 commits have touched `ui/`), and other hand edits in there remain. Later.

**The service worker** calls itself "an experiment", designed for "Vercel with Turso", measured at 600 ms per
call. Production is now one Durable Object. Worth measuring on staging: if its gain is small there,
the answer half (~700 lines with `swr-worker.ts`) can go, and files and push stay. If it stays, opportunity 1
lets it outdate only what changed. The names in its `uncached` list and in `never-kept.ts` are strings: a renamed
query would silently be kept.

## 4. What is excellent

- **`FormDialog`/`ConfirmDialog`/`DeleteDialog`**: deep. Submission, refusal, toast, history entry, leaving.
- **`defineList()`**: one definition gives URL grammar, validation, columns and filters. A new server list is
  ~200 lines, nearly all its own. The best primitive in the slice; the model for the others.
- **The one feed per shell**, and `feedFor()` deciding on the server who hears what. Opportunity 1 builds on it.
- **Versions from the activity log**: no clock per table, refusals that say who and what.
- **`ErrorBoundary` per extension part**: one failing module doesn't take the page.
- **`docs/upstream-bugs`**: every workaround has a cause and a way to retire it. Four entries are marked fixed upstream.
- **The app's native side**: small, one server, the session out of the page's reach.

## 5. The radical question

Two things are taken as given. _The browser must know what makes its data old._ The server knows, at no
cost. _A form is a piece of page._ It is an intent: made from a version, with an identity, sent until
acknowledged.

Rebuilt from there, the client has two concepts: **answers with their provenance** and **drafts with their
identity**. Live pages, the worker's cache and the offline cache become policies on the first; dialogs, edit
pages, snapshots and the outbox become policies on the second. The problem that would be gone is
keeping the screen right by remembering to. If only one: provenance.

## 6. What I read and didn't

Read in full: the form kit, `record-page`, the feed, hooks, both order forms, `complete-form`, all shell
layouts, the service worker, `offline.ts`, `transport.ts`, `server-table.svelte.ts`, `remote-functions.ts`,
`live.ts`, `version.ts`, `save.ts`, SvelteKit's client form code and remote-function docs, `kit.md`, `lists.md`,
`mobile.md`, the upstream bugs, `ui-consistency.md`, `service-worker-swr.md`. About 40 module components.

In part: `changes.ts`, `backend.rs`, `theme-components.ts`, `error-handling.md`, `src/mobile/*.svelte`, the dashboard, themes.
Not read: `docs/plans/list-view.md`, `docs/agents/i18n.md`, most of `data-table/` beside the server table, `src/lib/errors` and
`undo/` code, the wiki shell, the other Rust files, the energy, transport and workforce pages. I ran nothing
in the app: behaviour is from reading.

## 7. Bugs met

1. **A refused contract or material edit has no way to load the latest version.** `RecordForm` shows
   the button only inside an `EditedRecord` (`record-form.svelte:144`), which these two edit pages lack
   (`contracts/routes/(app)/[number]/edit/+page.svelte`, `materials/routes/(app)/[sku]/edit/+page.svelte`), while
   the message says to load it. Reloading doesn't help: the draft comes back _with its old version_
   (`form-snapshot.ts:177-182`), so the next save is refused too, until the user leaves and opens the page anew,
   losing what they typed. By reading, not run.
2. **Counts and names that go stale on others' changes**: the five in opportunity 1.
3. **A create whose answer is lost can be sent twice** by pressing the button again (section 1). By reading.
