# Where Fieldworks code should live

30 December 2026 · local `develop` at `410205e9` · [Readability review](2026-12-30-clarity.md) · [File inventory](2026-12-30-file-sizes.csv)

## Verdict

The [implementation plan](../plans/structure-and-readability.md) incorporates the decisions after both reviews, including the [Opus addendum](2026-12-30-opus-review.md#addendum-duplicated-structure-across-modules). The source links and measurements here describe the original tree.

Keep the four core domains and the optional modules. **Group all three portals under `(mobile)` and rename `(field)` to `(engineer)` in that move.** Use one `PhoneShell` component with page-owned `AppBar` controls. Only the developer has an installed build.

The other priority is the engineer visit page. It is the most frequently changed application TS or Svelte file in both history samples. Keep behavioral changes to that page separate from route moves.

| Question                                                  | Recommendation                                                                             | What decided it                                                                                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Should `(field)` be `(engineer)`?                         | Yes, move directly to `(mobile)/(engineer)` before release.                                | This puts the three audiences together and changes the engineer paths only once.                                                         |
| Should the three portals share `(mobile)/+layout.svelte`? | Yes. Start with viewport settings in the parent and keep `PhoneShell` in each role layout. | The tree shows the relationship. Each role knows its own tabs, actions and scoped providers.                                             |
| Should every non-`+` component move out of routes?        | Move components with a clearer owner. Keep small, single-page pieces beside the page.      | Only three directories exceed the original expectation of three companions. All five dashboard components have just one direct importer. |
| Are the files generally too big?                          | Review Svelte above 200 lines and TS above 150. Split at independent responsibilities.     | Median sizes are 55 and 54 lines. A few frequently changed files mix policy, storage, navigation and presentation.                       |

These are proposals. No application files, guard rules or project conventions changed in this review.

## How I checked

Five Astra 6.3 review assignments in parallel batches covered portals and native mobile, core domains, optional modules, the shared UI and remaining routes, and server infrastructure and tooling. Ten additional readers each saw one file. Two Claude Code Opus 5.6 reviews considered the design and readability questions in isolation, using no repository content. The repository findings below come from local inspection. The recommendations incorporate the owner's subsequent clarification about pre-release status and intended portal consistency.

I counted tracked `.svelte` and `.ts` files under `src/`, including `.svelte.ts` under TS, the UI kit, wiki code and seeds. I excluded tests, declarations and generated `auth.schema.ts`. Counts include comments, markup, styles and blank lines. I parsed TypeScript and Svelte script blocks, resolved local paths and aliases and counted 9,476 distinct direct file pairs, including types and re-exports. Framework discovery, generated registries, implicit imports and template usage can add consumers. A page with zero imports can be a busy entry point.

| Area                             | Svelte files | Over 200 |  TS files | Over 150 | Over 200 |
| -------------------------------- | -----------: | -------: | --------: | -------: | -------: |
| `src/routes`                     |          153 |        6 |        67 |        6 |        4 |
| `src/lib`                        |          392 |       19 |       525 |      110 |       77 |
| `src/modules`                    |          318 |       27 |       513 |       92 |       61 |
| `src/mobile`                     |            5 |        2 |        14 |        2 |        2 |
| `src/wiki`                       |           36 |        1 |        27 |        4 |        3 |
| Other `src` including the worker |            0 |        0 |         6 |        2 |        2 |
| **Total**                        |      **904** |   **55** | **1,152** |  **216** |  **149** |

That is 2,056 files and 176,119 lines. The 90th percentiles are 159 lines for components and 229 for TS. Even after excluding the 179 small `components/ui` Svelte files, 55 of 725 components exceed 200. The [sortable CSV](2026-12-30-file-sizes.csv) includes **every** file over the proposed thresholds, its direct importer count, recent change counts, longest function spanning at least ten lines, and script and style sizes for components. Function spans include nested functions. Script counts trim surrounding whitespace and exclude script tags. Style counts include tags. The inventory is exhaustive within that scope. Close reading was selective.

History counts use `git log --no-merges --date-order --name-only` from the reviewed commit, matching current paths without following renames. The last 300 commits span just 22–30 December, with 150 on the 24th. I checked the ranking against 1,000 commits back to 17 October. For comparisons between directories I left out commits touching more than 25 current application files, including a 114-file Svelte syntax change. Examples of larger feature commits are identified separately. These counts measure edits, not defects or screen usage.

## The organizing rules

[The current guide](../agents/structure.md#L4) combines a nearest-common-folder rule with exceptions for domains, modules and several route families. The domain and module rule works. All 82 tracked TS and Svelte route files in optional modules are `+` files. The [boundary spec](../../src/tests/unit/lib/domain-boundaries.spec.ts#L141) deliberately limits that check to domain and module routes. The graph found no direct `src/lib → src/routes` or `src/lib → src/modules` imports among the counted paths. Preserve both directions.

The exception list is aging. It leaves out planner, operations and settings. The nearest common ancestor of many shell components is now simply `src/routes`. That explains how a reasonable rule produced a crowded root.

### Decide by who owns a change

1. A route owns its parameters, navigation, page data, context providers, errors and placement of sections. Keep a page-specific chart, panel or dialog there when the page is its only meaningful consumer. Consider a named subfolder when one page contains a workflow with several pieces.
2. A core record or optional module owns its vocabulary and business rules even when several portals display them. Keep domain and module routes `+`-only. Preserve the existing browser, component, remote and server interfaces.
3. Put controls that depend on several routes in a named folder under `routes`. Put reusable shell components needed by the wiki or mobile entry point in `lib/shells` when they no longer depend on route files. A separate entry point should not need to understand the office's folder structure.
4. Give a shared browser/server contract a feature name, such as `lib/lists`. Keep server implementation under `server/`. When a workflow grows inside a domain's `server/`, give it a subfolder before adding another dozen siblings.
5. The fourth companion is a good time to review names. A move earns its cost when a future change has a clear home, removes a dependency or hides a decision. A new `components/` folder in every route would do little for those goals.

### Where the route clutter actually is

There are 86 `+` Svelte files and 67 other Svelte components under `src/routes`. Of the 15 directories with companion components, 12 already have at most three. The three exceptions are the root (25), `(app)` (10) and `(app)/(dashboard)` (5). The three phone groups together have 22 companions and **no directory above three**. Of the 67, 37 have one direct importer. A relocation of all 67 would have to account for 126 direct import relationships across 62 importing files.

The dashboard is a useful counterexample. Its page imports three charts, the licences card and recent activity. Leave that family together. Likewise keep the three [members cards](<../../src/routes/(app)/settings/members/>) next to the page. Concentrate on the two roots and on pages where significant workflows have grown inside the `+page` itself.

### Proposed tree for the affected files

The trees omit unaffected siblings. `(mobile)` groups the portals for discoverability. Its name describes the interface, which is available in browsers as well as Tauri. Office pages reached through More remain under `(app)`.

```text
Today
src/routes/
  phone-*.svelte, tab-bar.svelte, qr-scanner.{svelte,ts}
  public-shell.svelte, brand-mark.svelte, nav-sidebar.svelte, …
  work-card.svelte, job-card.svelte
  (app)/      search.svelte, office-nav.ts, notification-bell.svelte, mobile-header.svelte, …
  (planner)/  search.svelte, notification-bell.svelte, tab-bar.svelte, …
  (field)/my/[number]/  +page.svelte, complete-form.svelte, notes-card.svelte, visit-progress.svelte

After
src/lib/
  shells/     phone-frame.svelte, phone-shell.svelte, app-bar.svelte, tab-bar.svelte,
              brand-mark.svelte, appearance-switchers.svelte, nav-sidebar.svelte,
              public-shell.svelte, sign-out-button.svelte
    engineer/ formerly lib/portal
    customer/ formerly lib/client
  orders/ui/  phone-order-link.svelte, order-request-card.svelte
src/routes/
  scan/       qr-scanner.svelte, qr-scanner.ts, qr-camera.svelte.ts
  office/     office-search.svelte, phone-office-search.svelte, office-nav.ts,
              office-bell.svelte, planner-tabs.svelte
  (app)/      +layout.svelte, mobile-header.svelte, shell.remote.ts, search.remote.ts, …
  (mobile)/
    +layout.svelte
    (planner)/  +layout.svelte, planner/…
    (customer)/ +layout.svelte, portal/…
    (engineer)/ +layout.svelte, notifications.remote.ts
      my/
        portal.remote.ts, earlier.remote.ts, follow-up.remote.ts, places.remote.ts
        [number]/
          +page.svelte, earlier/…
          visit/     visit-overview.svelte, notes-card.svelte, …
          sign-off/  complete-form.svelte, visit-progress.svelte, signed-work.svelte.ts
```

`visit/` and `sign-off/` are useful once the extractions below exist. A component like `foot-action.svelte` or `phone-rows.svelte` currently has just one direct user, the engineer visit. Move it down with that user if it stays private. Keep `view-as.svelte` beside its demo actions until its inputs can come from the caller. Moving it straight to `lib` would introduce a reverse import.

## Ranked findings

### 1. Let the engineer visit page describe a visit

[The visit page](<../../src/routes/(field)/my/[number]/+page.svelte#L76>) is 460 lines and changed in **26 of 300** commits and **46 of 1,000**. In the shorter sample it changed ten times with `complete-form.svelte`, including six broad changes. Even among smaller commits it changed seven times with the office order page. The shared [work-record reader](../../src/lib/orders/server/work-record.ts#L430) is valuable precisely because those pages use different subsets of the same facts.

| Keep in the page                                                                                                  | Extract first                                                                          | What becomes local                                                                   |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Providers before the first await, order and user reads, activity refresh, active part and links (76–147, 184–207) | Visit overview (233–365), starting with departure and start controls                   | Changing job details or travel actions no longer touches signature logic.            |
| Which sections appear and the work extension slot (367–399)                                                       | Signed-work subscriptions (153–183) in one visit-specific helper                       | A change to which facts invalidate signatures has one reviewable home.               |
| The order/customer key and the connection to the signing form                                                     | Completion summary and progress (400–453), keeping the form's existing public behavior | A submitted signature, an unsigned reason and an editable form stay distinguishable. |

Keep edits mounted while changing `?part=`. Replacing hidden content with conditional mounting can discard draft state. Preserve the distinction between changing a signed fact and receiving an unrelated office refresh. [The readiness checks](<../../src/routes/(field)/my/[number]/complete-form.svelte#L114>) belong to the form. Avoid passing a large object of bindings to a new child simply to reach 200 lines. Start with the overview and the fact subscriptions, then remeasure.

### 2. Use one phone shell and one navigation convention

| Audience                                                     | Current owner                                                     | Current implementation                                                  |
| ------------------------------------------------------------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [Engineer](<../../src/routes/(field)/+layout.svelte#L25>)    | `PhoneShell`                                                      | Assigned-work feed, native note outbox, bug recording, module tabs      |
| [Planner](<../../src/routes/(planner)/+layout.svelte#L28>)   | `PhoneShell`                                                      | Tenant feed, Undo, order drafts, search, planner tabs                   |
| [Customer](<../../src/routes/(customer)/+layout.svelte#L26>) | `PhoneFrame` with page-owned `AppBar`                             | Contact-scoped feed, page actions and heading, distinct print treatment |
| [Office](<../../src/routes/(app)/+layout.svelte#L85>)        | Office layout, phone header and planner tabs in the installed app | Desktop navigation, native More tab, printing                           |

**What the history establishes.** Commit `1b0e3a3d` made the customer portal a phone app on 18 November, adopting the engineer portal's frame and giving pages their own bar. On 24 December, `66b19162` extracted [PhoneShell](../../src/routes/phone-shell.svelte#L43) for engineer and planner and added [a test exception](../../src/tests/unit/shell-chrome.spec.ts#L91) for customer pages because they had individual bars and could print. That explains why the exception was made. I found no user requirement for different header styling, menu placement or Back behavior. The earlier print change (`43917d03`) actually shared a goal across office and customer views, keeping navigation off paper.

**A difference users can feel.** All three already render the same [TabBar](../../src/routes/tab-bar.svelte). The [customer header](../../src/lib/client/app-bar.svelte#L39) renders its own heading, subtitle and Back link. [PhoneHeader](../../src/routes/phone-header.svelte#L43) uses `data-back="before"`. The [native handler](../../src/mobile/app-navigation.svelte#L210) first tries to pop to the previous entry for that marker. The customer link takes the specified destination path through `goBackTo`. The two can disagree when a detail was opened from somewhere other than its conventional parent. The CSS also maintains [two header treatments](../../src/lib/themes/native.css#L433). The [mobile review](../plans/mobile-ux-progress.md#L30) documents a customer quotation where scrolling hid Back and Notifications until a fix restored both. Keep that case as a regression test.

**Proposed behavior.** Give the three portals the same header, menu placement, notification affordance, scroll and loading behavior, and Back rule. For an in-app detail, return to where the user came from, with an explicit parent link for direct entries. Pages supply their title, optional subtitle and actions. Role layouts supply tab destinations, permitted actions and their own data providers. Keep one accessible heading, a usable fallback link on the web and the customer's module pages. The [customer work-order page](<../../src/modules/checklists/routes/(customer)/portal/work-orders/[number]/+page.svelte#L24>) can contribute a print action. [PrintButton](../../src/lib/components/print-button.svelte#L28) already hides in the installed app. Shared print styles can hide navigation and allow the sheet to lay out normally in a browser.

**Where to put it.** `(mobile)/+layout.svelte` owns the shared viewport declaration. Each role layout sets up its scoped providers, owns long-lived subscriptions and renders `PhoneShell` with the role's tabs and actions. Each page renders `AppBar` from `lib/shells` so module pages can use it too. [The current title registration](../../src/lib/components/phone-bar.svelte.ts#L31) only runs in the installed app. [The scanned unit](<../../src/routes/(field)/my/equipment/[serial]/+page.svelte#L29>) needs a Back link on the web too. Keep office desktop navigation intact and share the header presentation when embedded. See [the division of responsibilities](../plans/structure-and-readability.md#4-share-the-interface).

**Office and planner.** Seven direct imports cross between office and planner. Follow [mobile-header.svelte:13](<../../src/routes/(app)/mobile-header.svelte#L13>) → [planner search:11](<../../src/routes/(planner)/search.svelte#L11>) → [office search:24](<../../src/routes/(app)/search.svelte#L24>) → `search.remote.ts`. Commit `173dca1e` changed all three components. Preserve the meaningful planner remapping of order and customer destinations. Give it a name and a home both headers can use.

The [office bell](<../../src/routes/(app)/notification-bell.svelte#L12>) and [planner bell](<../../src/routes/(planner)/notification-bell.svelte#L12>) repeat the same subscription, refresh and mark-seen logic. One office bell can accept a destination function, optional activity link and overlay boundary. Keep the existing generic bell underneath it. Leave engineer and customer unread counts under their own gates. This reduces two owners of office refresh behavior to one.

The wiki imports three root components at [wiki-shell.svelte:19–21](../../src/wiki/wiki-shell.svelte#L19). The mobile start page imports three more at [routes/+page.svelte:9–11](../../src/mobile/routes/+page.svelte#L9). These are better evidence for a shared shell folder than their sizes. The two order cards instead have six consumers across planner and engineer. [WorkCard](../../src/routes/work-card.svelte#L19) links to an order. [JobCard](../../src/routes/job-card.svelte#L11) shows the request and its units. Name them accordingly and expose them through `orders/components.ts`.

### Group and rename the portals before release

`(engineer)` reads better next to `(customer)` and `(planner)`. The project currently uses `(field)/my`, `lib/portal` and `portal_*` for the engineer, but `(customer)/portal`, `lib/client` and `client_*` for the customer. Use _engineer portal_ and _customer portal_ when describing new work. Keep `/my`, `/portal` and `/planner` stable.

A group rename can leave visible URLs intact while changing route IDs and the file-derived remote IDs. [The mobile manifest](../../src/mobile/remotes.json#L485) lists 18 engineer exports in five files, 16 customer exports in three files and seven planner exports in one. Nesting those trees wholesale would move **41 exports in nine files**. The build [links specific groups](../../scripts/mobile-routes.ts#L19), and [module page discovery](../../scripts/modules/routes.ts#L138) constructs group-qualified route IDs. There are also four tracked module route files under `(field)` and ten under `(customer)`.

The separate rename of module `portal/` and `client/` folders affects another 28 manifest entries. Only the developer’s installation needs a new build. Make one coordinated change to the route group, typed links, generated module routes, mobile links, guard globs, fixtures and documentation. [A build adds entries without removing old ones](../../scripts/mobile-routes.ts#L67). Update the pre-release compatibility baseline explicitly, preserve unrelated entries, run [the compatibility spec](../../scripts/mobile-remotes.spec.ts#L14) and test the rebuilt app against the matching server. Replace the developer's old build. There is no need to maintain a duplicate route tree for it. Keep the [version policy](../agents/mobile.md#L96) for distributed clients.

### 3. Make the order form a reader of rules and a client of one writer

[order-steps.svelte](../../src/lib/orders/form/order-steps.svelte#L82) is the largest component at 568 lines. It has about 290 lines of script. The page handles draft recovery, what the user still needs to enter, browser history and four steps of markup. No individual function is longer than 25 lines. More small functions alone would miss the problem.

- Start with `order-steps.ts`, which already knows the steps, first refused field and reachable step. Give it one missing-field rule per step. At present [completion](../../src/lib/orders/form/order-steps.svelte#L219) uses named steps while [hints](../../src/lib/orders/form/order-steps.svelte#L255) rediscover them by position.
- Keep draft continuation, late receipts (82–174) and navigation state together. Extract the draft list markup first. Give the appointment step (404–462) a peer to `contact-step.svelte`. Keep a single mounted form, one navigation history and a persistent submit control (555–565). A late receipt must never close a newer draft or navigate away from it.
- On the server, [order.remote.ts:265–407](../../src/lib/orders/order.remote.ts#L265) coordinates replay, status, reference validation, times, previous units, customer changes, hooks, photos and logging. It changed 30 times in 1,000 commits. Put this transaction in `orders/server/save-order.ts`. Keep the existing gated declarations, preflight, file storage, response handling, refreshes and redirects at the remote boundary. Its 19 direct importers need no edits.

This finishes a decision already made. [The transaction guard](../../src/tests/unit/lib/server/hand-written.spec.ts#L153) lists 14 temporary exceptions, seven in core domains. Remove each exception as its writer moves. Keep [beginOrderChange and finish](../../src/lib/orders/server/lifecycle.ts#L284) paired in one transaction. See the [recipe example](2026-12-30-clarity.md#4-an-order-save-that-reads-in-order).

### 4. Separate the shared list contract from table rendering

The [October review](architecture-review.md) identified this split. It still matters. `lib/components/data-table/` now has 76 TS and Svelte files and 10,135 lines. [list-definition.ts](../../src/lib/components/data-table/list-definition.ts#L94) has 705 lines and 59 direct importers, 12 type-only. There are 13 distinct imports from `lib/server` into this UI directory, including six type-only paths. For instance, [facet-options.ts:30](../../src/lib/server/lists/facet-options.ts#L30) needs types from a reactive table file and [plan.ts:43–56](../../src/lib/server/lists/plan.ts#L43) uses shared query and grouping code.

```text
Today
lib/components/data-table/  list-definition.ts, server-table.svelte.ts, url-state.ts, …
lib/never-kept.ts           cache policy and spreadsheet page size
lib/server/lists/plan.ts    SQL helpers, filters, counts and pagination

Target
lib/lists/                  definition.ts, filter-kinds.ts, query.ts, validation.ts, download.ts
lib/components/data-table/  list-columns.ts, server-table.svelte.ts, sheet-rows.ts, …
lib/server/lists/           plan.ts, predicates.ts, counts.ts, …
lib/never-kept.ts           cache decisions and decoding of remote requests
```

Start with the export protocol. Commit `c6f35dfe` touched all four files in this path. [500 rows](../../src/lib/never-kept.ts#L16) is how clients request spreadsheet pages, both caches recognize them and the server knows to [return the organization](../../src/lib/server/lists/plan.ts#L489). A reader trying to increase an ordinary page size would find a public numeric option. No current literal `pageSize: 500` for a normal list was found. Reserve the value explicitly in server-list definitions and name the download request and predicate. Keep the existing wire format for installed clients.

Then separate the filter types and validators from presentation (`list-definition.ts:394–480`), and the [download loop](../../src/lib/components/data-table/server-table.svelte.ts#L398) from live scrolling. In [buildPlan](../../src/lib/server/lists/plan.ts#L333), separate the creation of filter predicates, page ordering and counts. Keep both the computed-match queue and its cache scoped to a single plan. Keep one public `defineList` and `planList`. Migrate consumers in a dedicated change after the new owners exist. A temporary named re-export is enough.

### 5. Separate the work-check inputs from the saved answer

I reproduced a stale result in [work-check.ts:534–557](../../src/lib/orders/server/work-check.ts#L534) in isolation. I ran the checked-in rule and cache functions with synthetic facts, a fixed locale, a completed order and no model response. This exercise bypassed the database and UI.

| Same signed order, eight hours booked             | Returned verdict | Expected hours shown |
| ------------------------------------------------- | ---------------- | -------------------- |
| First check, two comparable jobs                  | `ok`             | Unknown              |
| Second check, three comparable jobs, same process | `ok`             | Unknown              |
| Fresh computation using the second check's facts  | `deviation`      | 3                    |

The code recalculates a [benchmark from comparable completed jobs](../../src/lib/orders/server/work-check.ts#L79) before consulting a process-local map. The map holds the entire previous answer, including benchmark, price details and advice. Its key contains the order ID, booked hours, note and finding counts, total price and locale. **Two comparable jobs can become three** while the checked order stays unchanged. That crosses the minimum sample threshold, but the prior answer can still win. The key also misses changes to text or cost breakdown at equal counts or totals.

Make this a separate fix with a regression test. Start by comparing the result before and after the third comparable job, in the same process, with external judgment stubbed. Build the response from current facts. If judgment needs caching, cache only that step, bounded and scoped to the tenant, locale and actual judgment input. [The adjacent triage code](../../src/lib/orders/server/triage.ts#L460) separates judgment from fresh decisions, but also caches a failed model call that resolves to `null`. Fix both before extracting shared request handling. No cross-tenant exposure was established.

Give the 595-line workflow a `server/work-check/` folder with facts and benchmark, deterministic rules, model judgment, and the final check. Follow-up creation is a separate command. Keep one entry for [the gated remote](../../src/lib/orders/detail/work-check.remote.ts#L10). Apply the same division to the 536-line triage file when it changes, keeping each workflow's fallback rules explicit.

### 6. Keep a single policy where one is valuable

| Current pressure                                                                                                                                           | Smaller units that retain the important boundary                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Activity subjects](../../src/lib/activity/subjects.ts#L213) · 507 lines, 38 changes in 1,000                                                              | Separate action sentences (51–112) and local subject families for orders (292–386) and equipment (247–291, 387–394). Assemble one literal-key catalogue for `LoggedType` and module merging. Eight smaller commits also changed [access rules](../../src/lib/server/access/core.ts#L87). Check coverage of each logged subject against those rules. Keep display and access decisions distinct.                                     |
| [Work records](../../src/lib/orders/server/work-record.ts#L79) · 504 lines, 23 changes                                                                     | Move print assembly (210–251) and site selection (253–323) into separate readers. Keep the audience policy, batch projection and public type together. Test that forbidden fields are **absent**, including the collector of a signature. Preserve the customer site filter in print and portal views.                                                                                                                              |
| [Service worker](../../src/service-worker/index.ts#L456) · 657 lines                                                                                       | Extract push handling (612–657), build asset lifecycle (456–495) and live stream handling (527–560). Share a type for the [sender's notification](../../src/lib/server/push/send.ts#L63) and worker via `protocol.ts`. Keep scope, invalidation and revalidation together. Keep the old-build retention rationale.                                                                                                                  |
| [Invoice writes](../../src/modules/invoices/server/invoices.ts#L33) · 484 lines and [credits](../../src/modules/invoices/server/credit-notes.ts#L36) · 472 | Both import [documents.ts](../../src/modules/invoices/server/documents.ts#L20), which reads both lookup functions into a module-level map. Credits also imports `invoiceSubject` from invoices. Move both lookups and subject constructors to lower-level document files. Put credit totals and balances below issuance and settlement. Then document editing can depend on lookups without depending on the commands that call it. |

The invoice example is a real circular import, with no demonstrated startup failure. The [table hook](../../src/lib/components/data-table/table.svelte.ts#L78) also registers [a component](../../src/lib/components/data-table/data-table.svelte#L55) that reads its context. That inversion is understandable because context is read during rendering. A blanket ban on cycles would flag this too. Prioritize cycles that pull whole unrelated workflows into a lookup or require delicate initialization.

### 7. Make the module boundary mean what it says

The 20 optional modules account for 831 production TS and Svelte files. Keep them intact. Their biggest organizational hazard is that an approved path can accumulate unrelated behavior.

[Checklists enhances condition](../../src/modules/checklists/module.ts#L16). The [module guard](../../src/tests/unit/modules/boundaries.spec.ts#L78) allows an enhancer to import types and `api/extensions.ts`. That file also [re-exports presentation and calculates scores](../../src/modules/condition/api/extensions.ts#L12). Three checklist views use those helpers. [The e2e test](../../src/modules/checklists/tests/e2e/checklists.work-orders.test.ts#L193) computes its expected display using those same helpers. It can catch wiring mistakes but cannot independently detect a bad score.

Add one independently specified grade and label to that test first. If synchronous preview is a stable requirement, explicitly allow a narrow browser-safe scoring contract for this enhancement and update the guard. If the intended rule is that only condition renders the score, use its existing contribution mechanism. Avoid opening every module's `api/` to enhancers.

## Other large files worth opening

These are follow-ups when the area changes. The first extraction is the one I would try. Keep the named invariants together.

| Location                                                                                                                                                                         | First useful split                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Time card](../../src/lib/orders/time/time-card.svelte#L71) · 346                                                                                                                | Extract the entry dialog (180 onward) from the table and row actions. Move minute calculations alongside `previewLabour`. Preserve the difference between an untouched return trip and explicitly clearing it.                                                                                                               |
| [Energy site](<../../src/modules/energy/routes/(app)/[site]/+page.svelte#L73>) · 376                                                                                             | Give open doors (100–102, 292–325) and KPI cards their own panels. Leave URL, clock and live refresh in the route. Readings end at the whole site's last timestamp even when the series shows selected zones. Split ranges from [figures.ts](../../src/modules/energy/server/figures.ts#L89) before moving its public types. |
| [Condition capture](../../src/modules/condition/server/conditions.ts#L300) · 626                                                                                                 | Extract checklist completion, then separate reading derivation from persistence. A rejected point can belong to multiple components. Track used photos explicitly and discard the others only after commit.                                                                                                                  |
| [Office](../../src/modules/checklists/assets/office-checklist.svelte#L206) and [field](../../src/modules/checklists/portal/field-checklist.svelte#L187) checklists · 313 and 310 | Put their common draft and save feedback in `checklists/fill/`. Keep the office and engineer point editors distinct. They differ in focus, remark visibility and extension slots.                                                                                                                                            |
| [Purchases](../../src/modules/purchasing/server/purchases.ts#L96) · 391                                                                                                          | Move reorder and annual sales reporting out of placement and receiving. Keep partial-receipt cancellation rules with the writer.                                                                                                                                                                                             |
| [Equipment timeline](../../src/lib/equipment/server/timeline.ts#L216) · 466                                                                                                      | Move the 199-line event reduction away from query and pagination. Name the photo grouping and accepted-then-planned rules. Keep the 120-second threshold and per-order history together.                                                                                                                                     |
| [Table scrolling](../../src/lib/components/data-table/scroll-position.svelte.ts#L48) and [column widths](../../src/lib/components/data-table/column-widths.svelte.ts#L222)       | These factories span 242 and 203 lines including closures. Extract DOM measurement and width sampling. Keep subscriptions, invalidation and cleanup with the state they own.                                                                                                                                                 |
| [QR scanner](../../src/routes/qr-scanner.svelte#L58) · 280                                                                                                                       | Separate camera acquisition, decoder fallback, frame loop and cleanup from navigation. Test a delayed decoder result after the scanner closes.                                                                                                                                                                               |
| [Mobile transport](../../src/mobile/transport.ts#L61) and [offline storage](../../src/mobile/offline.ts#L46)                                                                     | Split native streaming from remote retry/cache policy. Separate persisted answers from connectivity feedback. Preserve scope checks and cancellation.                                                                                                                                                                        |
| [Undo rows](../../src/lib/server/undo/rows.ts#L351) · 410                                                                                                                        | Separate schema discovery (42–99), capture (100–176), restoration (177–387) and retention. Keep parent-first restore order and the distinction between absent fields, defaults and explicit nulls.                                                                                                                           |
| [Wiki diagram](../../src/wiki/widgets/data-model/data-model.ts#L277) · 429                                                                                                       | Move table ownership into `widgets/model-parts.ts` so the module-links widget can ask `partOfModule` without importing the diagram layout.                                                                                                                                                                                   |
| [Seed scenarios](../../src/lib/server/db/seed/shltr/orders.ts#L434) · 805 and [condition seeds](../../src/modules/condition/server/seed.ts#L593) · 817                           | Split fixed scenarios from generation when they change. Keep deterministic ordering. These two files together changed once in the latest 300 commits.                                                                                                                                                                        |
| [Native backend](../../src-tauri/src/backend.rs#L136) · 650 and [extension generator](../../scripts/modules/extensions.ts#L175) · 527                                            | Separate native request policy from transport. Separate generator discovery, validation and rendering. Test generated record point names against [the runtime definitions](../../src/lib/extensions/define.ts#L257) without evaluating modules during generation.                                                            |

Leave [phone-frame.svelte](../../src/routes/phone-frame.svelte#L93) together for now. Of its 276 lines, 184 are scoped styles and only 34 are script. Likewise a declarative glossary can stay large. Tests deserve their own budget. Among 740 TS test and support files under `src`, 179 exceed 200 lines. Favor one behavior per case and separate scenario families in the largest [invoice](../../src/modules/invoices/tests/unit/server/invoices.spec.ts) and [condition](../../src/modules/condition/tests/unit/server/conditions.spec.ts) suites. Avoid forcing readers through shared setup solely to shrink the file.

## Refactoring order and checks

Follow the [consolidated plan](../plans/structure-and-readability.md) for the fixes, portal move, shared interface and cross-module extractions. Once the route work lands, these are three independent follow-ups. The file links above refer to the pre-move paths.

| Worktree    | Scope and stop point                                                                                                                                  | Proof and documentation                                                                                                                                                                                                          |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visit       | Finding 1. Change only the engineer visit page and new local overview and signed-work files. Keep remote paths and shared order components untouched. | Extend `portal.frame.test.ts`, `portal.live.test.ts` and `portal.unsigned.test.ts` where needed. Check retained edits, invalidated signatures, Back and direct section URLs. Document mounted sections in the mobile guide.      |
| Order steps | Finding 3, UI half only. Change `orders/form/order-steps.*` and its new sibling pieces. Leave order writes and portal navigation alone.               | `order-steps.spec.ts`, `planner.new-order.test.ts` and `orders.test.ts`. Cover missing fields, Back, late receipts and resumption. Document the single step rule in the orders guide.                                            |
| Lists       | Finding 4, reserved download size and named predicate only. Keep the current query and remote wire shape. No UI tree moves.                           | `list-definition.spec.ts`, `sheet.spec.ts`, `never-kept.spec.ts`, `server/lists/plan.spec.ts` and `lists.sheet.test.ts`. Cover freshness, organization switches and the reserved size. Document the protocol in the lists guide. |

Keep file moves mechanically separate from behavior changes. Update path guards and imports in the same commit as the corresponding move. Tackle the reserved download size before a broader list reorganization.

For implementation, each editing agent gets a linked worktree, `git worktreeinclude apply` and `pnpm install`. Run `pnpm run check`, `pnpm knip`, `pnpm test:fast`, targeted `pnpm exec vp test run <spec>` and the affected e2e files through `lockf -k /tmp/fieldworks-tests.lock pnpm exec vp test run --project e2e <file>` on macOS. Leave full suites to CI. For shell work include `shell-chrome.spec.ts`, `portal-headings.spec.ts`, `mobile-routes.spec.ts`, `mobile-remotes.spec.ts`, `planner.more.test.ts`, `notifications.test.ts`, `client.layout.test.ts` and a mobile build. Check the manifest diff for unrelated removals. Test the rebuilt app and web portals with the same server, including Back from a notification, direct entry, a module page, switching roles, printing on the web and restoring the previous tab.

### Keep the map accurate

- Replace the route exception list in [structure.md](../agents/structure.md#L4) and its AGENTS summary with the ownership rules above. Keep the existing domain guard. After the office move, guard against new sibling-group component imports. Keep compatibility remotes legal. Update [the shell guard's explicit paths](../../src/tests/unit/shell-chrome.spec.ts#L73). Retire the customer exception once the common shell is in use. Run the same navigation and heading assertions for each role.
- Replace the exhaustive lists of server barrels and loose files at [lines 37 and 65](../agents/structure.md#L37) with examples. Customers and engineers now have server barrels too. The server root has 16 TS files where the guide lists four.
- [modules.md](../agents/modules.md#L441) lists 12 modules as the set and later describes `orders.created` as future work. There are 20 modules. [The hook](../../src/lib/orders/extensions.ts#L233) already has an [automation consumer](../../src/modules/automations/server/index.ts#L30). Use the generated registry for the list and keep the guide for examples and contracts.
- Treat length as a review prompt. Protect behavior with the existing tests. The most useful new checks cover reserved list sizes, role changes, retained visit drafts, stale work checks and independently known scores.
