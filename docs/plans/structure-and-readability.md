# Fieldworks structure and readability plan

The starting point was local `develop` at `410205e9`. The six sections record the agreed implementation order. The [structure review](../reviews/2026-12-30-structure.md), [readability review](../reviews/2026-12-30-clarity.md) and [Opus review and addendum](../reviews/2026-12-30-opus-review.md#addendum-duplicated-structure-across-modules) supply the evidence. Paths in those reviews describe the starting tree.

**Keep the four core domains and the optional modules. Group all three portals under `src/routes/(mobile)/` so a reader can find them together.** Each portal composes the same `PhoneShell`. Each page renders the same `AppBar`. Keep `(app)` separate because its office pages also serve desktop users.

## Where the implementation lives

- [The mobile layout](<../../src/routes/(mobile)/+layout.svelte>) sets the viewport. Each role starts its own queries and passes controls and tabs to [PhoneShell](../../src/lib/shells/phone-shell.svelte). Pages render [AppBar](../../src/lib/shells/app-bar.svelte). The full-screen scanner has its own heading and Close button.
- [Order creation and editing](../../src/lib/orders/server/save-order.ts), [invoice records](../../src/modules/invoices/server/records.ts), [visit navigation](<../../src/routes/(mobile)/(engineer)/my/[number]/visit/navigation.ts>) and [draft resumption](../../src/lib/orders/form/draft-continuation.svelte.ts) each have a separate home. [Model judgments](../../src/lib/orders/server/judgements.ts) are reusable. The workflows still recalculate the facts for every request.
- [Customer columns](../../src/lib/customers/list/customer-column.ts), [row movement](../../src/lib/components/form/move-buttons.svelte), [authenticated requests](../../src/lib/server/auth/as-user.ts) and [spreadsheet paging](../../src/lib/list-download.ts) have shared implementations.
- The [mobile release guide](../agents/mobile.md#installed-apps-lag-behind-the-server) covers the coordinated API 2 rollout. The 535 previously recorded mobile exports include 75 moved paths, 69 of them by the portal move.

## 1. Fix the behavior first

Give each item its own regression test and change. The two cache fixes share code and should have one owner. The other fixes can proceed independently.

| Change                                                                                                                                                                                                                          | How to tell it works                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Retry failed model calls in [triage](../../src/lib/orders/server/triage.ts) and [work checks](../../src/lib/orders/server/work-check.ts). Both can turn a failure into a resolved fallback, so eviction on rejection misses it. | Stub a transient failure followed by success. First request gets the rules, second retries, third reuses the success. Keep the no-key path working.                                                |
| Build work checks from fresh facts. Cache only the model judgment, bounded and keyed by tenant, locale and actual model inputs.                                                                                                 | In one process, add the third comparable job, change a signature and replace a note without changing the note count. Verify each result against a fresh computation.                               |
| Use the shared signature pad and validator for transport proof of delivery.                                                                                                                                                     | A tap on an empty pad cannot enable submission. Check a real stroke, cancellation, clearing and malformed input.                                                                                   |
| Give the planner one toaster. The [root](../../src/routes/+layout.svelte) and [phone frame](../../src/lib/shells/phone-frame.svelte) previously mounted one each.                                                               | Trigger one notification in planner and one after navigating through More to the office. Each appears once in the correct place.                                                                   |
| Pair the web planner's recording start action with a persistent stop and review control.                                                                                                                                        | Start from the menu, navigate, stop and send or discard. Verify the control remains reachable.                                                                                                     |
| Add `alsoSearch` for the customer code in [credit notes](../../src/modules/invoices/list/credit-note-columns.ts).                                                                                                               | Extend the [list tests](../../src/modules/invoices/tests/unit/list/credit-notes-table.svelte.spec.ts) with name, code, name plus code and a nonmatching code. Keep grouping and exports unchanged. |
| Give the [condition move buttons](../../src/modules/condition/detail/component-row.svelte) accessible names that identify the component in English and Dutch.                                                                   | With two rows, locate each button by direction and item. Check first and last disabled states and which row moves. Include the number if names can repeat.                                         |

The customer search was reproduced in isolation with the current column definitions and [browser filter](../../src/lib/components/data-table/search-filter.ts). For Acme, `CUST-7142` and `Acme cust-7142` both matched invoices and missed credit notes. Both matched after supplying the invoice column's `alsoSearch` in memory. Confirm in the real table before closing the fix.

## 2. Make ownership easy to find

Rewrite the starter README around a first change. Link to the wiki's report-to-invoice and one-change walkthroughs, local setup, architecture and tests. Explain office versus planner, engineer versus customer, and the difference between a record and an activity subject.

Document the placement rule in `AGENTS.md` and `docs/agents/structure.md`. Start with the feature responsible for the behavior. Within it, keep files near their callers. A fourth companion prompts a review. Leave the dashboard cards together. Keep core-domain and optional-module routes `+`-only. Put reusable shell controls in `src/lib/shells/`, order cards in `src/lib/orders/ui/` and office navigation shared by planner and office in `src/routes/office/`. Move route dependencies out of shared components before moving them to `lib`.

## 3. Move the portals once, before release

```text
src/routes/
  (mobile)/
    +layout.svelte
    (engineer)/  +layout.svelte, my/…
    (customer)/  +layout.svelte, portal/…
    (planner)/   +layout.svelte, planner/…
  (app)/         +layout.svelte, …
src/lib/shells/
  phone-shell.svelte, phone-frame.svelte, app-bar.svelte, tab-bar.svelte
  engineer/      formerly lib/portal
  customer/      formerly lib/client
```

1. **Prepare the guards.** Teach [page ownership](../../src/lib/auth/shells.ts) and [module server guards](../../src/lib/server/modules/hooks.ts) to recognize the nested groups. Exercise real generated IDs, including condition photos. Planner remains office-only. Keep the office's engineer preview, deny it customer pages, and verify engineer and customer direct links, redirects, QR entry, disabled modules and tenant isolation. The shared parent makes no access decisions.
2. **Change the paths together.** Rename `(field)` directly to `(mobile)/(engineer)`. Move customer and planner alongside it. Mirror the leading groups in module route sources. Update [module discovery and generated links](../../scripts/modules/routes.ts), typed links, navigation skeletons, error handling, root toaster exclusions, [mobile bundling](../../scripts/mobile-routes.ts), fixtures and path guards. Keep `/my`, `/portal`, `/planner` and module URLs stable. Run route generation and check a representative link per audience.
3. **Use audience names consistently.** Rename internal module `portal/` and `client/` folders and audience-specific manifest keys and gates to engineer and customer terminology. Preserve specialized permissions such as drivers, stored names, message keys and public URLs. Keep mechanical renames separate from behavioral edits.
4. **Coordinate one release.** Moving the three route trees affects 41 [manifest entries](../../src/mobile/remotes.json). Renaming module audience folders affects another 28 at this commit. Compare old and new exports one for one, remove only superseded entries and preserve unrelated ones. The build only adds entries. Rebuild the sole developer installation with the matching server. Keep the compatibility policy for future distributed builds.

## 4. Share the interface

| Owner                     | Responsibility                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `(mobile)/+layout.svelte` | Start with the portal viewport and safe-area declaration previously in [PhoneFrame](../../src/lib/shells/phone-frame.svelte). Move it once. Render the child layout directly. The shared [tenant order-type setup](../../src/lib/shells/tenant-order-types.ts) is another candidate if role queries still start in parallel and labels refresh after switching organizations. |
| Role `+layout.svelte`     | Own the scoped feed, long-lived notification subscription and role services. Supply tabs, menu controls and any banner to the shared UI. The planner owns the office check, drafts and Undo. The engineer owns the offline note queue.                                                                                                                                        |
| `PhoneShell`              | Own the frame, spacing, scroll container, loading skeleton, overlay and toast placement, print layout and position of the shared `TabBar`. Accept role content directly.                                                                                                                                                                                                      |
| Page and `AppBar`         | Each page supplies its title, optional subtitle, Back fallback and actions. One shared component renders them with the role controls. Keep one accessible heading, consistent menus and a usable browser link on first render. Module pages can import it from `lib`.                                                                                                         |

Use the same navigation conventions across all three. In the installed app, Back returns to the previous in-app entry when available and falls back to the explicit parent on direct entry. Keep the office's desktop layout and reuse the header presentation and planner tabs under More. Preserve print sheets in browsers and omit print controls in Tauri.

Retire the customer exception in [the shell guard](../../src/tests/unit/shell-chrome.spec.ts). Test all roles on the web and in a rebuilt app. Cover a notification versus a direct link, a scanned unit, module pages, scrolling with Back visible, switching roles, planner → More → office, browser printing and exactly one heading and toaster. Verify that changing pages does not restart the live subscription.

## 5. Split workflows at decisions a reader can name

After the route move, the following changes can be reviewed separately. Keep changes to the same files in sequence.

- **Orders and invoices.** Move `saveOrder` as a whole before separating create and edit. Keep the transaction, hooks, activity, photos and receipt in visible order. Give `issueInvoice` named checks and move invoice and credit-note readers and subjects to `records.ts` to break the import cycle. Cover customer changes, stale drafts, prices, replay, rollbacks and Undo.
- **Visit and wizard.** Extract signed facts and visit actions. Keep edits mounted when switching sections. Give each wizard step one missing-field rule, then extract the draft list and planning markup. Keep draft state, late receipts and navigation together. Test resumption, Back, signature invalidation and unrelated refreshes.
- **Model calls.** After the cache regressions pass, share the Claude request and response handling between triage and work checks. Keep each workflow's prompt, input, business rules and fallback visible. Run with stubbed success, failure and malformed responses.
- **Readability.** Use the [recipe examples](../reviews/2026-12-30-clarity.md#4-an-order-save-that-reads-in-order) and the [Opus examples](../reviews/2026-12-30-opus-review.md#5-central-writes-dont-yet-read-like-the-best-code-here). Give a one-line helper a name when it explains a decision. A short comment can explain why order matters. Review components around 200 lines, script sections around 100, TypeScript around 150 and functions around 40–60. These are reading cues, never CI limits.

## 6. Share the parts that keep drifting

- **Customer column, after the shared Claude call.** Add a typed `customerColumn` in the customers domain, exposed through its public interface. Start with invoices and credit notes, then contracts, orders, equipment, condition, maintenance and quotations. Share the name accessor, code grouping, spreadsheet code, card placement and browser `alsoSearch`. Keep labels and cell presentation configurable so contracts can retain plain text and condition can omit the displayed code. Verify browser and server search separately, plus links, grouping, cards and exports. Keep server search in its query.
- **Move controls, next time a row changes.** Use the condition label fix as the first opportunity for a separate follow-up. Extract `MoveButtons` across equipment categories, automation statuses, checklist points, checklist groups and condition components. Pass the typed forms, hidden fields, first and last states and both accessible labels. Support group and template fields as well as IDs. Keep `reorder()` on the server. Check pending states, failures and keyboard use.
- **Authentication wrapper, next time invitations change.** Share just the request headers and better-auth error translation in `asUser()` for [customer contacts](../../src/lib/customers/detail/portal-access.remote.ts) and [members](<../../src/routes/(app)/settings/members/members.remote.ts>). Preserve the caller's fallback message, unexpected errors, permission checks and separate invitation flows.
- **List contract.** Name and test the reserved spreadsheet download size first. Defer a broad relocation of `list-definition.ts` until its next substantive change.

Leave independent row menus, category and status rules, site summaries, site removal and notification logic, and the thin permission-specific document remotes alone. Revisit the two order charts if a third appears. Similarity alone is weak evidence for sharing. The missing search behavior and repeated button fixes are stronger evidence.

## Delivery checks

The fixes and README can proceed in parallel. Land changes to affected files before moving them. Use separate worktrees for parallel edits and the [repository checks](../../AGENTS.md#before-committing) for implementation. For the route move include `shells.spec.ts`, module `hooks.spec.ts`, `scripts/modules/routes.spec.ts`, `mobile-routes.spec.ts`, `mobile-remotes.spec.ts` and a mobile build. For the shared UI add `shell-chrome.spec.ts`, `portal-headings.spec.ts` and the affected portal, notification and planner e2e tests. Update the agent guides and affected wiki pages with each change.
