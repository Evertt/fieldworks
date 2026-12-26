---
title: Partner companies
summary: Ask another company to do a job and follow its progress from your own order.
section: modules
order: 14
status: built
covers: [module:partners]
---

<script>
  import HowItWorks from "#wiki/parts/how-it-works.svelte";
  import DocsPointer from "#wiki/parts/docs-pointer.svelte";
</script>

## Connect the companies

Both companies enable Partner companies in Settings. A manager opens `/partners/settings` and
gives the other manager the company code. Enter that exact code to send a request. The recipient
can accept or reject it. The sender can withdraw it. Either manager can end the partnership.
That withdraws orders still awaiting acceptance. Accepted jobs continue and finished work stays visible.

## Share a job

Choose **Send to partner** on an open order (under **Add**, or on the card of its partners once it was sent), pick a company and add a message describing its part of the work. Repeat for another company or after a refusal.
The partner gets the customer contact, job addresses, units and work description. The meeting address goes along even without units. Private site notes and unrelated branches stay with you. Their office
can accept, plan or reject the job with a reason. Follow their order number and progress on
your own order. Withdrawal also recalls forwarded orders if nobody has set out yet.

Until dispatch, changes to the description, priority and day follow the job. Both offices use Amsterdam time for this day. Moving the day keeps the partner’s start time and duration. If the partner
changed the same field, both offices see a warning. Agree on the value and edit the copy to match.
An accepted order can go to a third company. Each office shares with its immediate neighbour.

## Return the work

Write a **Note for the sender** on the received order. Regular notes stay internal. On completion
the sender sees the hours, the dedicated note, signatures, materials used and selected photos. Materials are for information only. Prices and stock stay separate. Choose **Share photo** to send a copy at completion or immediately afterwards. Sent copies cannot be recalled. The sender checks the result and chooses **Complete our order**.

If the partner corrects registered time after completion, the sender sees the revised hours. The original signatures and photo references stay in place.

<HowItWorks />

## How the link works

Each company keeps a local `partner_share` beside its order. A paired key connects the two.
The recipient remembers the customer and site per sender. A serial number already at a different
site stops the transfer. The `orders.saved` hook updates both sides in one transaction, after every module has saved its part of the order, so a finished job's parts are complete. After completion, `orders.hoursChanged` updates just the hours.

<DocsPointer doc="docs/agents/tenancy.md" section="Partner companies" />
