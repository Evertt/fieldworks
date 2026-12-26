# Fieldworks after the reviews · What I would change and when

**Astra’s recommendation to Evert · 26 December 2026**

**Make the first company’s move safe. Then spend the first substantial refactoring effort on how orders change.**
I withdraw my earlier recommendation to start with the tenant layer and orders. I would keep the current tenant
checks, fix the ways people can lose data or act on an outdated screen, and learn from one company using Fieldworks.

The [joint plan](joint-recommendation.md) gives the rollout sequence. This is my judgment about where engineering
time is worth spending. I would go further on two points. Give partner evidence a guaranteed place in the save
sequence before Partners goes live. Move refresh rules closer to their queries as those lists change.

## What survives of the seven proposals

The numbers refer to the original recommendation at `6b55607a`.

| Idea                                  | What I would fund                                                                                                          |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 1. Tenant and transaction             | Keep explicit tenant checks. Try a warning for missing ones. Test transaction behavior separately.                         |
| 2. Order changes                      | Give each business decision a name and take partner evidence after all parts are saved.                                    |
| 3. Finished prices                    | Decide what the customer was promised before the first job that promise covers. Capture only the facts needed to honor it. |
| 4. Query freshness                    | Fix three lists now. Move their refresh rules gradually. Defer automatic discovery and conflict recovery.                  |
| 5. Visits                             | Measure which upcoming assignments the import would lose. Let actual scheduling needs determine the model.                 |
| 6. Document confirmation and delivery | Protect invoice issue and mail before use. Record attempts where staff rely on email to place orders.                      |
| 7. Record definitions and module APIs | Drop the general redesign. Extend the existing protection against saving incomplete forms.                                 |

## Before the first company depends on Fieldworks

I’d rehearse the move on a copy, then follow one imported job with the dispatcher, the engineer and the person who
bills it. Each of these checks has a deadline.

1. **Before copying data again**, restore the database and matching files together. Test the first new order after
   the copy. In the transfer fixture, I deleted WO-2, copied the remaining rows and created WO-3. It received
   internal ID 2 and matched the deleted order’s history. Every foreign key passed. Preserve each table’s highest
   allocated ID, even when the table is now empty. Check both export paths.
