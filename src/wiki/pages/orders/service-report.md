---
title: The service report
summary: The signed work order a customer keeps of a finished job. Who gets the PDF and who gets a portal link?
section: orders
order: 5
status: built
covers: []
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

When a job is done, the customer expects something they can keep: what was done, by whom, and
both signatures. In the Dutch trade it is the **werkbon**; here it is the **work order**, and it
doubles as the service report. Every completed order has one as a PDF.

## The PDF

The engineer chooses at completion who gets the work order by email. The office can mail it again from the order's page, also for an order it
completed itself. If the order or the customer’s address changed after the page was opened, the app
asks to look again first, because a sent mail can’t be taken back. **Work order (PDF)** opens it on the order's page in the office, in the engineer
portal and in the customer portal. It holds:

- the company's logo and details, from **Settings**;
- the customer, the sites, the description and the remarks for the customer;
- the units, the time worked (also when only a total was entered) and the engineers;
- the materials used, without prices, and the completed checklists, when those modules are on;
- both signatures, or why the customer didn't sign.

It's made when someone opens or mails it, from the order as it is then. A copy isn't kept, so after
a correction the office can send a new one. A contact opens only their finished orders, with only the
units at their sites. For a single site, the engineer can also send a PDF to someone without an account. When several sites are involved, only an active contact with access to all of them gets the full PDF. A separate meeting site counts too.

When an engineer fills in **Work performed**, the same text appears on the printout, in the PDF and in the attachment. Contacts limited to some of the sites on the order never see this section. Private notes stay with the office and engineers.

**Create report** prepares the text before signing using the description and your account of the work. Completed checklists can add results and customer advice. You choose which saved material quantities to include. Only the text you save becomes part of the shared report. The preview stays on screen and no model receives the data. A later change to a quantity updates the materials on the PDF. Check the report text separately because the app never rewrites it.

Each recipient gets a separate email. Anyone ineligible for the PDF gets only a portal link. Signing in shows just the details they can see. The link grants no access. Resending checks each recipient again.

## The page to print

For an order with checklists (filled in or not), the order's page has a **Work order** button. It opens the
work order laid out for A4, without the app's menu, with a **Print** button that uses the browser's
print dialog (or saves a PDF from it). It holds:

- the order: its number, type, status, date and engineer;
- the customer, and the site where the work was;
- the units, each with its checklist: every point with its outcome, grouped, and the remarks;
- the signatures of the engineer and the customer, with the names.

The office and the customer's contacts can both open it. A contact sees the version written for
them: only the units at their sites, no engineer's notes, and for the office's part of a checklist
only that the office completed it. A contact can open the work order of a finished order only.

It belongs to the **Work orders** module (`checklists`), because the checklists are what most of
the page is. Without that module an order has the PDF.

<TryIt as="planner" /> <TryIt as="customer" />

<HowItWorks />

**The data is the work record.** The work order is built from the order's work record (see
[The work record](/wiki/orders/work-record)): `readPrintedOrder(ref, viewer)` takes the scope from
`printedWorkOrder(ref, viewer)` (the office's any order; a contact's their done orders, with only the
units at their sites) and reads the order, its customer and the record. `loadWorkOrder(number,
viewer)` in the checklists module adds every checklist of the units shown. That one function
serves two pages, so the office's and the customer's versions come from the same rules.

**The page** is `detail/work-order.svelte`, wrapped in `PrintSheet` with the page's print styles.
It is the one place the layout is decided. The office reaches it at
`/checklists/work-orders/[number]`, and the customer portal has its own route in the same module.
Both are linked from the checklists' card in a slot on the order's page. In the office
(`orders.detail.side`) the card shows when the order has checklists, filled in or not. In the
portal (`client.order`) it shows the completed ones, and has the button once the order is done.

**The PDF** starts from the same `readPrintedOrder()`: `readWorkOrder(id, viewer)` reads it, and
`workOrderPdf()` draws it. Modules add their
parts through `orders.workOrderParts`: materials what was used, checklists the completed ones of the
units shown. It draws with `pdfSheet()`, which invoices use too, so it needs no browser on the server.
`signedMail()` reads it with the addresses, in the transaction, and draws it once that is saved, and
`/work-orders/[id]` serves it to whoever `printedWorkOrder()` lets read it.

- <SourceLink path="src/lib/orders/server/work-order-pdf.ts" line={26}><code>workOrderPdf()</code></SourceLink>
- <SourceLink path="src/lib/server/pdf.ts" line={48}><code>pdfSheet()</code></SourceLink>
- <SourceLink path="src/modules/checklists/server/work-order.ts" line={21}><code>loadWorkOrder()</code></SourceLink>
- <SourceLink path="src/lib/orders/server/work-record.ts" line={202}><code>printedWorkOrder()</code></SourceLink>
- <SourceLink path="src/modules/checklists/detail/work-order.svelte">the printed page</SourceLink>

<DocsPointer doc="docs/agents/orders.md" section="The work record" />
