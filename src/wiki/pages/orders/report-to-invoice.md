---
title: From report to invoice
summary: The main workflow, step by step, across the customer, the office and the engineer.
section: orders
order: 1.5
status: built
covers: []
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
	import ReportToInvoice from "#wiki/widgets/report-to-invoice/report-to-invoice.svelte";
</script>

Something breaks at a customer's site. This is the whole way from their report to the invoice, across
the three places where people work.

Read the diagram from top to bottom. A dashed arrow is news the server sends by itself, so nobody has
to call to ask how things stand. Click an underlined word to read what it is.

<ReportToInvoice />

Not every order takes every step. The office can make an order itself, and then it starts at planning.
An engineer who is already there can start without "On my way". And the office can set a status by hand:
see [Order lifecycle](/wiki/orders/lifecycle) for every move there is.

## Who does what

- **The customer** reports, follows along and signs for the work. See
  [Orders awaiting acceptance](/wiki/orders/awaiting-acceptance).
- **The office** decides, plans, checks the finished work and sends the invoice. See
  [Invoices](/wiki/modules/invoices).
- **The engineer** does the job and records it on the phone. See
  [The work record](/wiki/orders/work-record).

<TryIt as="customer" />

<HowItWorks />

Each step that moves the order is a verb in one table, which the buttons and the server both ask:
<SourceLink path="src/lib/orders/lifecycle.ts" />. What a customer hears is decided in one place too,
after the change is saved: <SourceLink path="src/lib/orders/server/lifecycle.ts" />.