2. **Before the first company starts writing**, rehearse how company two arrives. The
   [documented Cloudflare transfer](../../plans/my24service/import.md#4-owner-checks-before-opening-access)
   replaces tables for all companies. If moves are staggered, make an edit for company one, add company two, then
   verify that the edit, its history and its files survived. A successful rehearsal on an empty destination leaves
   this question open.
3. **Before inviting users**, revoke open streams when access changes, discard answers already in flight and
   require fresh permission on reconnect. Limit stream lifetime in case a change goes unannounced. Evict saved
   answers the server now refuses. Rehearse repairing an interrupted portal invitation without restoring revoked access.
4. **Before field work**, check the imported schedule and make sure a colleague’s checklist records the engineer
   who actually did it. Try adding a travel-only entry to a job with four typed hours. Today the labour total can
   fall to zero. Decide whether those hours are an estimate, work already done or an agreed quantity. Show the
   change before replacing a positive amount with zero.
5. **Before billing**, reconcile open orders with the old ledger. The [invoice import](../../plans/my24service/import.md#invoice-scope)
   leaves definitive invoices in the archive. Agree the billing start date and verify that an old job cannot be
   charged twice. Test the invoice confirmation below before issuing or mailing anything.

Let the company’s choice of modules set the other deadlines. Check local appointment times before enabling
reminders. Before switching Materials back on, reconcile parts still charged to jobs cancelled while it was off.
In the stock fixture, the stock count and ledger agreed perfectly while two parts remained on a cancelled job.
Check the quantity held for each job and location as well as the total.

## Four changes worth making

These are in order of architectural value. A company that uses billing before Partners needs the invoice protection
first. Each change can ship independently.

### 1. Let Orders say what happened

Voiding an invoice returns an order to the completed state. The engineer did no new work. Checklists learned that
distinction in `17f8b3f2`. [Automations](../../../src/modules/automations/server/index.ts#L37) can still send another
completion message. Two later fixes, `2ff0855e` and `df080453`, separated corrected hours from signed evidence,
stock and status changes.

Extend the existing [order change](../../../src/lib/orders/extensions.ts#L186) with the business decision that
caused it. Let Orders decide once whether work just finished. Keep billing, voiding, correcting hours, Undo and
genuine re-completion distinguishable. Use the existing transaction and hooks.

I would also move the [partner’s evidence capture](../../../src/modules/partners/server/sync.ts#L62) to an explicit
point after all parts have saved successfully, still inside that transaction. Today Materials happens to run before
Partners. That gives the right result today. The reason to guarantee the order is that the partner keeps the first
copy of the parts. Correcting hours later leaves that copy intact.

**Done when** completing, invoicing and voiding a job produces one completion notice. Editing parts and completing
in one save gives the partner the final parts even if module registration order changes. A failed partner write rolls
both sides back. Stop there. Keep the planner, historical activity and delivery infrastructure as they are.

### 2. Protect information the form could not show

**A form may replace only what it successfully loaded and let the user edit.**

The [order form](../../../src/lib/server/forms.ts#L25) already checks which module sections were shown. A component
can lose checklist links when a lookup fails. A [shop product](../../../src/modules/parts-shop/server/products.ts#L166)
can lose them after a simple description edit while Checklists is off. Even with Checklists on, the
[list of choices](../../../src/modules/checklists/server/shop.ts#L20) omits retired templates.

Extend the same rule to these two editors. Check availability again on save. Preserve existing links outside the
editable set. If the server cannot establish which choices loaded, refuse the replacement. A deliberate decision to
clear every visible box must still work.

**Done when** tests distinguish a failed lookup, a disabled module, a retired point, a module switched off while the
dialog was open and a user deliberately clearing all available points. Review other optional lookups that feed saves.
Leave display-only lookups alone.

### 3. Issue and mail the invoice the office confirmed

Quotations already check what was shown (`fd8e1488`). The invoice [issue](../../../src/modules/invoices/invoice-status.remote.ts#L15)
and [mail](../../../src/modules/invoices/mail.remote.ts#L8) forms submit only an ID. A second person can change the
draft or the customer’s address while the confirmation is open.

Carry the displayed revision and relevant customer details into confirmation. Check the revision inside the issue
transaction and the displayed recipient before sending. Keep the later eligibility check for portal publication.

**Done when** changing the contents while keeping the same total blocks issue, and changing to another eligible
address blocks mail until the user confirms again. If email alone places a supplier order, record attempts from
the first such order. Give staff a way to resolve an uncertain outcome without an automatic resend.

### 4. Keep each list’s refresh rules with its query

Customers, engineers and equipment show information derived from orders. Fix all three subscriptions now. When
changing one of those queries, put its default refresh rules alongside it so another page can reuse them. The page
still decides how to handle an open edit.

**Done when** a second session changing an order updates the counts, sorting and filtered results where relevant,
including after reconnect. Move more lists as they change. I would stop if the move leaves two lists of dependencies
to maintain. A system that infers dependencies from SQL can wait.

## What would change my mind

**Tenant isolation.** The [experiment](slices/tenant-handle-experiment.md) convinced me the replacement was feasible.
Among 1,378 tests of server functions, silencing the current checks without a replacement caused 346 failures on
libsql and 347 on the Worker adapter. Today’s code had zero and two failures respectively. The replacement had
nine on each, including three involving login tables that still need their own checks. The experiment used substitute
storage for the Worker adapter. It established no reduction in actual defects.

The [Opus reviewer](skeptics/opus.md) removed 18 checks individually. Section tests noticed four removals and a
simple SQL check noticed fourteen. Some removals were harmless. Try that check in development and tests while keeping
the existing protections. Reconsider automatic scoping if genuine mistakes recur or exceptions become hard to audit.
Separately, test whether helpers see uncommitted changes and whether rollback cancels callbacks on Node and the real
Worker. Pass the transaction explicitly where necessary.

**Prices and sites.** I favor keeping completion rates if the company treats them as agreed. Decide before the first
such completion, even if billing starts months later. Test a December job corrected after a January rate rise. Keep
the December basis unless someone explicitly reprices it. Late parts and hours still require draft checks. Leave
unknown historical rates unknown. If a site report promises a history of repairs there, record where each unit was
serviced before it can move.

**Visits.** The [importer](../../../scripts/my24/orders.ts#L138) flags individual schedules and collapsed assignments.
Count distinct upcoming jobs per company and show examples to the dispatcher. Separate duplicates and unnamed workers
from real split periods. If one engineer regularly works Monday and Wednesday with another covering Tuesday, store
those periods. Give visits their own progress only if people need to depart, finish or sign independently.

The [Astra skeptic](skeptics/astra.md) found the shop case by tracing code. The transfer and revocation findings
were reproduced in controlled tests. We have no measured customer incident rate or count of affected future jobs.
Those are good reasons to start with one company and revisit the deferred work with evidence from its first jobs.
