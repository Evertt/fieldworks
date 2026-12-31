# One look for the whole app

What's still to do to make every page look like one product, with the decisions and the rules for new pages. It started
with a review of every page in October 2026, as the SHLTR planner, engineer and customer, and the
[UX discovery](../ux-discovery/2026-10-23-fieldworks-discovery.md) (an interview with a role-played product owner). Status
checked on 31 December.

**Built, and no longer described here:** the search and the user menu, the forms, the week schedule, the phone navigation,
the detail pages, lists as cards on phones, counts in the filters with removable pills, the error page, and Lagoon's
contrast and neutral `secondary`. The full review and plan are in git history before 31 December 2026.

## Opinions from Evert

From 23 October 2026. They go before the review and the discovery.

1. **Lagoon stays.** The teal may be the mockup's default, but the client really seemed to like it. **Every UI change is made
   with Lagoon in mind.** A theme from SHLTR's own brand may be made next to it, to show the client. It doesn't replace it.
2. **Strong visuals are wanted.** The banners may be "demo only", but the visual they give is desirable. Pages should be more
   appealing than bland tables: keep a hero on dashboard landings, or find another way.
3. **Beginners need explanation.** The explainer texts may have been pitch material, but new tenants would like an interface
   that explains each feature, maybe with a guided tour.

## Decisions

- **A. Hero banners: open.** The discovery said none, and Evert's second opinion reopened it. Don't delete `PageBanner` and
  `HeroBanner` before it's decided.
- **B. The coloured bar before card titles goes.** Colour is for status and action only.
- **C. Lists on phones are cards.** First meant for the engineer and the customer only; the office got them too in December.
- **D. Explanations leave the working pages** and become onboarding for new tenants, not nothing.
- **The pattern follows the kind of page, not the mockup.** The differences came from there: each mockup page brought its own
  composition, so equipment, docks, components and energy look like four apps.
- **Density follows the audience.** The office is dense and calm, the engineer gets one thing per screen with big targets,
  and the customer portal is spacious and the most branded.
- **The `/equipment` band goes, and isn't used on other lists.** It takes about 170 px, 400 px on a phone, before the search
  box, and its chips repeat the Category filter.
- **The chart colours stay.** They follow the statuses. The docks and energy drawings stay too, as one-offs on their own
  pages: they're the only real personality.

## The rules for every page

