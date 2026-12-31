---
title: Schedule
summary: The planning board that says who does which order, and when, by week, month and day.
section: modules
order: 12
status: built
covers: [module:schedule]
---

<script>
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import SourceLink from "#wiki/parts/source-link.svelte";
  import TryIt from "#wiki/parts/try-it.svelte";
</script>

The schedule is where a planner turns open orders into a plan. Its sidebar entry sits right after
Orders.

## What it adds

- **The week board.** A grid of engineers by days, with the week's orders as cards. Next to it is the
  **backlog**: the open orders without a date, the most urgent first (by priority, then by age). On
  a narrow screen the board is a list per day instead of a grid.
- **Planning by drag and drop.** Drag a card from the backlog onto an engineer's day, or from one
  cell to another to move it. The card moves at once, and goes back with a message if the change is
  refused. A planned order gets the time 09:00 unless you choose another.
- **Planning with a dialog.** Every card also has **Schedule...**, a dialog with an engineer, a date
  and a time, which shows the problems of the order at its fields. On a narrow screen, where cards
  cannot be dragged, it is the way to plan. An order's own page opens the same dialog, with **Schedule** or **Reschedule**.
- **Jobs of several days.** Give the last day in the dialog, and the job is on the board on each of
  them ("day 2 of 3"), in the month, on the planner's phone and in the engineer's **My work**. Dragging
  any of its cards moves the whole job. On the order's page, **Choose days** says which of those days
  each engineer works on it: they have it only then, and are free for other work on the rest.
- **Undo.** After a drag or the dialog, the toast offers [Undo](/wiki/across/undo) for up to 30
  seconds. It puts back the engineer, the date, the time and the status, so an order that came from
  the backlog returns to it. If a customer reported the order, a new status, date or time is final,
  since the customer can be mailed about it; giving it only another engineer can be undone.
- **Month and day views.** Switch the view between Week, Month and Day. The month is a calendar
  with each day's orders, colour-coded by order type with a legend, and a "+n more" link for a full
  day. The day view lists who does what, and when.
- **Over-booked.** An engineer with more than three orders in a day is marked as over-booked.
- **Live.** When someone else plans an order, an engineer completes one or an order comes in, an
  open board refreshes by itself.

Cancelled orders do not show on the board. Planning an order is the **plan** action of the order's
lifecycle: a quote that gets an engineer becomes Scheduled, and an order in another open status
keeps its status. Whatever scheduling triggers elsewhere, such as materials stock being set aside,
happens here too.

With [Hours and leave](/wiki/modules/workforce) enabled, the board shows who is away. Managers also see whether it is sickness or leave. Dropping a job onto an absent engineer opens the planning dialog so you can review the assignment.

### Works with

Schedule requires and enhances nothing. [Trips](/wiki/modules/trips) requires it.

<TryIt as="planner" />

With two or more open visits in an engineer’s day, choose **Stop order**. Move visits up or down and save. Appointment times stay the same. A colleague can follow a different sequence. **My work** numbers the remaining visits and offers directions to today’s first stop when it has an address.

<HowItWorks />

The `schedule_stop` table records positions by day and engineer. Each order controls its own access. The app reads only the engineer’s own positions through `portal.visitSequence`.

A job's days run from the order's `scheduledFor` to its `scheduledUntil` (`jobSpan()`). Someone's own
days are rows of `order_worker_days`, counted from the job's first day, so they move along with it.
Queries of a day ask `plannedOn()`, and `crewOf()` with `crewOn()` say who is there. `movedWindow()` is
the one rule for moving a job: it keeps how many days it takes and the time it ends.

The board's data comes from two queries in `schedule.remote.ts`. `getSchedule` returns the engineers,
the orders scheduled in the Monday-to-Sunday week and the backlog; `getScheduleMonth` returns the
six weeks of a month, which the server sets so no request loads more. Each order is joined to its
customer and its first unit (with how many units it has), and the specialties that service its
units, so the dialog can list the matching engineers first. Both are scoped to the tenant like any
other query.

Planning runs core's operation `orderPlan`, which moves the order with `transitionOrder()` and the
verb `plan`, in a transaction, and keeps what it was for the undo. It refuses an order that is not
open, a problem with the engineer, or a stock shortage, the same as the order form does. The dialog
(`scheduleOrder`) is a form; the drag and drop (`moveOrder`) is a command. After either, the board's
query is refreshed. `watchSchedule` is a live query over the record types the board shows (`order`,
`engineer`, `customer`), which sends a timestamp on each change so an open page re-reads. An undo
reaches the board that way too: the toast asks for no refresh of the board. Drag and drop is the
client's own: it applies the move optimistically and takes it back on an error
(`board-drag.svelte.ts`).

- <SourceLink path="src/modules/schedule/module.ts">module.ts</SourceLink>: the manifest, and <SourceLink path="src/modules/schedule">the module's folder</SourceLink>.
- <SourceLink path="src/modules/schedule/schedule.remote.ts" line={116}>getSchedule()</SourceLink> and <SourceLink path="src/modules/schedule/schedule.remote.ts" line={207}>moveOrder()</SourceLink>: the
  data and the change.
- <SourceLink path="src/lib/orders/server/operations.ts" line={111}>orderPlan</SourceLink>: the operation, with its undo.
- <SourceLink path="src/modules/schedule/board/board-drag.svelte.ts">board-drag.svelte.ts</SourceLink>:
  drag and drop.

<DocsPointer doc="docs/agents/modules.md" section="Modules" />
