# What My24Service does, and where Fieldworks does it

The state on 24 December 2026, by what people do rather than by model. The data's side is in the
[schema map](schema-map.md), and moving a tenant over in [import.md](import.md).

## Covered

| In My24Service                                                 | In Fieldworks                                                                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `shltr` app: report a malfunction on equipment, follow orders  | The app's customer portal: report (also from a unit's QR code), follow, bell and mail             |
| `my24` app: assigned orders, start, end, work order, signature | The same app's engineer portal: on my way, start, both signatures, the work order by mail         |
| Accepting and rejecting customers' orders                      | "Awaiting acceptance", with planning in the same step                                             |
| Order activity: work, travel, distance, extra work, correction | Time on the order, per engineer and visit                                                         |
| Several engineers on an order                                  | Colleagues on an order                                                                            |
| Materials on an order, from a stock location                   | Materials with their place; an engineer's own van first                                           |
| Orders between partner companies                               | The Partners module: request, accept, result back                                                 |
| Statuscodes with their actions (mail, status, alert)           | The Automations module: own statuses and what follows from them                                   |
| Order documents, references, contacts, remarks, time window    | On the order; documents private or visible to the customer                                        |
| Orders made by an engineer                                     | Follow-up work from a job or a scanned unit, planned by themselves where the order type allows it |
| Checklists on equipment                                        | The Checklists and Condition modules                                                              |
| Quotations with a signature                                    | The Quotations module, with versions and optional lines                                           |
| Work hours, projects, leave, sick leave, contract hours        | The Workforce module                                                                              |
| Maintenance contracts                                          | The Contracts and Maintenance modules                                                             |
| Suppliers and purchase orders                                  | The Purchasing module: what's low, order by mail, receive in parts                                |
| Planner's and sales' screens in the `my24` app                 | The planner's pages in the app                                                                    |
| Invoices                                                       | The Invoicing module                                                                              |
| Branches and customers, equipment, locations                   | Customers with sites, locations and units; a contact sees all sites or some                       |

## Different on purpose

- One app for customers and engineers. Who signs in decides what opens.
- Planners and sales have a small set of pages on the phone: accept, plan, today's work, customers.
  Everything else is in the browser.
- An order's status is a fixed set that the app understands (scheduled, on the way, in progress, …).
  A tenant's own statuses come beside it, so renaming one never breaks the workflow.
- A mailed work order is a link that needs portal access, not a PDF with signatures anyone can forward.

## Not there yet

| Missing                                                             | How much it matters                                                                     |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Push notifications on the phone                                     | High for engineers. Needs a paid Apple developer team. Until then: the bell and mail    |
| Android                                                             | High if anyone uses it. The app is built with Tauri, which has it; nothing is tried yet |
| Working without a connection                                        | Pages opened before can be read; changes need a connection                              |
| Reservations at a supplier, purchase order as a PDF                 | Low. Suppliers, purchase orders by mail and receiving them are there                    |
| Text messages from an automation                                    | Medium. Needs a provider. Mail and office alerts are there                              |
| Partners: order lines, more than one partner per order, photos back | Medium. Description, planning, status and result do go across                           |
| Trips with several stops for a crew, student workers                | Only for tenants that use them                                                          |
| Chat between colleagues, and engineers' live position               | Low, and the second is a privacy choice first                                           |
| Teamleader, BIM and the web shop's links                            | Only for tenants that use them. The Parts shop is there                                 |