Each rule names the component that carries it. The parts that don't exist yet are in [what's left](#whats-left). Add a
guard spec with each step where that's possible, so the drift can't come back.

| Concern         | The one way                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page title      | `PageHeader`, everywhere (office, portals, modules), with badges such as "live" in its badges slot. It gains a `count`, a muted "514" beside the title.                                                                                                                                                                                                                                                                               |
| Overview hero   | **Open (decision A).** Keep one hero on dashboard landings, or find other strong visuals inside the system. A list never gets one.                                                                                                                                                                                                                                                                                                    |
| Dashboard       | The planner's **"needs attention today"** view (job P1 in the discovery): orders to accept, critical units (condition below 40% or inspection expired), inspections and contract visits due, overdue on top; each row leads to planning it. It keeps its place (filters and scroll) through interruptions. A few `StatTile`s at most, as counts of those lists. Partner bonus, wallet and revenue widgets leave the office dashboard. |
| List            | `ListLayout`: search, Filter (facets with counts), Saved views, View, the "…" row menu. Active filters show as pills under the toolbar. Optionally one summary row (`ListSummary`, `StatTile`s that set a filter) where the numbers mean more than a row count (condition's health, maintenance's due), at most once per page. No chip rows. A time scope (maintenance's period) is allowed as a toolbar slot.                        |
| List on phones  | Cards, in the office too since December. Every list uses the shared table, which does this by itself.                                                                                                                                                                                                                                                                                                                                 |
| Status          | `EnumBadge` with tone and icon for states. The normal state is shown muted (text or a grey dot), not coloured. Categories (level, segment, type) are outline or plain text. Sentence case and one word per state. Inline edit shows a chevron on hover only.                                                                                                                                                                          |
| Badge variants  | Lagoon's `secondary` is neutral grey, not info. Partner levels become a `level` tone set in sentence case. Metal colours stay inside it.                                                                                                                                                                                                                                                                                              |
| Colour          | Status colours only for status. The primary colour for progress and **the one primary action per page** (and focus, links, a selected chip), with enough contrast. No large coloured surfaces outside a hero, and no coloured tile icons. The customer portal carries the brand most strongly.                                                                                                                                        |
| Section cards   | The header band for cards with a list or table; small blocks are content-only cards. Card titles are 14/600 in every structure. **No coloured title bar (decision B).**                                                                                                                                                                                                                                                               |
| KPI tile        | `StatTile` with two layouts: `stacked` (dashboard, detail pages, portals) and `inline`. The tone is a semantic token. `KpiTile`, the row layout and section-cards-as-tiles go. Colour only where the number signals something.                                                                                                                                                                                                        |
| Type and radius | h1 24/600; subtitle 14 muted, `max-w-prose`; card title 14/600; body 14; meta 12; **nothing under 12** outside illustrations. Radius 8 for containers, 8 for controls, 4 for badges, full for chips and avatars.                                                                                                                                                                                                                      |
| Width           | Office lists and details: full width. Forms and settings: one width (`max-w-4xl`) for the **whole page, header included**. Documents (invoice, work order, report): one `DocumentSheet`.                                                                                                                                                                                                                                              |
| Detail page     | `RecordPage` with columns (equipment keeps masonry). Actions: secondary outline; destructive (Delete, Cancel, Void) always red-tinted; primary last; more than 3 go into a "…" menu. Related lists capped at 10 with "View all" to the filtered list. On phones the first side card (the facts) comes first.                                                                                                                          |
| Scrolling       | Scrollable areas show they scroll: a thin scrollbar in the sidebar, an edge fade on tables. Toolbars and header actions wrap instead of overflowing. Only one toolbar menu is open at a time. Layouts beside the sidebar respond to the content's width (container queries), not the window's.                                                                                                                                        |
| Form            | `RecordForm`: every field white with a visible border (the grey fill only as hover); hints don't break the grid; an empty dependent section says what unlocks it; sticky action bar when taller than the viewport. The invoice's inline forms become one `InlineFormCard`.                                                                                                                                                            |
| Settings        | `ModuleSettingsPage` for every module (add a "sections/table" slot), with one read-only notice shown only to viewers who can't edit. The link to it is always a header action; its title follows one pattern ("Settings: Invoicing"); no breadcrumb repeats the title.                                                                                                                                                                |
| Empty           | One `EmptyState` (icon, title, sentence, action) with a `compact` size for inside cards.                                                                                                                                                                                                                                                                                                                                              |
| Wallet          | One `WalletSummary` (compact and full); no navy panel, or navy exactly once.                                                                                                                                                                                                                                                                                                                                                          |
| Errors          | One error page inside the shell when signed in, with a real title and one way back.                                                                                                                                                                                                                                                                                                                                                   |

## What's left

**Seen in the code on 31 December**

1. **One header.** `PageHeader` gets a `count` beside the title. `ToolbarBand` goes from equipment, the
   schedule and the map, and `CategoryChips` with it. The schedule's period and view switch move to a neutral toolbar. The
   energy report and the dashboard still write their own `<h1>`. A guard spec refuses a new one. `PageBanner` (checklists,
   docks, components, the partner portal) and energy's `HeroBanner` wait for decision A.
2. **Lists.** Shop orders, the product catalogue, checklist templates, energy's alerts, the partner programme's years and the
   activity page move onto `ListLayout`. They have no sorting, columns or saved views now, and stay tables on a phone.
   `FilterChips` goes from lists, where the Filter menu does the same.
3. **Shared parts.** `EmptyState`, `ListSummary` (tiles that set a filter, for components and maintenance), `DocumentSheet`
   (invoice, work order, energy report), `WalletSummary` instead of `DarkPanel`, and `StatTile` instead of energy's `KpiTile`
   and the partner programme's `KeyFigure`.
4. **Card titles** in Lagoon lose the coloured bar (decision B).
5. **Settings.** Checklists, the parts shop and the partner programme move onto `ModuleSettingsPage`.
6. **The sidebar shows that it scrolls.** `sidebar-content.svelte` hides its scrollbar, so on a laptop a planner may not see
   that there are more modules.
7. **Detail pages by the width of their content.** `RecordPage` picks its columns by the window (`lg:grid-cols-3`), so beside
   the open sidebar the side column gets too narrow. Container queries solve it.
8. **Text under 12 px** is still used in about thirty places.

**From October, not checked again. Look at the page first**

- **Statuses:** the normal state is coloured on every row, partner levels are in capitals, condition shows one fact as a
  badge, a dot and a bar, and "Nominal" and "Normal" both name one state.
- **Long pages:** the related lists on materials, engineers and contracts have no "View all" after ten. Docks, energy and the
  schedule's backlog are very long, and energy repeats its alerts.
- **Names and places:** page titles that don't match the menu ("Components per customer"), the link to a module's settings in
  three places, and a sidebar whose "Records" and "Modules" both hold modules.
- **Actions:** Delete is red, but Cancel on a shop order and Delete on a location are neutral.
- **Colours outside the theme** in the drawings, charts and wallet (`state-colours.spec.ts` has the list of exceptions).
- **Native date fields** ignore the app's language, and the invoice page has three forms of its own.
- **The customer portal's home** puts reading first (units, documents, the schedule), because that's what customers use it
  for.
- **Bugs:** a shop order "placed at 00:00 by someone"; the portal's home and its Orders tab count open orders differently;
  "select all" on orders takes only the first 100; energy's index shows 0 kW for a site with live data.

## Bigger pieces

- **The dashboard as "needs attention today".** One list across all customers: to accept, critical, due, waiting for a part,
  with overdue on top. The planner accepts, assigns and reserves from the row, and the list keeps its place when they're
  interrupted. A few equal tiles count and filter it. The partner bonus, wallet, revenue and charts move to their modules.
  Try two or three designs against journey (a) in the discovery before building.
- **Onboarding.** A first explanation per module, a "How it works" panel that can be closed, or a guided tour. The explainer
  cards on docks are the start of its content.
- **A SHLTR theme to compare with Lagoon**, from the brand's night blue, white and mint. Ask the client for the brochure's
  exact colours and typeface.

## Keep

- Lagoon's base: a grey page, white cards with a hairline, tinted square status badges.
- `WorkCard`, the best list item in the product, the urgency cards, the shop's sticky cart and the equipment timeline.
- Materials' "Low" and "Out of stock" badges, which show a state only when it's abnormal. That's the rule for all statuses.
- Condition's tiles as filters, and the dashboard's stacked tile.

**For the next review:** look at 1024, 1280 and 1440 px, in Dutch as well as English. A narrow window and longer words show
problems that 1440 px in English hides. How Lagoon copies the mockup is in [shltr-style.md](shltr-style.md).
