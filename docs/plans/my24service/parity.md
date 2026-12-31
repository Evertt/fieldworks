# What My24Service does, and where Fieldworks does it

The state on 26 December 2026 (push notifications: 31 December), by what people do rather than by model. The data's side is in the
[schema map](schema-map.md), and moving a tenant over in [import.md](import.md).

## Covered

| In My24Service                                                 | In Fieldworks                                                                                                                                                                            |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shltr` app: report a malfunction on equipment, follow orders  | The app's customer portal: report (also from a unit's QR code), follow, bell and mail                                                                                                    |
| `my24` app: assigned orders, start, end, work order, signature | The same app's engineer portal: on my way, start, both signatures (or why the customer didn't sign), the work order by mail as a PDF                                                     |
| Accepting and rejecting customers' orders                      | "Awaiting acceptance", with planning in the same step                                                                                                                                    |
| Order activity: work, travel, distance, extra work, correction | Time on the order, per engineer and visit                                                                                                                                                |
| Several engineers on an order                                  | Colleagues on an order                                                                                                                                                                   |
| Materials on an order, from a stock location                   | Materials with their place and the engineer's own van first                                                                                                                              |
| Orders between partner companies                               | Separate assignments to multiple partners, progress, hours, results, materials used and selected photo copies. Prices and stock stay separate.                                           |
| An engineer’s daily stops                                      | Schedule orders the stops per engineer. My work points to the next stop.                                                                                                                 |
| Dispatch suggestions                                           | Checks approved absences, primary and colleague bookings and work windows on each proposal.                                                                                              |
| Office and engineer chat                                       | Private live thread per order with bell alerts for the office and assigned engineers.                                                                                                    |
| Offline notes                                                  | The installed engineer app queues order notes and retries in the foreground with duplicate protection.                                                                                   |
| Exports to Excel (hours, stock, customers)                     | Every list downloads what it shows as an Excel file, from its View menu.                                                                                                                 |
| Password reset and account                                     | A single-use mailed link resets the password and signs out all sessions. Each role can change their own name and password.                                                               |
| Organizations                                                  | Installation developers create an organization and invite its first owner. Resend replaces a pending link before anyone joins.                                                           |
| Order statistics                                               | Office totals by local creation year, month, type, customer and lead engineer, including hours and median completion days.                                                               |
| Material sales                                                 | Purchasing shows usage and turnover by local completion year, with estimated margin where the current purchase cost is known.                                                            |
| Visit calendars                                                | Customers see scheduled visits at permitted sites. Planners see the tenant’s appointments. Both can select a day on the month grid.                                                      |
| Buildings and locations                                        | Named places at sites, optional building, documents, unit list and printable QR for portal access and fault reports. My24's own labels stay good (`old_qr_code`). Free text still works. |
| Annual budget                                                  | Office forecasts per customer and company from contract months, other maintenance, replacements and work. Managers set independent limits.                                               |
| Jobs over several days, an engineer per day                    | A job is on the board and in **My work** on each of its days; the office chooses which of them each engineer works                                                                       |
| Trips                                                          | The Trips module: a round of visits with a crew that signs up                                                                                                                            |
| Account managers                                               | Chosen per customer, with **My customers** in the office and the planner\'s app                                                                                                          |
| Android app                                                    | The same app, `pnpm mobile:android`                                                                                                                                                      |
| Purchase history import                                        | Suppliers, material supplier and cost, orders, lines and received quantities. Opening stock already includes receipts.                                                                   |
| Statuscodes with their actions (mail, status, alert)           | The Automations module: own statuses and what follows from them                                                                                                                          |
| Order documents, references, contacts, remarks, time window    | On the order; documents private or visible to the customer                                                                                                                               |
| Orders made by an engineer                                     | Follow-up work from a job or a scanned unit, planned by themselves where the order type allows it                                                                                        |
| Checklists on equipment                                        | The Checklists and Condition modules                                                                                                                                                     |
| Quotations with a signature                                    | The Quotations module, with versions and optional lines                                                                                                                                  |
| Work hours, projects, leave, sick leave, contract hours        | The Workforce module                                                                                                                                                                     |
| Maintenance contracts                                          | The Contracts and Maintenance modules                                                                                                                                                    |
| Suppliers and purchase orders                                  | The Purchasing module: what's low, order by mail, receive in parts                                                                                                                       |
| Planner's and sales' screens in the `my24` app                 | The planner's pages in the app                                                                                                                                                           |
| Invoices                                                       | The Invoicing module, including a mailed portal link                                                                                                                                     |
| Branches and customers, equipment, locations                   | Customers with sites, locations and units; a contact sees all sites or some                                                                                                              |
| Earlier orders of a customer, for the engineer                 | **Earlier work here** on their order: colleagues' done orders too, without prices                                                                                                        |
| Materials typed in by hand, outside the catalogue              | Parts outside the catalogue, which the office prices before invoicing. The importer still keeps old ones as a note.                                                                      |
| Filtering orders by statuscode                                 | A column and a filter **Own status** in the orders list                                                                                                                                  |
| A map with the engineers' last locations                       | The Map module: the day's visits too. Engineers choose to share their location when they open their work, and it's kept for a day                                                        |

## Different on purpose

- One app for customers and engineers. Who signs in decides what opens.
- Planners and sales have a small set of pages on the phone: accept, plan, today's work, customers.
  Everything else is in the browser.
- An order's status is a fixed set that the app understands (scheduled, on the way, in progress, …).
  A tenant's own statuses come beside it, so renaming one never breaks the workflow.

## Not there yet

| Missing                                  | How much it matters                                                                                                                                                                    |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Push notifications in production         | They work on iPhone from staging since 31 December. Production doesn't have Apple's key yet, and Android has none                                                                      |
| Looking up addresses for the map         | The map uses coordinates that My24Service had, and a planner places the other pins by hand. An automatic lookup would send customers' addresses to a geocoder, or needs one of our own |
| Android on a phone                       | The app runs in the emulator: sign-in, the portals, scanning, navigation. Not tried on a real phone, and there is no signed release                                                    |
| Offline edits beyond notes               | My24's own app has none at all. Time entries and photos need a connection; [offline.md](offline.md) says what they'd take, and a real phone to try it on.                              |
| Reservations at a supplier               | Low: 44 in 3 tenants, ever. Purchase orders by mail, as PDF, and receiving them are there                                                                                              |
| Text messages from an automation         | Medium. Needs a provider. Mail and office alerts are there                                                                                                                             |
| Partner billing lines                    | Shared materials are informational. No price or invoice synchronization.                                                                                                               |
| Student roles, own trip statuses         | Low: one tenant has students (13). A trip has a crew that signs up. There is no separate student workflow, and its statuses are fixed                                                  |
| Sales limited to their own customers     | Low: of the 10 sales users in the live data, one tenant links 2 customers to one. **My customers** filters, but doesn't restrict.                                                      |
| Finalized invoices in the migration      | Only draft invoices come over; the rest needs its payment history reconciled                                                                                                           |
| General staff chat                       | Chat is tied to orders.                                                                                                                                                                |
| Teamleader, BIM and the web shop's links | Only for tenants that use them. The Parts shop is there                                                                                                                                |
