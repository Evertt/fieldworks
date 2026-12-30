---
title: Materials
summary: Parts and consumables with prices and stock, and what orders use of them.
section: modules
order: 9
status: built
covers: [module:materials]
---

<script>
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import SourceLink from "#wiki/parts/source-link.svelte";
  import TryIt from "#wiki/parts/try-it.svelte";
</script>

Materials is the catalogue of parts and consumables, with a price and a stock level each, and the
link between them and the orders that use them. Its sidebar entry sits after Engineers.

When you choose **Create report** in the engineer portal, only select quantities you actually used. An item on the order may still be a reservation. The preview includes no prices and changes neither stock nor the materials on the order.

The engineer portal checks the saved lines again before changing stock. If a colleague changed them while you were editing, review your changes before choosing **Discard my changes and load saved lines**. Reapply any changes you still need.

## What it adds

- **A catalogue.** Each material has an article number (SKU), a name, a unit (pieces, metres,
  kilograms or litres), a list price per unit and its stock. Changing a price does not touch
  existing orders, which keep the price they were quoted. A material used on an order cannot be
  deleted. Deleting another one can be [undone](/wiki/across/undo) within 30 seconds: it returns
  with its stock history, and with its place in the parts shop if it had one. An owner or admin
  can restore it for 30 days. Both actions fail if the name is taken.
- **A stock ledger.** Stock is never edited, it moves. Every change is an entry: the opening
  balance, **Received**, a **count adjustment** (you enter what you counted and the difference is
  recorded), **Used on order**, **Returned from order**, and with the parts shop **Reserved for a
  shop order** and **Released from a shop order**. A material's page shows the history,
  newest first, and which orders use it. A level shows as **In stock**, **Low** (below 10 pieces, or
  50 metres, kilograms or litres) or **Out of stock**.
- **Materials on orders.** The order form gets a materials part: lines of a material and a quantity.
  The materials are a **cost** in the order's price, so the order's total, the invoice and the
  dashboard include them. The quantity must fit the material's unit.
- **Stock follows the status.** An order holds its materials' stock **from Scheduled on**: Scheduled,
  In progress, Completed and Invoiced. A quote, an order awaiting acceptance and a cancelled order
  hold none. Scheduling takes the stock, cancelling gives it back, and deleting the order gives back
  what it took. When there is not enough, the change is refused with a message such as "Only 3 pcs
  of ... in stock", at the line in the form.
- **In the field.** Search by name or number. An exact number comes first, then parts in your van.
  Before you type, you may see up to three available parts for this job. A rejected checklist point
  can suggest the matching component on that unit and repair parts linked in the Parts Shop.
  On jobs with several units, the serial number identifies the unit. On a single-unit job, you
  can also see other linked components. **In your van** means you have it with you. Suggestions
  appear only in the picker and stay out of the work record. Pick a part,
  check the quantity and place, then save to take it from stock.
- **Scan a material.** The office can enter the supplier barcode on the material, including leading
  zeros. Engineers can scan that code or the SKU from the search box. Images stay on the device.
  One match takes you to the quantity. For a shared code, choose from the matching materials. If the
  code is unknown or the camera is unavailable, switch to typing. Scanning the same line twice keeps
  its quantity. Stock changes only when you save.
- **Read nameplate.** In the iOS app, tap the text scanner beside the barcode scanner. Take a temporary photo or pick one from the library. Your device looks for matching article numbers. Check partial numbers and the difference between O and zero. Open a match in the ordinary list and choose the material there. Cancel clears the lookup. The app never uploads this image.
- **Parts outside the catalogue.** A part you don't keep, such as a bolt bought on the way, goes on the
  order by name, with a quantity and a unit. The engineer adds it from the same search and sees no
  price. The office adds the price on the order's page, where it can also add such a part itself. The
  order can't be invoiced while one has no price. These parts don't come out of stock.
- **Vans and other places.** Under the module's settings, an owner or admin adds the places that
  keep stock besides the warehouse: an engineer's van, or a second warehouse everyone takes from. A
  material's page then shows what is where, and **Move stock** takes it from one place to another.
  An order's line says where its material comes from. In the app, an engineer sees their own van,
  the shared places and the warehouse, and a part that is in their van is taken from it.

### Where it shows up

- The dashboard has a Low stock tile.
- A unit's page lists the parts used on its completed orders.

### Works with

Materials require nothing. **Condition** is enhanced by it: a material is the article of a
component. See [Condition](/wiki/modules/condition). The [Parts shop](/wiki/modules/parts-shop)
requires materials, since its products are materials.

<TryIt as="planner" />

<HowItWorks />

Materials was core before it became a module, which makes it the example for a module whose tables
core used to own: order lines and the stock ledger. It plugs into the order at three points, all in
`server/index.ts`:

- `orders.costs`: the order's materials as a cost in its price.
- `orders.saving`: the order's lines and the stock that follows its status are saved with it, in the
  order's transaction. A shortage throws a `Refused` that the form shows on its fields.
- `condition.articles`: the materials as components' articles (when condition is on).

Its part of the order form is typed and validated by a valibot schema (`form-parts/orders.form.ts`)
that the generator collects into the form's `modules.materials` field, so SvelteKit validates it on
the server and the browser. The engineer portal saves lines through the same code
(`changeLines()` in `server/lines.ts`), so both do it the same way. The stock ledger's only writer is `moveStock()`,
and a material's stock at a place is the sum of its movements there (`server/places.ts`), with the
rest in the warehouse. `moveOrderStock()` takes or returns what an order's lines and status say it should hold: the
difference between what the ledger says it holds and what it should hold now. That is why an order
whose status changed while the tenant had materials switched off is put right the next time it is
saved. For modules that require materials (the parts shop), `api/stock.server.ts` offers
`reserveStock()` and `releaseStock()` to set stock aside inside the caller's transaction.

- <SourceLink path="src/modules/materials/module.ts">module.ts</SourceLink>: the manifest, and <SourceLink path="src/modules/materials">the module's folder</SourceLink>.
- <SourceLink path="src/modules/materials/model.ts" line={60}>holdsStock()</SourceLink>: which statuses
  hold stock.
- <SourceLink path="src/modules/materials/server/stock.ts" line={218}>moveOrderStock()</SourceLink>:
  the ledger follows the order.
- <SourceLink path="src/modules/materials/form-parts/orders.form.ts">orders.form.ts</SourceLink>: the
  form's part.

<DocsPointer doc="docs/agents/modules.md" section="Modules" />
