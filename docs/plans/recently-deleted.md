# Recently deleted: restoring for up to a month

Follows [undo-groundwork.md](undo-groundwork.md), which already keeps every deleted order, unit,
customer, engineer, contract, material and category as a `deletion` with its rows. That plan keeps them
ten minutes; this one makes it 30 days and lets managers and customer service restore them. This is an
outline: write the implementation plan when the groundwork is merged. Background:
[extras-fable.md](../reviews/undo/extras-fable.md) and
[extras-astra.md](../reviews/undo/extras-astra.md).

## Decided

- **No `deletedAt`.** Rows are kept apart, so no list, report or module has to leave them out.
- **30 days**, then gone for good. The existing daily run does it, files included. A weekly or monthly
  job would keep data up to 37 days or two months.
- **The user's Undo stays 30 seconds.** Restoring is separate, for other people. The first to put a
  record back uses the deletion up.
- **A page "Recently deleted"** for managers, in their own tenant: what, who deleted it, when, until when
  it can come back. Restore, and Delete for good.
- **Customer service** can do the same for a tenant, and it's logged with who did it and why.

## What a restore does

It puts the rows back with the same ids and logs its own entry. It's as close as today allows, not a trip
back in time, and it's refused with a reason when:

- a serial number, SKU or other unique value is in use again;
- what it belongs to is gone. If that was deleted too, the message offers to restore it first;
- there's too little stock for an order's lines, which it takes at today's level;
- a migration changed its table and didn't convert the kept row.

Unlike Undo, it doesn't mind that modules were switched on or off, or that something was logged since. No
mail is sent. Portal access and account links don't come back by themselves: the page says so.

## Settle before raising `KEPT_FOR` to 30 days

- Add a guard before raising `KEPT_FOR`. File tables are recognised by the column name `object_key`.
- How should optional links survive separate restores? Delete an order, then the unit whose
  maintenance plan named it as its last order. Restore the order first and the plan is absent
  when Undo reconnects it. Restoring the unit brings back a plan without that link. The daily
  run can create a duplicate order.
- What should happen to authorship? A kept note or photo still names its author after their
  account is removed. The missing foreign key target blocks the whole restore.
- Which save checks must run again? Restoring rows skips checks made only on save. A contract
  can overlap one saved meanwhile for the same unit, and two materials can share a name.

## Personal data

A deleted customer's or engineer's data, signatures and photos stay up to 30 days. So "Delete for good"
has to work, files included, before the 30 days are switched on, and the privacy text has to say it.

## Order of work

1. Restore as a server function, with its refusals and isolation tests; `subjectStates()` counts a
   restored record as there again.
2. The page, with Delete for good; its wiki page in both languages.
3. Access for customer service.
4. `KEPT_FOR` to 30 days, after measuring how much a month of deletes takes. The whole app is one Durable
   Object, with a size limit for all tenants together.
5. Then the parts with a removal of their own: a site, a document, a photo, a component.

## Still to decide

- How customer service gets into a tenant: always, or only after the tenant's manager allows it.
