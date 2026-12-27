---
title: The work record
summary: What was done on an order's site, read in one place and shown to each audience only what it may see.
section: orders
order: 4
status: built
covers: []
---

<script>
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

From a visit or a scanned unit, choose **Add follow-up work**. The office reviews the new request unless a manager allows self-planning for that order type in Settings. On completion, choose who gets the work order by email. It’s attached as a [PDF](/wiki/orders/service-report), so nobody needs an account. The office can send it again beside the signatures. Whoever sends it is told if the email didn't go out.

Search orders by customer reference or PO number. Choose a work site or use the first unit’s site. Fill in only the job contact details that differ from the site or customer. Add an end date and time together to show the planned window.

The office and assigned engineer see the PO, job contact and planning notes. The customer sees their reference, sites, window and customer remarks on the order and printout. Under **Order documents**, upload a file for the team. Select **Also for the customer** to share it. Clear that option when editing to stop further downloads.

**Order labour** shows hours entered on the order. Registering travel alone leaves those hours intact. Ask the office to check them before recording work that would replace them. The time form shows how the total for the whole crew would change. Check the return journey too. It starts with the same time and distance as the trip there. Clear both if you're driving straight to the next job.

If you still have unsaved materials, a defect or advice, choose **Review changes** before signing. **Save and continue** saves the change. **Discard changes** asks for confirmation and restores the last saved version. An empty material search doesn't count as a part.

In **Still to do**, look for the warning under the count. Even an answered check needs attention if you rejected it without saying why. Select the unit to go straight to the missing explanation.

Draw your signature, check the name and confirm it. A tap alone leaves the pad blank. The customer does the same, or you record why they cannot sign. If you leave the signing screen or completion is refused, check the work and sign again.

In the **Review visit** pilot, describe the result if there is no completed checklist. Check the saved work and the email addresses. Choose a temporary six-digit code privately and sign before you select **Hand to customer**. When the customer gives the phone back, enter the code yourself. If the work has changed, review it together and sign again. An accepted work order keeps its original wording even if the customer details change later.

In this pilot, choose **Reopen for correction** in the office to change the team’s total hours or the work description. Explain the change to the customer. Invoicing waits until the customer signs or the office withdraws the request. Updating a request invalidates the previous one.

A contact who can see the whole order can open the notification, review the changes and sign in their own name. The customer can also sign on the engineer’s phone without an account. Open **Earlier signed versions** to see the engineer’s original signature. Parts and photos stay locked.

When the work is done, the order keeps a **work record** of it:

- the **units** the work was on, in the order they were worked, with each one's category and where
  it is (its site and location);
- the **notes** the engineer wrote on the way ("gate code changed", "needs a new motor next time");
- the **time** worked: per visit when the engineer started and stopped, their travel, and any extra
  work;
- the **sign-off**: who signed for the customer, the engineer's own signature, and when. If the
  customer can't sign, the engineer says why instead ("Nobody was there"), and still signs. The reason
  stands where the customer's signature would.

Four screens show it, and none shows quite the same thing:

- **The office's order page** shows the notes, the time, and who in the office collected the sign-off. The
  engineer is named in full. The units come with the sites' contact and access details, and the
  warranty date.
- **The engineer's order** shows the notes and the time, but not who collected the sign-off. The engineer isn't
  shown: it's them. The units come with the sites' contact and access details, on their own order.
- **The customer's order** shows no notes, no time and no collector. The engineer is named by first name.
  The units come with the sites' address only.
- **The printed work order** shows the time, no notes and no collector, and names the engineer in full. Its
  units are as the customer sees them.

Each photo on the printed work order is listed by number, when it was added and, if available,
who added it. The images stay on the order.

An engineer can also look back. **Earlier work here** on their order lists what was done for that
customer before, by them or a colleague: the notes, the units, who did it and the materials used, without
prices, times or signatures.

So a customer never reads an engineer's notes, an engineer doesn't see who in the office collected
the sign-off, and only the office sees a unit's warranty date. The printed work order (the
**werkbon**) is handed to the customer, so it's written as the customer's view, with the engineer
named in full.

The units are shown the same way in every shell: a row per unit with its category and location,
linked to its page in that shell, naming its site when the order's units are at more than one.

## Supplier costs

