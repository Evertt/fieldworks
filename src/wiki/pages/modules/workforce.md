---
title: Hours and leave
summary: Check your week, register other work and tell the office when you are away.
section: modules
order: 15
status: built
covers: [module:workforce]
---

<script>
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
</script>

## Your week

Open the **Hours** tab in the app. Register visits on the order itself.
For training or workshop duties choose **Log other work**. Enter minutes or a start and finish.
Add travel separately. Editing a timed entry keeps its imported correction. Switching to minutes replaces the corrected total. You can correct or delete your own entries.

The week starts on Monday. Work, travel and paid absence count towards your contract hours.
The office can expand each name and download a week or calendar month as a spreadsheet. Managers can log and correct other work, leave and illness. Saving leave here approves it. Durations in the file are minutes.

Each day starts with the visits, journeys and other tasks that have a start and finish. Follow the order number to check the original work. Extra work and corrections already count in the visit total. Under **Without recorded times** you see entries with only a duration, paid absence and breaks already deducted from work. Travel shows which figures came from the order and which you confirmed.

When two recorded intervals leave at least 15 minutes open, choose **Fill gap**. Select **Break** to mark time already excluded from paid work. **Workshop**, **Collect parts** and **Other** count as work. Check the times before saving. Cancel to leave the gap open. **Undo** removes the entry and restores the previous total. If visits overlap or a journey has no times, check those records first.

## Correct your travel

Use **Correct travel** next to your outbound or return journey. Enter the actual minutes, both times, or the distance. Leave a measure blank to keep the figure from the order. Enter zero to count nothing for that measure. You can correct your own journeys after signing. The customer’s work order, charges and invoice stay the same.

If you saved a return but went straight to another customer, select **Return journey not made** and save. This sets both figures to zero in Hours. Choose **Use order figures** to undo the correction. If you did drive back, leave the return in place. Older visits without an explicit return still allow manual corrections.

For a **Company travel** leg, an empty field keeps the original minutes or distance you confirmed between customers. **Restore company travel** restores both figures after a correction. The order never receives this charge. Changing the visit date moves the drive with it. If the office assigns the entry to a different engineer, the drive stays in the original driver’s Hours. Log any second drive along the same route that day as a separate journey.

For a separate company journey, choose **Log other work** and fill in just travel minutes or kilometres. If the office removes a visit, your confirmed travel stays on the day. Restoring the visit links it again and counts it once.

## Time away

Choose **Request leave**, a type and the first day. Add the last day for a longer break.
For part of one day enter minutes. A whole weekday counts for one fifth of the weekly contract.
Approved paid leave reduces the annual balance. Weekends use no leave. For a break over New Year, each weekday counts against the balance for its own year.

Withdraw a pending request yourself. Managers get a notification. Only they can approve or reject
the request. Check your bell for the decision and open the page for the reason.
Choose **Report sick** on the first day and **Back today** on the day you return.
The [schedule](/wiki/modules/schedule) flags absences and warns before planning a visit.

Only you and the managers see why you are away, for how long and what is left of your leave.
Other people in the office see that you are away on a day, and nothing more.

## Settings

Managers maintain projects, leave types, weekly hours and each year's paid leave allowance.
Archive an option to keep its history. Without a contract the default is 40 hours a week
and zero hours of annual leave.

<HowItWorks />

## How totals work

The personal sheet reads your visits from `order_time`. After reassignment your time remains
visible even if the order number is hidden. Sickness counts through today, up to the day before
recovery. If both dates are the same, that day counts as sick. Leave takes precedence on overlapping days.

<DocsPointer doc="docs/agents/modules.md" section="Workforce" />
