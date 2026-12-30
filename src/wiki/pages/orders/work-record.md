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

From a visit or a scanned unit, choose **Add follow-up work**. The office reviews the new request unless a manager allows self-planning for that order type in Settings. On completion, choose who gets the work order by email. Recipients get a [PDF or a portal link](/wiki/orders/service-report) depending on the sites they can see. The office can send it again beside the signatures. Whoever sends it is told if the email didn't go out.

Choose **Add follow-up work** beside a rejected checklist point to start a repair for that unit alone. Check the site and edit the description. Photos linked to that point appear first. Select any photos or parts the office should consider. These references stay internal and leave stock unchanged. **Cancel** discards the draft. Saving again after a lost response returns the same order.

For a repair, the suggested minutes come from at least three completed repairs on this unit with recorded labour. With less history the field stays blank. A clear report such as “Unsafe to use” can suggest a priority. You can change or clear both values. The estimate helps the office plan the job and never counts as time worked. When the office checks the original visit, it sees the linked request, its status and the original finding.

Search orders by customer reference or PO number. Choose a work site or use the first unit’s site. Fill in only the job contact details that differ from the site or customer. Add an end date and time together to show the planned window.

The office and assigned engineer see the PO, job contact and planning notes. The customer sees their reference, sites, window and customer remarks on the order and printout. Under **Order documents**, upload a file for the team. Select **Also for the customer** to share it. Clear that option when editing to stop further downloads.

A contact with access to only some of the sites on an order sees the units and inspection results at their sites. The description, customer reference, remarks, the reason for a missing signature, hours, materials list, unassigned photos and shared order documents cover the whole order and stay hidden.

**Order labour** shows the hours entered on the order. Travel alone leaves them intact. Your first recorded work replaces those hours. Check the old and new crew totals on the button before saving. Leave **Return trip** off when driving to the next customer. Turn it on to enter a different journey home or choose **Same trip back** to copy both figures. Check the travel total before saving. Switching the return off removes both figures from the total.

If you usually drive straight back on single-job days, you can remember that choice under **Return trip** on this device for your account and organization. A later stop, an unclear plan or another entry prevents an automatic return. Turn off the preference in the same place to change future suggestions.

When driving directly from the previous customer, check the starting point and the message below the outbound figures. Depending on your company’s policy, the drive counts on this order or only in Hours. A drive recorded only in Hours without any other time on the order incurs no call-out fee.

Choose a starting point under **Travel**. A linked trip can suggest a depot. A recent job can suggest the previous customer. You can remember a depot for the first job of the day. Home and other starting points need no private address. For work at several sites, select the meeting site.

When you open **Complete job** on your phone, check the proposed end of work. On the web, choose **Review time and travel**. **Until now** updates the end. Enter any break and check each trip. If a suggested trip has no travel time, enter the minutes or 0. If a suggested distance is missing, enter the kilometres or explicitly choose **Without km**. Use **Edit** for the full form. Only **Save time** records the proposal. You can also finish without recording time.

If your organization joins the pilot, the app can estimate outbound and return distances separately. Time between departure and starting work takes precedence over estimated travel time. Check the first entry for this job today or choose **Review time and travel** before signing. Change or clear any figure. A later estimate leaves your edits alone. If the distance is unknown, enter it yourself. Trips shorter than 500 metres round to 0 km. Only saved figures count.

**Fill in travel details** is optional. Switch it on before **On my way**. Matching a starting point needs precise location. If you skip it, choose the starting point yourself when recording time. Your device checks your position once then and once at **Start job**. It compares each reading with nearby depots or work sites on the device, then discards it. A match can suggest a different starting point from the plan. Check it before saving. Only the business locations are used for routing. You can turn this off on the job at any time. The setting is remembered per account and organization on this device. Leaving the app or waiting over four hours can lose the match. Sharing with the office on the map is separate.

Your organization's private routing server receives the two business pins and routing options. The server keeps a computed route in memory for up to five minutes. The app does not track your phone. If your organization also enables **Previous trips**, the app can fill a missing distance from similar figures you entered on at least three days for the same drive. For up to 90 days it keeps the business location references, direction, date, kilometres and link to your time entry for this purpose. Only your own manually entered distances count. Accepting an estimate adds no example.

If your company counts kilometres once per vehicle and you shared a van, choose **Rode with** beside your colleague's name. It appears when one colleague has recorded the outbound drive. It copies their minutes there and sets your outbound distance to zero. Enter the return separately. If your company counts each person's kilometres, enter your own distance.

Under **Work performed**, briefly describe what you did. This field is optional. Everyone on the crew shares one text across visits and days. Choose **Save work performed** and review it above the signatures. A change to the saved text clears both signatures. If a colleague saved a change in the meantime, compare the two versions. Choose **Keep editing my text** to combine the changes before saving, or **Use saved text** to drop your draft.

To prepare a summary, write what you did and choose **Create report**. Review the reported issue, completed checks and advice. Select the quantities you actually used. **Apply** fills the field for editing. Nothing is shared until you save it. The preview uses the app language for headings and keeps your words as written. It works without AI. For jobs across sites or without a clear choice between several sites, write the report by hand. Keep details private if they belong to a different site. Once the report includes a **Work done** heading, edit it directly to avoid adding the same facts twice.