The office can add, edit and delete what a supplier charged for the job on the order page: choose **Supplier cost** under **Add** for the first. Enter the supplier, their reference and the cost before VAT. The card totals the costs for office use only. They're separate from purchase orders for stock ([Purchasing](/wiki/modules/purchasing)) and stay off printouts, customer invoices and both portals.

## The work order check

Once an order is done, its page in the office shows the **AI work order check** before it's
invoiced: a verdict (_Approved_, _Attention_ or _Deviation_), the points worth a second look with a
reason each, the booked hours against the usual hours for such a job (the median of the company's
own done orders of the same type on the same kind of unit), and what the order costs. When the
notes or a checklist's rejected points say work is left, it proposes a follow-up with the parts to
bring; **Create follow-up order** makes it a repair quote for the same customer and units. Nothing
happens without that click. The planning assistant's page lists the latest work orders with their
verdicts.

<TryIt as="planner" /> <TryIt as="engineer" /> <TryIt as="customer" />

<HowItWorks />

**One reader.** `readWorkRecord(scope)` in `src/lib/orders/server/work-record.ts` reads it, and
`readWorkRecords()` reads several orders in as many statements as one (the order's page and its
hover card share it). The readers don't write their own selects of units, notes or sign-offs:
they are the office's order page (`getOrder`), the engineer portal's (`getMyOrder`), the customer
portal's (`getPortalOrder`) and the checklists module's printed work order (`loadWorkOrder`). Each
reads its own header beside it, on the scope's `where`.

**Who sees what is one table.** `audiences` in the same file is the only place that says it:
`office`, `engineer`, `colleague` (earlier work), `customer` and `workOrder`, each with `notes`, `time`, `collectedBy`, `engineer` and
`units`. A key the table says no to isn't in `WorkRecord<A>`'s _type_. A customer's record has no
`notes` property at all, so a page can't render it by mistake. A new column a portal mustn't see
becomes a key in the table, not a select of a page's own.

**A scope picks the order and names the audience.** Only these make one, each async, and they ask
the access registry for the order's condition (`visibleOrNone("order", …)`), so a page, a list and
`mayRead()` agree:

- `await officeOrder(number)`: the tenant's order;
- `await engineerWork(ref)`: the engineer's own;
- `await colleagueWork(ref, number)`: a done order of the same customer as the engineer's own;
- `await customerWork(access, number)`: the customer's, with only the units at the contact's sites;
- `await printedWorkOrder(ref, viewer)`: the office's any; an engineer's own and a contact's, done
  orders only.

An order the scope doesn't reach reads as `undefined`, and the caller answers a 404 with its own
message.

**The sites** are the units' distinct sites; for an order without units, the chosen site or,
if left blank, the customer's only site. The units are read as their audience sees them, by `readUnits()`
(`src/lib/equipment/server/units.ts`); see [Equipment](/wiki/domains/equipment).

**Showing it** has components for every shell: `<WorkUnits>`, `<TimeCard>`, `<SignOff>` and `<NotesList>`
(`#lib/orders/components.ts`).

**Time** is `order_time` (`src/lib/orders/server/time.ts`): the engineer registers it on their order
and the office on its page, with the same card. A new entry starts with the moments of "On my way" and
"Start job". The order's `laborHours`, which its price follows, is what the entries add up to.

**The check** is `checkWorkOrder()` in `src/lib/orders/server/work-check.ts`, split like the
dispatch assistant's: fixed code reckons the facts (the median hours per unit, the price through
`priceOrders()`, a missing sign-off), modules add what they found through `orders.findings` (the
checklists module its rejected points), and with `ANTHROPIC_API_KEY` set Claude reads the notes and
findings as data and writes the verdict, the reasons and the follow-up. Without a key the rules
answer alone. `createFollowUpOrder()` makes the follow-up through `createOrders()`, which logs it.

- <SourceLink path="src/lib/orders/server/work-record.ts" line={79}><code>audiences</code></SourceLink>
- <SourceLink path="src/lib/orders/server/work-record.ts" line={431}><code>readWorkRecord()</code></SourceLink>
- <SourceLink path="src/lib/server/db/schema/orders.ts" line={200} symbol="orderNote"><code>order_note</code></SourceLink> and <SourceLink path="src/lib/server/db/schema/orders.ts" line={309} symbol="orderSignoff"><code>order_signoff</code></SourceLink>

<DocsPointer doc="docs/agents/orders.md" section="The work record" />
