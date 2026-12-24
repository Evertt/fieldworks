---
title: Purchasing
summary: Order materials from suppliers and take what comes into stock.
section: modules
order: 18
status: built
covers: [module:purchasing]
---

<script>
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
</script>

## See what runs low

**Purchasing** starts with the materials that run low or are out and aren't on an open purchase
order yet, grouped by who sold them last. **Order from …** starts an order for that group, with
enough of each to be well stocked again. Change it as you like before you save it.

## Find an order

The list below it has the drafts and the orders on their way. Search by number, supplier or
reference, and filter by supplier, status, expected date or total. Clear the status filter to see
every order, also those received or cancelled.

## Order it

A purchase order starts as a draft: a supplier, when you expect it, and materials with a quantity and
what they cost. Enter whole pieces and up to two decimals for other units. The email includes the remarks on the order. **Order** makes it final, and **Print or save as PDF** puts it on your letterhead. Tick the box to mail it to the supplier as well. Fieldworks
remembers what each material cost and where you bought it, for the next time.

## Take in what comes

For more than 50 outstanding lines, choose a numbered batch. After each receipt, check which lines remain before choosing the next batch.

**Receive goods** asks how much of each material came, and where it goes: the warehouse, or a van.
It goes straight into stock, with the purchase order's number in the material's history. A delivery
in parts is fine: the order stays open until everything is there, or until you cancel the rest.

## See what it brings in

**Turnover and margin** lists the materials used on orders completed in a year: how much, for how
much, and what's left after what they cost at your last purchase.

Suppliers are under **Suppliers** on the same page, where you search and sort them. Only the office sees purchasing: engineers and
customers never see what things cost you.

The completion date in your time zone determines the year. Orders without a completion date are omitted. Margin uses the current purchase cost as an estimate and stays unknown if that cost is missing.

<HowItWorks />

A delivery goes through the materials module's `receiveDelivery()`, so the stock ledger and the log
read as when stock is received by hand. Ordering fills `material_supplier`: where a material was last
bought, which the list of what runs low groups by.

<DocsPointer doc="docs/agents/modules.md" section="Purchasing" />
