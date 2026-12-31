# Wishes

The backlog: features someone asked for or a plan proposed, and that aren't built. It was put together on
31 December 2026 from plans that were otherwise finished and are now removed. Each section names the file its
wishes come from; the full text is in git history before that date.

Nothing here is decided or scheduled. Take an item out once it's built. A wish that needs more than a few lines
gets a plan of its own, linked from [the index](README.md).

These subjects keep their wishes in their own file:

| Subject                                                           | File                                                                                |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Undo, redo, edit locks, changes that wait before others see them  | [undo.md](undo.md#still-wished-for)                                                 |
| The phone app: working offline, larger text, the planner's queue  | [mobile-ux.md](mobile-ux.md)                                                        |
| How pages look, the "needs attention today" dashboard, onboarding | [ui-consistency.md](ui-consistency.md)                                              |
| Repair history, asking the manual, voice notes                    | [field-assistance-ideas.md](field-assistance-ideas.md)                              |
| Orders from email                                                 | [email-to-order.md](email-to-order.md)                                              |
| An engineer asks for a site's on-site details                     | [permissions.md](permissions.md#later-an-engineer-asks-for-a-sites-on-site-details) |
| What My24Service has and Fieldworks doesn't                       | [parity.md](my24service/parity.md#not-there-yet)                                    |
| Roles per module, the engineer portal as a module, the inspector  | [module-dependencies.md](module-dependencies.md)                                    |
| Questions for SHLTR                                               | [shltr-domain.md](shltr-domain.md#5-open-questions-for-the-client)                  |
| Bugs and choices from the architecture review                     | [architecture-recommendation.md](architecture-recommendation.md)                    |

## Tables and lists

From `table-wishes.md`, `table-improvements.md` and `table-query.md`. Already built from these: a row's menu with
the bulk actions, clicking a value to filter, scrolling instead of pages, and the Excel download.

- **Edit more fields in the table itself.** An order's and an engineer's status can be changed in their cell.
  Other fields that change during a record's life could follow. Probably not an order's type or an engineer's
  specialty, which rarely change.
- **Optimistic updates everywhere it helps**: the table shows a change before the server answers. Remote functions
  have a way to do this. The other idea was to try TanStack DB in a separate worktree and see how it feels.
- **Lists that aren't on the shared table yet**: shop orders, the product catalogue, checklist templates and the
  developers' pages. They miss search, saved views and the cards on a phone.
- **Module columns in more lists.** Some lists take columns from modules. Still missing: grouping by a module's
  column, and a module filter that has no column.

## Search

From `multi-word-search.md` and the global search (December 2026).

- **"New quotation" and "New purchase order" in the global search.** They're made in a dialog, not on a page, so the
  search can't open them.
- **A search index**, if the global search gets slow with a large customer.
- **Several words in any order** in the parts shop's own search in the portal, as the lists already have.
- **Finding a name without its accents** ("Cafe" for "Café"), sorting by how well something matches, and quoted
  phrases.

## Links and previews

From `hover-cards.md`.

- Previews for the modules' records, such as an invoice or a contract. Orders, customers, units and engineers have
  them.
- Modules' own fields on the existing previews.
- Previews in the portals.

## Notifications

From `notifications.md`. Web push and push to the iPhone app are built.

- Choose per person which kinds of notification to get.
- Dismiss one notification.
- Mark one as unread.

## Maintenance plans

From `maintenance-plans.md` and its implementation plan.

- Maintenance by running hours, not only by date.
- A plan template per equipment category.
- Planning the orders a maintenance plan makes: a day and an engineer, not only the order.
- The daily run and its mail in the organization's own language and time zone.
- The reminder also when someone presses "Create orders" by hand, not only from the daily run.

## The customer portal and SHLTR

From `shltr-demo-todo.md`, `shltr-deviations.md` and `parts-shop.md`. The numbers are the deviations' own.

**Planning**

- Put expired inspections first in the planning's list of work (#54).
- Propose the site's preferred day and time slot when planning a visit (#55).
- Reserve the part when a critical component's order is made automatically, and let "Planned" mean that an engineer
  and the parts are there (§1.3).
- Tasks with a due date, apart from orders (#38).

**Dashboard and customer page**

- "Go quickly to": the shop's stock, the last opened customer, what's due today (#37, #86).
- The number of active customers (#27).
- A chart of a customer's orders by type (#81).
- Facts about a building: floor area, parking spaces, workplaces (#82), and a photo with its address (#76).

**Docks and energy**

- The real connection to Salvo's docks (#151) and to P1 energy meters (#177). Both work with a simulation now and
  need the client's technical details. The door events of the two could then share one stream.
- A customer's own docks in the portal, read-only (#173). Energy has this.
- A planned time slot for a free dock (#160).
- Turn several energy alerts into one order (#195).

**Partner programme and shop**

- A product name per organization for the app and its portal, such as "SHLTR Connect" (§1.4).
- The brochure's own 15 conditions, word for word and editable per year (§1.7).
- Warn on a cash bonus while the partner has overdue invoices, and correct a closed year when something is returned
  later (#247).
- A worked example on the partner's page (#236).
- Shop prices per customer, delivery details, and handling "on request" (#224).
- Pay a shop order partly on invoice, and order products that can't be paid with credit (#222).
- Delete a material that's in a shop order. It's refused now.

**Other**

- One library of all documents, by kind (technical or facility), with completed work orders and inspection reports filed
  by themselves, and the customer's own ones in the portal (#9, #83). Orders, units and locations hold documents now.
- Print the history of one unit (#144).
- An assistant that helps with breakdowns and questions about the app (#11). "Focus AI", a sales tool in the mockup, was
  left out on purpose (#10).
- A second SHLTR theme after its brochure: night blue, white and mint (§1.8). Lagoon stays.

## Orders

From `order-lifecycle.md`.

- The edit page and the bulk actions ask whether an order may be edited in two different ways. Let both use the same
  rule (`mayEditOrder`).

## For developers

From `error-handling.md`, `feature-folders-and-plugins.md`, `hover-cards.md`, the October code quality review and the
architecture review of the same month. Users don't notice these.

- Readable stack traces for errors in the browser. They show the built code now.
- More places where a module can add something: buttons on an order, cards on the settings page, row actions.
- Translate SvelteKit's own validation errors. A tampered or outdated form gets an English "Bad Request"
  (`handleValidationError` in `src/hooks.server.ts`).
- Check the limits of a site's contact name and access notes against the data from My24Service.
- Clearer names: `portal_` and `client_` messages for the engineer's and the customer's portal, `partners_` for the
  partner programme, `shop_` for the parts shop, and one spelling for the stored activity subject types (this last one
  needs a migration).
- Measure the previews and the browser's cache of answers on staging.