The office sees this text on the order and, after completion, in the work order check. The app keeps it out of the AI model. Once complete, contacts who can see the whole order and engineers who can look up earlier work for this customer can read it too. Keep internal information in notes. The report stays with the order. After deletion you can recover both for 30 days unless the order is permanently deleted sooner.

The signing screen also shows unsaved changes. Choose **Save and continue** to include the change. You must save or discard any change to **Work performed** before completing the job. Leaving the page can lose unsaved changes.

In **Still to do**, look for the warning under the count. Even an answered check needs attention if you rejected it without saying why. Select the unit to go straight to the missing explanation.

Check the names and draw both signatures on the same screen. A tap alone leaves the pad blank. If the customer cannot sign, enter the reason. Choose **Complete job**. Changing the name above a signature clears only that signature.

Before you finish, a change to the work clears both signatures. The app tells you what changed.
This includes the work description, customer remarks, site, equipment, hours, travel totals,
photos, materials, inspection results and advice. Moving travel time between the two legs of the
same visit keeps both signatures if the totals stay the same. So do changes to the appointment,
priority, email address or internal notes.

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
who added it. Shared captions appear with their photos. Contacts can see shared unit photos at their own sites. Internal labels and images stay off the work order.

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

**Work report pilot.** During an assigned job, choose **Tell us what you did** and type or dictate a short explanation. Leave out names, addresses and confidential details. Only **Suggest wording** sends the screened explanation and app language to Anthropic. The check can miss private details. No equipment list or catalogue is sent. Check the completed work, apply the suggestion if useful, edit it and save the report as usual. Enter parts, time and follow-up work separately. You can always write the report yourself. The pilot counts requests and edits and times first reports without storing your words in the statistics.

**Drafts in the local demo.** Use only fictional details. The assigned engineer can request a draft during a job with `proposeWorkPerformed`, an uncached POST. Generation is off by default. The local SHLTR demo requires `WORK_DRAFT_HAIKU_DEMO`, `DEMO_SIGN_IN`, an entry for SHLTR in `WORK_DRAFT_TENANTS` and a server API key. Each server process allows two concurrent requests and ten per minute per organization, with a limit of 60 attempts per demo process.

Choosing **Suggest wording** sends the screened explanation (up to 2,000 characters), app language and matching choices to Anthropic. These can include up to 20 units (serial number and title) and 20 parts (name, SKU, measure and quantity rules), with temporary references. Without optional modules, only the explanation and language are needed. The screen cannot catch every private detail. If the service is unavailable or the input is unsafe, you can still write the report yourself. Asking for a draft does not save it, change stock or add an activity.

In the test editor, **Tell us what you did** accepts typing or keyboard dictation. **Suggest wording** separates completed work from the next job. When you describe work on several units, name each one. Check that the right work appears under each name and that a call back stays a phone call. Use **View explanation** to check or edit your original words. Editing the explanation clears the suggestions. Check that the next order identifies the equipment, location and any conditions before saving. The follow-up button opens the existing form. Once the order is saved, its number replaces that button. Cancelling leaves the suggestion available. A time hint never adds minutes. **Apply** fills the report field. Replacing existing text requires an explicit choice. Only **Save work performed** shares the edited report. The explanation stays in memory when the panel closes and is excluded from bug recordings. Leaving the order or changing visits clears it.

The demo looks for matching products, including common trade names. Check that a suggested part was actually fitted or used. Cleaning or adjusting an existing part should not reduce stock. Choose the exact part when several match. Keep the existing total unless you mean to set a new one or add more. Check the stock location and resulting quantity, then save as usual. A suggestion can only be applied once. A finding needs a matching unit and a point you rejected. Choosing future work opens an editable follow-up draft for that sentence.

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

**If the connection drops while saving a suggested time entry**, the app checks with the server
before offering a retry. The server checks the engineer, visit and labour total again when saving.
Once the job is complete, the suggestion can no longer change it. You can still correct time in the
regular form while the order allows changes.

The server keeps a private receipt in `time_receipt` until the account or organization is deleted.
It contains the account and organization IDs, a random request ID and fingerprints of the visit and
submitted values. Only the same engineer with access to the order can check the receipt. Removing
an entry leaves its receipt intact so a retry cannot add it back.

**The check** is `checkWorkOrder()` in `src/lib/orders/server/work-check.ts`, split like the
dispatch assistant's: fixed code reckons the facts (the median hours per unit, the price through
`priceOrders()`, a missing sign-off), modules add what they found through `orders.findings` (the
checklists module its rejected points), and with `ANTHROPIC_API_KEY` set Claude reads the notes and
findings as data and writes the verdict, the reasons and the follow-up. Without a key the rules
answer alone. `createFollowUpOrder()` makes the follow-up through `createOrders()`, which logs it.

- <SourceLink path="src/lib/orders/server/work-record.ts" line={85}><code>audiences</code></SourceLink>
- <SourceLink path="src/lib/orders/server/work-record.ts" line={465}><code>readWorkRecord()</code></SourceLink>
- <SourceLink path="src/lib/server/db/schema/orders.ts" line={228} symbol="orderNote"><code>order_note</code></SourceLink> and <SourceLink path="src/lib/server/db/schema/orders.ts" line={341} symbol="orderSignoff"><code>order_signoff</code></SourceLink>

<DocsPointer doc="docs/agents/orders.md" section="The work record" />
