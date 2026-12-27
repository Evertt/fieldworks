---
title: Notifications
summary: The bell in the header of the office, the engineer portal and the customer portal shows the few log entries you should act on or know about.
section: across
order: 4
status: built
covers: []
---

<script>
	import DocsPointer from "#wiki/parts/docs-pointer.svelte";
	import HowItWorks from "#wiki/parts/how-it-works.svelte";
	import SourceLink from "#wiki/parts/source-link.svelte";
	import TryIt from "#wiki/parts/try-it.svelte";
</script>

The [activity log](/wiki/across/activity-log) records everything, so the few things that need you
would drown in it. The bell picks them out. A dot on it counts what came in since you last opened
it (up to "9+"), and the tray lists the newest fifty from the last thirty days, by day, each with
an icon for its category and the log's own sentence.

**Order chat** connects the office and the engineers currently assigned to the order. Open the order and send a message there. New messages appear first while the page is open. An engineer’s message rings the office bell. An office reply rings the assigned engineers’ bells. The sender gets no alert for their own message. A replacement engineer sees the conversation. The customer never sees it. The bell and activity log identify the order without copying the message text.

**In the office** the bell tells a planner about:

- **Reports.** A customer reported a breakdown in their portal and it waits for acceptance.
- **Alerts.** The system made an order by itself: a maintenance plan came due, a unit's condition
  went critical, a dock door stayed open too long. A door alert from the docks module counts too.
- **Field.** An engineer set out for, started or completed an order, or a checklist was completed
  with a point that failed.
- **Mine.** Someone changed a record that you created or last changed.

**In the engineer portal** the bell tells an engineer when an order is assigned to them, taken off
them, planned for another time, or cancelled while theirs.

**In the customer portal** the bell tells a customer's contact about the orders they may read
(their customer's, at their sites): accepted or rejected, planned or moved, the engineer on the
way, resolved, or cancelled. It names the company, not who in it, and shows only the order's
status and planned time. The contact who reported the order also gets an email for each of these.

In the signing pilot, a request to sign a corrected work order appears in the bell. Open it to see the changes and the office’s explanation. Only the latest request appears. It disappears when the customer signs or the office withdraws it.

Your own changes never ring your own bell. Opening the tray marks what it shows as seen, up to the
newest entry in it, so something that arrives while it is open stays unread. A tab that is already
open updates the dot by itself ([live updates](/wiki/across/live-updates)).

**On your phone or computer** the same notifications can reach you while Fieldworks is closed. Turn
them on under Your account, in the menu with your name, on each device where you want them. On an iPhone or iPad, first
add Fieldworks to the Home Screen from Safari (Share, then Add to Home Screen) and turn them on in
the app that opens from there. A tap on a notification opens what it is about. Signing out ends them on that
device. The installed Fieldworks app can't have them yet.

<TryIt as="planner" />

<TryIt as="engineer" />

<HowItWorks />

There is no notification record. A notification is an activity entry that a rule picks, so the only
thing stored per person is how far they have read (`notification_seen`: the id of the newest
entry their tray showed). The rules are values, `{ id, audience, category, where }`, where `where`
is a condition on the `activity` table, built for each request. A rule added later covers past
entries too, because nothing was stored when they happened.

1. **The core's rules** are in <SourceLink path="src/lib/server/notifications/rules.ts" line={101}>coreNotificationRules</SourceLink>,
   in the order that decides a category: the first rule that matches gives an entry its category.
2. **A module adds its own** with `contribute(notificationRules, () => [...])` in its
   `server/index.ts`. Docks adds `docks.doorAlerts`, checklists `checklists.rejected`. The kernel
   asks only modules a tenant has on, so a module that is off adds none. See <SourceLink path="src/lib/notifications/extensions.ts" line={110}>notificationRules</SourceLink>.
3. **The query** keeps entries of the tenant, other people's (or the system's), newer than 30 days,
   and newer than `lastSeen` for the dot, then picks the category with one `case` over all the
   rules. See <SourceLink path="src/lib/server/notifications/notifications.ts" line={65}>rulesFor</SourceLink>.
4. **The dot is live.** The office shell's live query (`watchShell`) answers again after every
   logged change, and the bell reads the new count from it.

5. **A device that turned it on** (`push_subscription`) gets a push message. After each change the
   server asks the same rules as that user, for what came in after the last entry it told that device, and
   leaves out what they saw in the bell. It encrypts the message for that one browser and hands it to the
   browser's push service. See <SourceLink path="src/lib/server/push/deliver.ts" symbol="sendPushOnChange">deliver.ts</SourceLink>.

A rule needs only the entry to decide. When it needs more than an entry says, the fix is to add
that to the entry (`changes`), not to store a record of its own. Rules write their constants in
with `literal()` and read the tenant's tables only through correlated subqueries, so a statement
with every rule binds few values. That matters because a statement binds at most 100 values on
Cloudflare.

<DocsPointer doc="docs/agents/modules.md" section="Extension points" />
