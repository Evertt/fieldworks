---
title: Statuses and automations
summary: Your own statuses for orders, and the mails, statuses and alerts that follow by themselves.
section: modules
order: 15
status: built
covers: [module:automations]
---

<script>
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
</script>

## Your own statuses

An order's own steps say whether it's planned, in progress or completed. Your own statuses say what
it's waiting for or what happened: _Waiting for parts_, _Customer not at home_. A manager keeps them
at `/automations/settings`: the name, the colour, whether engineers can give it in their app and
whether customers see it on their order. Orange and red ones also show in the orders list while the
order is open.

The office gives one on the order's page, an engineer on the job in their app, each with a note. The
order keeps them all, so you can read back how it went.

The orders list has a column **Own status** with the last one each order got. Filter by one or more of
them, or by orders without one, to see everything that waits for parts. Sorting follows your own order
of the statuses.

## What follows by itself

An automation starts at one of three moments:

- the order takes one of its own steps, such as _Completed_
- the order gets one of your statuses
- a number of days before or after its planned date, the date it was made, or its completion

Choose one or more order types, priorities and customers. An empty group allows all. For example, selecting repair and maintenance plus urgent limits the rule to urgent repairs and urgent maintenance. It then mails the customer, who reported it, the
engineers or another address, gives the order a status, or alerts the office. A mail's text can name
the order's details, such as `{{order}}` and `{{date}}`: the form lists them all.

Automations don't start each other, and undoing a step starts none. Nor does voiding an invoice,
which makes its orders _Completed_ again: the work was done before. The settings page shows what they
last did, and why one failed.

Use whole days for reminders. If you save a rule again, pending runs of the previous version are
skipped. A run is also skipped if the order changes customer, stops matching the filters or moves to
another date for a reminder. The settings page shows why. A mail needs a recipient and a working
mail server. You can keep draft text on an alert without choosing a recipient.

<HowItWorks />

## How it runs

What starts an automation queues a run in the same transaction. Once that has committed the run is
carried out as the system: first the status and the alert, then the mail. A run is claimed before it
starts, so a mail never goes out twice. The daily run queues those of a date, at most once per order
and date, and catches up on two missed days.

<DocsPointer doc="docs/agents/orders.md" section="Statuses of the tenant's own" />
