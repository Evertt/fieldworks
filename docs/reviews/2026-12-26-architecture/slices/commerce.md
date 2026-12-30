# Commerce slice: money, stock and business documents

Reviewer `commerce`, commit f29e6e3c, read-only. "Observed" means read in the code at the reference; nothing was run against the app. Counts are of app code without tests, seeds or generated files unless said otherwise.

**Thesis.** The slice has two good ways to treat an amount: derive it while it can still change, and post it once when it can't (the stock ledger, the wallet, a partner's closed year, an issued invoice's lines). An order's price, the amount everything else hangs on, is neither. It is derived again on every read, forever, from settings that keep changing. Most of the difficult code in invoicing exists to reconcile that with documents that do get posted.

---

## 1. How the slice really works

### State and owners

| Fact                      | Where it lives                                                                                                       | Who writes it                                                                | Kind                  |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------- |
| Hours on an order         | `order_time`, summed into `order.laborHours`                                                                         | `addUp()` in `src/lib/orders/server/time.ts`                                 | stored sum            |
| Parts on an order         | `order_line` + `order_line_location`, and `loose_part`                                                               | `changeLines()`; `saveLoosePart()`                                           | records               |
| Stock                     | `stock_movement` (append-only) + cached `material.stock`                                                             | only `moveStock()` (`materials/server/stock.ts:82`)                          | ledger                |
| What an order costs       | nowhere                                                                                                              | `priceOrders()` (`src/lib/orders/server/pricing.ts:59`) computes it per read | derived               |
| Rates                     | `engineer.hourlyRate`, `charge_settings`, `contract.level`, constant `STANDARD_HOURLY_RATE = 8500` (`pricing.ts:13`) | their own forms                                                              | undated settings      |
| What a customer is billed | `invoice_line` (copied when put on the draft)                                                                        | `createDraft()`, `updateAmounts()`, `keepAmounts()`                          | copy, then frozen     |
| What is owed              | invoice total less issued credit notes, `status = paid`                                                              | `settlement.ts`                                                              | derived + a flag      |
| Parts credit              | `partner_wallet_entry` (append-only) + cached `remaining`                                                            | `addEntry()` (`partner-programme/server/wallet.ts:101`)                      | ledger, replayed      |
| What suppliers cost       | `order_purchase` (core, free text), `purchase_line.unitCost`, `material_supplier.unitCost`                           | three places                                                                 | not used in any price |

### Who decides what

- **What is it worth?** `priceOrders()`, one place: labour at the lead engineer's rate, plus `orders.costs` (materials, charges), plus `orders.adjustPrices` (contracts), clamped at zero. This single owner is a real strength.
- **What is billable?** `invoices/server/billable.ts`: completed orders not on a live invoice, plus `invoices.billableItems` (contract months) not billed yet by `reference`.
- **When is it final?** Nobody. That is the gap.

### One order, from planning to a credit note

```
quote ─plan─▶ scheduled ─start─▶ in progress ─complete─▶ completed ─(draft)─▶ issue ─▶ invoiced ─▶ paid
                 │ takes stock        │ parts, hours          │ price is live      │ lines frozen   │ credit note
                 │ (moveOrderStock)   │ (saveFieldLines,      │                    │ order's own    │ against lines,
                 ▼                    ▼  addUp)               ▼                    ▼ price still    ▼ own series
            shortage refuses     loose part without      hours, loose parts and   live
            the planning          price → `open`         ANY rate change it
```

Interrupted:

| Interruption                                                  | What happens (observed)                                                                                          | Verdict                                                                                                                          |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Stock runs out while planning                                 | `StockShortage` → `Refused`, the transaction rolls back, the planner reads "Only 3 pcs of …"                     | Atomic. But a job can't be planned for next month while its part is on order. The wiki documents the refusal; see opportunity 4. |
| A part or hours are added while on a draft                    | `changedOrders()` finds it on the next read; issuing is refused until **Update amounts** or **Keep old amounts** | Safe, at the cost of about 270 lines and a persistent user decision                                                              |
| A rate changes after completion, order on a draft             | Same notice                                                                                                      | Safe                                                                                                                             |
| A rate changes after completion, order **not** on a draft yet | Billed at the new rate. No notice: there is nothing to compare with                                              | Silent                                                                                                                           |
| A rate changes after the invoice was issued                   | The invoice keeps its lines; the order's page, lists, dashboard, customer revenue and budget show a new amount   | Two answers for one amount                                                                                                       |
| The invoice mail fails                                        | `deliverMail()` runs first, outside the transaction; failure is `Refused`, nothing recorded, try again           | Good                                                                                                                             |
| The purchase mail fails                                       | The order is `ordered`; a toast says "Send it yourself"; the page has no way to mail it again                    | Documented ("said to the user, not retried"), but nothing on the record says so                                                  |
| Two people bill the same order                                | `alreadyBilled()` again inside the serialized transaction                                                        | Good                                                                                                                             |
| Order changed after invoicing                                 | Refused (`isEditableOrder`); void puts it back to completed                                                      | Good                                                                                                                             |
| Paid invoice wrong                                            | `paid` is final; a credit note against its lines, never more than what's left                                    | Good                                                                                                                             |

---

## 2. Documents side by side

|                      | Invoice                                         | Credit note                        | Quotation                                                     | Purchase order                                                              | Shop order                                       | Partner bonus year                | Contract fee           |
| -------------------- | ----------------------------------------------- | ---------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------- | ---------------------- |
| Statuses             | draft, sent, paid, void (+ overdue derived)     | same                               | draft, sent, replaced, accepted, rejected (+ expired derived) | draft, ordered, received, cancelled                                         | placed, confirmed, shipped, delivered, cancelled | closed, then a choice             | none: derived by month |
| Transitions held in  | `nextStatuses` (`invoice.ts:50`) + `changing()` | same                               | inline `if`s (`offers.ts:187, 250, 284`) and in the page      | `find(tx, id, status)` (`purchases.ts:203`) + an inline `if` for cancelling | `steps` table (`parts-shop/model.ts:54`)         | `isNull(choice)` (`close.ts:284`) | n/a                    |
| Who                  | office                                          | office (or the programme makes it) | office; the customer decides                                  | office                                                                      | customer places; office steps                    | manager or partner                | n/a                    |
| Number               | `INV-` at draft                                 | `CN-` at draft                     | `Q-` shared by versions                                       | `PO-` at draft                                                              | `SH-` at placing                                 | none                              | `reference`            |
| Lines                | table                                           | table, refer to invoice lines      | JSON on the row                                               | table                                                                       | table, with SKU and name copied                  | none                              | one computed item      |
| VAT                  | one rate, on the subtotal                       | the invoice's rate                 | per line, rounded per line                                    | none                                                                        | zero (open question)                             | none                              | the invoice's          |
| Refuses a stale view | **no**                                          | **no**                             | version + address                                             | version + supplier's version                                                | compare-and-swap only                            | compare-and-swap                  | n/a                    |
| Stock                | none (order: `invoiced` still holds)            | none                               | none until its order is planned                               | receipt                                                                     | reserve on placing, release on cancel            | none                              | none                   |
| Orders               | completed ⇄ invoiced                            | none                               | creates one                                                   | none                                                                        | none                                             | none                              | none                   |
| Money                | owed                                            | taken off, or refunded             | none                                                          | last cost remembered                                                        | wallet spend / reversal                          | wallet award, or a credit note    | on an invoice          |
| Mail                 | link; sent, then recorded                       | none                               | link; recorded, then sent                                     | text; recorded, then sent; no resend                                        | none                                             | none                              | n/a                    |
| PDF                  | `documentView()` + pdf-lib                      | same                               | browser print of its own markup                               | browser print of its own markup                                             | none                                             | none                              | n/a                    |
| Correcting           | void, or credit note                            | void                               | new version replaces                                          | cancel what's outstanding                                                   | cancel before shipping                           | never                             | edit the contract      |

**Is there one `defineDocument`?** No. Tried on the invoice and the purchase order:

- The invoice moves _other_ records (many orders, its credit notes), fixes a VAT rate and is owed.
- The purchase order's status follows from its lines (`received` once nothing is outstanding; cancelling after a partial receipt also ends as `received`), its counterparty is a supplier, and it has no VAT.
- A definition covering both needs hooks for every step, so a reader would have to reconstruct the algorithm from callbacks.

What they do share is smaller and sharper: a **move** (find, check the status, check it is as shown, write, log), a **sheet** (parties, dates, lines, totals, closing → page and PDF) and a **dispatch** (who got it, when, did it go out). Three primitives, each used alone. See opportunity 2.

(`defineDocuments` is already the kit's name for a record's files, so these need other names.)

---

## 3. State machines in the slice

| Machine                                  | Form                                                 | Same table form?                                                    |
| ---------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------- |
| Order (`src/lib/orders/lifecycle.ts:69`) | table by verb: by, from, to, action, refusal         | the model to follow                                                 |
| Invoice, credit note                     | table by status, no verb                             | yes: issue, pay/settle, void                                        |
| Quotation                                | three inline checks on the server, three in the page | yes: send, revise, accept, reject. `expired` stays derived          |
| Purchase order                           | an expected-status argument and an inline check      | yes, with a `to` of two statuses chosen by the effect               |
| Shop order                               | table by step                                        | yes, already almost the same                                        |
| Partnership (`partners/model.ts:16`)     | `choices()` switch + `outcome` map                   | the table yes, the server part no: it moves two rows in two tenants |
| Partner share (`partner_share.status`)   | mirrors the other company's order                    | **no**: a projection, not a machine                                 |
| Bonus year                               | nullable `choice`                                    | not worth it: one move                                              |
| Contract status                          | derived from dates                                   | no                                                                  |

Two details the comparison shows. Three of these claim their row with a compare-and-swap (`parts-shop/server/orders.ts:238`, `offers.ts:296`, `close.ts:284`) although transactions are already serialized (`src/lib/server/db/serialize.ts`, one Durable Object in production). Others rely on the serialization. Both are correct; the difference carries no meaning, and a reader has to work that out.

---

## 4. Repeated solutions

| Underlying problem                | Implementations                                                                                                                                                                                                                                                                                                                                                | Shared                                                                                          | Must stay different                                   | Share instead, owner                                             | Goes away                                                                    | Risk                   |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------- |
| What was this order worth?        | 11 calls of `priceOrders()` in 10 files: `order.remote.ts:79`, `order-list.remote.ts:68`, `list-sql.ts:155`, `work-check.ts:178`, `customers.remote.ts:172`, `customers/detail/activity.remote.ts:49`, `budget.ts:108`, `service-history.remote.ts:42`, `billable.ts:68`, `dashboard.remote.ts:70` and `:183`. Labour alone again in `engineers.remote.ts:196` | each selects the same 6 facts, joins the engineer for the rate, adds `withUnitIds()`, then sums | the order's page wants the items                      | `pricesOf(ids)` in `orders/server/pricing.ts`; later posted rows | the repeated select and join in 11 places                                    | low                    |
| Keep a copy of a price in step    | `changedOrders()`, `importedLines()` (50 lines), `keepAmounts()`, `updateAmounts()`, `ownChangedOrders()`, `refuseMoved()` (100), `changed-orders.svelte` (86), `keptTotal`, `refuseUnpriced()` in materials                                                                                                                                                   | reconcile two versions of one amount                                                            | an order moved to another customer is a separate rule | post the price once                                              | see opportunity 1                                                            | product decision       |
| A price agreed beforehand         | a quotation's price (kept only on the quotation), `keptTotal`, imported invoice lines recognized through `import_record`                                                                                                                                                                                                                                       | "this amount was agreed, don't calculate"                                                       | who agreed it                                         | an agreed price on the order                                     | 2 mechanisms, and "compare it with the quotation" by hand                    | product decision       |
| Move a document                   | section 3: 5 forms                                                                                                                                                                                                                                                                                                                                             | find, check, write, log                                                                         | what each move does                                   | `defineMoves()`, core                                            | 5 small machines                                                             | medium                 |
| Act on what was shown             | quotation: version + address; purchase: two versions; work order mail: customer + address + version; invoices: nothing                                                                                                                                                                                                                                         | refuse if it changed                                                                            | which second record counts                            | part of a move                                                   | the omission in invoices                                                     | low                    |
| Send a document and know it went  | invoices `mail.ts:49` (send, then record), quotations `offers.ts:270`, purchases `purchases.ts:326`, work order `signed-mail.ts:94/100`, maintenance `automatic.ts:89` (console only), automations `claimRun()` `engine.ts:182` (persisted, pessimistic)                                                                                                       | recipient, content, outcome                                                                     | a courtesy mail needs no trace                        | a `dispatch` row, core mail                                      | 4 meanings of "sent"                                                         | low                    |
| A document's sheet                | `documentView()` + `billing-document.svelte` + `document-pdf.ts`; `quotations/sheet.svelte` (119); the print markup in `purchasing/[number]/+page.svelte`; work order page and PDF                                                                                                                                                                             | letterhead, party, dates, lines, totals                                                         | signature, optional lines, received column            | `documentView()`'s shape, moved to core                          | two hand-made print layouts; quotations and purchases get a PDF              | low                    |
| Subtotal of a document in SQL     | `invoices.ts:189`, `credit-notes.ts:108`, `:344`, `api/credit-notes.server.ts:81`, `purchasing/server/list-sql.ts` `purchaseTotal()`, `quotations/server/list-sql.ts:40` `totalSql()` (over JSON, held to `totals()` by a spec)                                                                                                                                | sum of line amounts                                                                             | VAT rule                                              | the four of invoicing: one subquery                              | 3 copies                                                                     | low                    |
| Editable line list                | `purchase-fields.svelte`, `quotations/edit-fields.svelte`, `order-lines-field.svelte`, `field-materials-form.svelte`, each with a `line-row.ts` or its own row type                                                                                                                                                                                            | pick a material, take its price, quantity, euros ⇄ cents, remove, add                           | optional/VAT/kind; place; no prices for engineers     | a `<LineFields>` with snippets for extras                        | part of four editors (not counted)                                           | medium: layouts differ |
| A part used on an order           | `order_line` and `loose_part`                                                                                                                                                                                                                                                                                                                                  | name, quantity, unit, price, who may change it                                                  | stock                                                 | one record; opportunity 3                                        | one of two write paths                                                       | medium                 |
| Set stock aside for something     | order: `moveOrderStock()` reconciles to a target; shop: `reserveStock()`/`releaseStock()` loops, with the shop's number in the free-text `note`                                                                                                                                                                                                                | "this source should hold these lines"                                                           | none found                                            | `hold(tx, source, lines)`; opportunity 4                         | `cancelParts()`' loop, one of two shortage errors                            | low                    |
| Which credit did this spend take? | `replayWallet()` in memory on each write and each page; `remaining` written back to every changed row                                                                                                                                                                                                                                                          | FIFO by expiry                                                                                  | none                                                  | decide once at write; opportunity 4                              | `replayWallet()` to `creditLeft()` (87 lines counted) and `keepCreditLeft()` | medium: a backfill     |
| What did we pay?                  | `order_purchase` (supplier as free text), `purchase_line`, `material_supplier`                                                                                                                                                                                                                                                                                 | supplier, amount                                                                                | a bill for one job isn't stock                        | link the first to `supplier` when purchasing is on               | nothing now; no margin per order is possible today                           | product                |

---

## 5. Major opportunities

### 1. Price an order once: post it when the work is done

**Observed.**

- `priceOrders()` takes no notice of status. An invoiced order is priced again on every read from the engineer's rate of today, the charge settings of today, and the contracts and modules of today. The order's page says "An invoiced order stays as it was invoiced" (`orders/[number]/+page.svelte:98`); its total doesn't.
- `removeContract()` has no blockers, because "Nothing refers to a contract" (`contracts/server/saving.ts:113`). By the pricing rule, deleting an expired contract makes every order it covered full price again: past revenue rises, and completed orders not yet on an invoice become billable in full.
- Contracts can't tell costs apart. Premium includes "every cost the tenant's modules add to an order: today, its materials" (`coverage.ts:17`). Charges was added in December (076bc9d7), so Premium now also gives away travel, kilometres and the call-out fee, while the label still says "Labour and materials".
- A total can't be sorted, and filtering prices up to 10,000 orders in memory (`plan.ts:111`, `list-sql.ts:141`).
- Five commits of 26 December are this problem: 6dcba63e, 7e94c06e, 5278cf5a, f9a91ca3, 430dd1d8 (the last one in part).

**The written reasons, quoted.**

- `wiki/modules/charges.md`: "The current rates apply whenever the office prices an order. An issued invoice keeps its amounts."
- `module-dependencies-4-materials.md`, decision 6: "While it's off, prices leave the materials out (core asks only the modules that are on) … When it's switched on again, prices include them again."
- `table-query.md`: "Filtering a SQL column instead would disagree with the table, and working the modules' rules out again in SQL would have to match their code exactly, forever."

These hold for an open order, whose price is an estimate. For finished work the product itself already argues the other way: **Keep old amounts** exists "for work done before a rate went up" (`wiki/modules/invoices.md`). The third reason disappears when the column is what the table shows.

**Root cause.** Price is modelled as a function of settings, with no moment at which it becomes a fact.

**Design.** Keep `orders.costs` and `orders.adjustPrices` as they are. Add the moment.

```ts
// core schema: the price of a done order, as lines
order_charge: { orderId, position,
  kind: "labour" | "material" | "travel" | "callOut" | "extra" | "included" | "agreed",
  module, key, label, detail, quantity, unitPrice, amount, open /* why not final, or null */ }

// orders/server/pricing.ts
export const pricesOf = (ids, { items }) => …      // done: the rows; open: priceOrders() as now
export async function settlePrice(tx, orderId) …   // done: replace the rows; otherwise delete them
export const orderTotalSql = …                     // done orders, in SQL
```

- `settlePrice()` is called by the few writers of an order's own facts: `writeDecision()` and `finish()` in the lifecycle, `addUp()` for time, `changeLines()`, and `saveLoosePart()`/`removeLoosePart()`. Changing a _setting_ calls nothing.
- `OrderCost` gets a `kind`. A contract level then lists kinds, and "Premium includes travel" becomes a decision someone makes.
- On a repost the invoices module replaces that order's lines on its draft, in the same transaction. `issueInvoice()` takes the version it was shown (opportunity 2), so nobody issues an amount they haven't seen.
- **Agreed price.** An order may carry agreed lines, which replace the calculation. A fixed-price quotation writes them on acceptance; the importer writes them for amounts agreed elsewhere; the office may set one by hand. Today's behaviour ("The invoice still follows actual work and the tenant's billing rules") stays the default for a quotation that is an estimate.

**One change, before and after: rates go up on 1 January.**

|                                            | Now                                                                                                        | Proposed                     |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Work finished in December, on a draft      | notice per order, the office chooses per draft, `keptTotal` remembers                                      | December's price             |
| Work finished in December, not on a draft  | billed at January's rate, without a word                                                                   | December's price             |
| Last year's revenue, budgets, unit history | all rise                                                                                                   | unchanged                    |
| What a developer must know                 | every reader is live; drafts reconcile; imported lines don't; kept lines don't until the total moves again | done = rows, open = estimate |

**What disappears** (counted): `importedLines()` and `changedOrders()` (50 lines), most of `refuseMoved()`…`updateAmounts()` (100, of which `refuseMoved()` stays), the check in `issueInvoice()`, `changed-orders.svelte` (86), two remote functions, `keptTotal`, `refuseUnpriced()` in materials: about 270 lines, plus most of `changed-orders.spec.ts` (355). The five readers that only want done orders become a SQL sum.

**Least convenient cases.**

- _Completion undone_: the rows go; it's an estimate again.
- _Hours corrected after completion_: `addUp()` already runs inside the transaction and calls it.
- _A contract entered late, backdated_: today it takes effect by itself. Then it would need **Price again** on a completed order. This is the real loss, and a product decision.
- _The office keeps the old amount after a part was added_: an agreed price, or a line on the invoice.
- _A module switched off_: finished orders keep their price. This changes decision 6 for done orders only.
- _Labels in two languages_: rows store text as invoice lines do. The page can label by `kind` and fall back to the text.

**Trade-offs.** A stored value that must follow its facts: five writers. A property test holds it (after any change to a done order, `pricesOf()` equals a fresh `priceOrders()`; after any change to a setting, it equals what it was). A backfill: invoiced orders from their invoice lines, completed ones from today's price.

**Rejected.**

- _Dated rates_: needs dates on engineers, charges, contracts, coverage and modules, and still recomputes.
- _Freeze only when invoiced, from `invoice_line`_: smaller and safe, but leaves work billed at a later rate, and tenants without invoicing.
- _One `charge` table for orders and contract fees, claimed by invoices_: a contract month is a pure function of the contract, so deriving it by `reference` is better; and a voided invoice must keep its lines while its orders are billed again, so claims can't replace lines.
- _Store the estimate of open orders too_: needs a repost on every settings change, which is the synchronization problem again.

**First step without any product decision:** `pricesOf(ids)`, so callers stop assembling the facts. **Confidence: high** on the problem, **medium-high** on the design. What would raise it: ask the owner whether finished work should follow a later rate, and a count on the staging data of orders whose price differs from their invoice.

### 2. Moves, a frozen sheet and a dispatch for every document

**Observed.**

- _As shown._ A quotation refuses to be sent if it or the customer's address changed since it was shown. A purchase order does too. Issuing an invoice posts only its `id` (`invoice-status.remote.ts:15`), and so does mailing one, though its dialog shows an address. A colleague's line added in between is issued unseen; the page only shows a notice. The kit already asks for this ("What else it showed and acts on (the address of a mail) it posts too"). The document with the most consequences is the one without it, because each module assembles the guard itself.
- _Issued isn't frozen._ An issued invoice takes the customer's name, contact and address (`invoices.ts:134`) and the company's letterhead live. Deliberate: "Work orders, quotations, invoices and credit notes use the current details, even when reprinting older documents. Keep the original PDF if you need a copy as issued." (`wiki/across/company.md`).
- _Sent means four things._ See the dispatch row in section 4.

**Why challenge the written reason.** It asks the user to keep the original outside the system, which nobody is told at the moment it matters; and a customer reading last year's invoice in the portal gets one that was never sent. EU VAT rules ask that an invoice's content stays intact while it's kept (Directive 2006/112/EC, article 233; worth checking with the owner's accountant). The fix is one column.

**Design.**

```ts
// src/lib/moves.ts, isomorphic: the order's table form, for all
export const invoiceMoves = defineMoves({
	issue: { from: ["draft"], to: ["sent"], action: "issued" },
	pay: { from: ["sent"], to: ["paid"], action: "paid" },
	void: { from: ["draft", "sent"], to: ["void"], action: "voided" },
}); // → can(verb, status), refusal(verb, doc)

// server: owns find → can → as shown → effect → write → log
export const issueInvoice = (input: { id: number; version: number }) =>
	move(invoices, "issue", input, async (tx, found) => {
		await invoiceItsOrders(tx, found); // what only an invoice does
		return { set: { issuedOn, dueOn, vatRate, issuedAs: partiesOf(found) } };
	});

export const receivePurchase = ({ id, version, ...came }) =>
	move(purchases, "receive", { id, version }, async (tx, found) => ({
		to: (await takeIn(tx, found, came)) ? "received" : "ordered",
	}));
```

- `version` is required by the type. The button asks `can()`, the server asks the same.
- `issuedAs` is a JSON column with both parties and the letterhead (the logo by a hash). `documentView()` reads it once a document is issued.
- `dispatch(tx, { subject, to, mail })` writes a row in the transaction as _failed_, sends after the commit, then marks it _sent_. That is automations' `claimRun()` order, which survives a crash. The document's page shows the last one with **Send again**. A purchase order gains the resend it lacks.
- `documentView()`'s shape (title, parties, dates, lines, totals, closing) moves to core. Quotations and purchase orders describe themselves in it and get a page, a PDF and an attachment from the same code.

**Each keeps for itself:** what a move does to orders, stock, wallet or credit notes; its line type; its VAT rule; its derived states (overdue, expired); versions (quotations).

**Least convenient case: the quotation.** Its customer makes the move, so `move()` takes a scope as `transitionOrder()` does; replacing is two moves (the old one `replaced`, a new draft) in one transaction; `expired` is a guard in the effect. It fits. The partnership doesn't, and stays out (section 3).

**Before and after: "invoices need a _disputed_ status".** Now: `invoiceStatuses`, `nextStatuses`, `canCredit`, `holdsCredit`, `isIssued`, `remainingOf`, a server function, a remote function, a refresh list, the page's `{#if}`s, labels. After: a status, two rows in the table, and the three rules that are really about owing. The buttons, refusal, log and guard follow.

**What disappears** (estimated, not counted). Five small machines, the find-check-write-log that each document's functions repeat, together some 150 to 200 lines; two print layouts, and with `refreshOnRecordChange()` also `invoice-refresh.ts` (47 lines, one of the two exceptions `live-by-subject.spec.ts` allows). The gain is less the lines than that a new document can't forget the guard.

**Trade-offs.** One more primitive to learn, next to `saveAndLog()` and `defineRemoval()`. If effects start to need the row half-written, it's the wrong shape. **Rejected:** `defineDocument()` (section 2); a library state machine (nothing here is concurrent or nested); snapshotting only the PDF (can't be read by the portal's page or searched, though storing it too is cheap).

**Confidence:** high for as-shown, snapshot and dispatch; medium for `move()`, which should prove itself on invoices and purchase orders first.

### 3. A part on an order is one record, whether or not you stock it

**Observed.** Two tables and two write paths for one idea.

- `loose_part` is a record: saved one at a time, checked by version, logged by `saveAndLog()`, an engineer's has no price until the office gives one. 115 lines.
- `order_line` is a row in a list that every save replaces. So the server must work out which row was which: `matchLines()` claims in three rounds, `linePrices()` runs in the browser and on the server, an ambiguous case is refused with "Reload the order and try again", ids are renumbered to keep the order, and `recordOrderLines()` diffs two lists by material. That's 59 lines in `model.ts`, 64 in `priceLines()`/`replaceLines()`, 91 in `recordOrderLines()`.
- The history shows the cost: d3011089 rewrote it as one cycle, then 816d7910 ("an order's line keeps its own price") and 94fe047d ("log a line's price that moves, refuse lines that may be either of two") repaired what follows from lines without identity.
- Everything that reads parts reads both: prices, work order, partners' parts, the engineer's page.

**The question from the brief: would a stock ledger remove `changeLines()`' complexity?** No. Stock already is a ledger, and `moveOrderStock()` is a reconciliation to a target, independent of how lines changed. The complexity is line identity. Likewise the stock policy in `orders.saving` is already small: `holdsStock(status)` and one call.

**Design.** One `order_part`: `materialId` or `name` + `unit`, `quantity`, `unitPrice | null`, `locationId | null`. `savePart(tx, order, input, by)` and `removePart()`, as loose parts have now, then `moveOrderStock()` for the order. The office edits parts on the order's page, in a card, as it already does for time, colleagues, photos, documents, supplier costs and loose parts. The order form keeps its list for a **new** order, where every row is an insert.

**Before and after: "an engineer may give a discount on a part".** Now: a column on `order_line` and on `loose_part`, both schemas, `linePrices()` and its twin in the form, `matchLines()`' notion of "same", `recordOrderLines()`, two editors. After: a column, a field, one editor.

**What disappears.** `matchLines()`, `linePrices()`, `priceLines()`, `replaceLines()`, `recordOrderLines()` (about 215 lines), one table, one editor, the merging in four readers. Of the 1,444 lines in the files involved I estimate 500 to 600 go. That's an estimate.

**Least convenient case.** Installed apps post the whole list without ids (`saveFieldMaterials`). Keep that function as an adapter that turns a list into saves and removes until the oldest app is gone; its ambiguity stays there, in one file. Second: moving stock between two lines when none is left takes two steps, the reduction first.

**Trade-offs.** Editing parts and other fields in one save is no longer one form: a change in how the office works, so a **product decision**. **Rejected:** a generic keyed diff for child rows, which still needs ids from every client and still diffs for the log. **Confidence: medium-high.**

### 4. Ledger entries that say which claim they settle

Both ledgers are sound: append-only, one writer, never below zero, checked in the transaction. Each lacks one key, and code grew around it.

**Stock has one number for two facts.** Observed:

- From _Scheduled_ on, an order's parts are booked as "Used on order", though they lie on the shelf until the job starts. A shop order's are taken off when it's placed, and shipping moves nothing.
- `countStock()` compares what someone counted with that reduced number (`detail/stock.remote.ts:46-60`) and books the difference. With 5 motors on the shelf of which 2 are for planned jobs, the app says 3, the counter enters 5, and 2 motors now exist twice. That assumes the parts of a planned job stay on the shelf until it starts; a workshop that sets them apart when planning counts right. Nothing on the page says that planned work holds 2.
- The shop offers `material.stock`, warehouse and vans together (`catalogue.ts:30`), and then reserves from the warehouse only, so it can refuse at checkout what it just offered.
- `toReorder()` knows what is low, not what planned or quoted work needs.

_Design._ A movement gets a `source` (type, id, label: the log's shape, already the app's way to point at any record) and an account, `free` or `held`.

```ts
hold(tx, source, lines); // what this source should hold now; [] lets go. moveOrderStock(), for anyone
use(tx, source); // held → gone: the job starts, the shop order ships
levelOf(material, place); // { free, held }, physical = free + held
```

A count compares with `physical`. The page says "3 free, 2 set aside". The shop calls `hold()` with its lines, then with none, and `cancelParts()` loses its loop. `purchase_line.received` should **not** be derived from this: imported purchase orders have received quantities whose stock is in the opening balance.

_First step without a schema change:_ derive what planned orders and open shop orders hold, show it, and count against the sum.

_A product decision this enables:_ plan a job whose part is still to come, as a shortage to be ordered instead of a refusal.

**The wallet doesn't say which credit a spend took.** So `replayWallet()` works out first-expiring-first again for every entry, on every write and every page; `keepCreditLeft()` writes `remaining` back to rows of an append-only ledger; a migration and its 204-line spec replay it once more.

_Design._ Decide at the moment of spending: one row per credit it takes from, with `lotId` (the entry that brought the credit in) and a shared `spendId`. What's left of a credit is a sum by `lotId`; giving back is the same rows negated; expiring is minus what's left.

_Goes:_ `replayWallet()`, `creditTaken()`, `creditLeft()` (87 lines), `keepCreditLeft()`, the `remaining` column, half of `walletSummary()`. _Least convenient case:_ a spend given back after its credit expired. The rows name the credit, so it returns to the expired one, and the daily job expires it again, as now. _Cost:_ a backfill that runs today's replay once.

**Money owed isn't a ledger yet.** `paid` is a flag with a day, so there are no part payments, and `parity.md` notes that finalized invoices can't be imported because "the rest needs its payment history reconciled". Adding `payment` rows (invoice, amount, day) would make `paid` derived and carry the existing settlement rules. Worth doing when part payments or that import are wanted, not before.

**One ledger framework for all three? Rejected.** They share a shape (signed, sourced, a floor) but not a reason to change: `moveStock()` and `addEntry()` are 30 lines each. **Confidence:** high for the count problem and the wallet, medium for the `held` account.

### 5. One owner for rates, and better cuts between the modules

**Observed.** The rate for an hour is a constant in core for every tenant (`STANDARD_HOURLY_RATE`), again as `85` in quotations (`line-row.ts:15`) and `8500` in the invoices seed. The rest of the price list is a module, `charges`: 187 lines, four numbers that start at zero, where zero means off. Its switch says the same as its values.

**Which modules are the wrong cut?** Of 285 commits touching the slice, 262 are focused (at most 60 files of it and 4 of its areas):

| Pair                             | Together | Of the smaller one's commits |
| -------------------------------- | -------- | ---------------------------- |
| pricing (core) and contracts     | 9        | 9 of 9                       |
| materials and parts shop         | 17       | 17 of 39                     |
| materials and purchasing         | 7        | 7 of 18                      |
| parts shop and partner programme | 12       | 12 of 38                     |
| invoices and quotations          | 3        | 3 of 24                      |

- **`charges` → core.** A `rates` settings page: hour, travel, kilometre, call-out, extra. One module and one switch fewer; tenants without it have zeros. Do it with opportunity 1, since both touch `OrderCost.kind`.
- **`partners` isn't commerce.** It holds no amount ("Prices and stock stay separate"); it's an order's work done by another company, and it changes alone or with orders. Its name collides with `partner-programme` (whose messages are `partners_*`, while this one's are `partnerships_*`). It belongs with orders, under a name like `subcontracting`. Part of the open finding 7 of the October review.
- **`invoices` and `quotations` change apart, and that's the problem**: they solve the same things without sharing them. Not a merge; opportunity 2's primitives.
- **Keep** contracts, the partner programme, the parts shop, purchasing and materials as switches: each is something a tenant may or may not have. The parts shop requires the programme because credit is its only payment; that's a true dependency until it can be paid on invoice.

If I could draw the boundaries again they'd follow what is kept rather than the menu: **stock** (materials, purchasing, holds), **price** (rates, inclusions, agreements; core), **billing** (invoices, credit notes, payments), **loyalty** (programme, wallet, shop), with finer switches inside. **Confidence:** high for `charges`, medium for the rest.

---

## 6. What is excellent and should survive

- **`priceOrders()` as the one place that prices**, with modules contributing costs and adjustments and a failing module failing the price. Opportunity 1 depends on it.
- **`moveOrderStock()`**: it computes what an order should hold, asks the ledger what it does hold, and moves the difference. Idempotent and self-repairing after a module was off. The best idea in the slice; opportunity 4 only widens it.
- **`lineAmount()` and its SQL twin**, in whole hundredths, with a guard spec. Rounding is a solved problem here.
- **`billableItems` by `reference`**: contract months are derived, never posted, and can't be billed twice.
- **Credit notes against lines**, capped per line and in total, sharing `documents.ts` with invoices by `kind`. Keeping them a table of their own is right for the reason written there.
- **`bonus_year`**: figures frozen when the year closes. This is the pattern opportunity 1 asks for.
- **Quotations sent and signed exactly as shown**, and a decision that names one version.
- **The order's transition table**, which buttons and server both ask.
- **Modules reached only through `api/`.** The dependency graph in this slice is real and acyclic apart from declared extension points.

---

## 7. The radical question

**Every amount gets a moment.** Before it, an estimate, computed freely from whatever the settings say. At it, posted as lines that name their source. After it, only another posting changes anything. The moments: an order's price when the work is completed, a document's content when it's issued, a mail when it's handed over, stock when it leaves the shelf, credit when it's spent.

From that follow:

- _Work_ produces posted lines with a kind. _Documents_ are envelopes around lines: a frozen pair of parties, a table of moves, a list of dispatches. _Ledgers_ record which claim each entry settles.
- Reports are sums in SQL, not recalculations.

**The problem that would be gone:** keeping things in step. "Everything that shows or adds up order totals … prices them here, so they agree" (`pricing.ts:49`) treats agreement between readers as something to maintain by all calculating alike. They agree across the pages of one moment, and disagree with last month. With a posted price there is nothing to agree on.

**Is this only a cleaner version of today's system?** For documents, mostly yes. For price it's a different model: it removes a question ("which amount do you want to keep?") that users are asked today only because the software doesn't know when work was finished.

**If only one change:** opportunity 1.

---

## 8. Read and not read

**Read, most of it in full:** the server code of invoices, quotations, purchasing, partner programme (except `rules.ts`), charges, contracts (except `search.ts`), parts shop (except `products.ts`), materials (except the seed, list and sheet), partners (except `photos.ts`, `matching.ts`); their models; `pricing`, `lifecycle` (both), `hooks`, `time`, `supplier-costs`, `amounts`, `billing`, `numbering`, `pdf`, `mail/deliver`, `save`, most of `version`; every caller of `priceOrders()` (at least the part that prices); the pages and editors of invoices, quotations and purchase orders; automations' `engine.ts` from line 60, `signed-mail.ts` from line 40.

**Traced end to end:** an order to a paid invoice and a credit note (with the failures in section 1); a purchase order from draft to a partial receipt with a failed mail; a quotation to a signed order; a shop order to its cancellation.

**Skimmed:** `shltr-domain.md`, the my24 plans, the module docs outside this slice, the specs (titles, and the quotation spec in part). **Not read:** the portal pages of the partner programme, most list and column files, the seeds except invoices', the importer in `scripts/my24`, the mobile app. **Not done:** nothing was run, so the drift in opportunity 1 and the count in opportunity 4 are read from the code, not reproduced. CodeGraph's server disconnected at the start; I read files directly.

---

## 9. Bugs met on the way

All found by reading; none reproduced.

1. **A stock count books parts twice** while planned orders or open shop orders hold some: `materials/detail/stock.remote.ts:46-60` against `stockAt()`, with `holdsStock("scheduled")` in `model.ts:51`. Only if those parts still lie on the shelf when someone counts. That stock is taken from Scheduled on is documented (`wiki/modules/materials.md`); that a count must leave it out is said nowhere. Medium.
2. **A quotation's discount doesn't reach the order.** `parts()` (`quotations/server/offers.ts:40`) passes the undiscounted unit price to `applyQuotedMaterials()` (`:312`). The spec accepts an offer with 10 % discount and expects the full 8500 on the line (`quotations.spec.ts:75`, `:200`). The docs say to compare the invoice with the quotation by hand, but don't mention this. Medium.
3. **An invoice can be issued, or mailed, other than as shown**: no version and no address are posted (`invoice-status.remote.ts:15`, `mail.remote.ts`). Low to medium.
4. **Premium contracts include service charges** since `charges` exists, though everything says "labour and materials" (`contracts/coverage.ts:17, 39-49`). Possibly intended; nobody wrote it down.
5. **The parts shop shows stock that is in vans**, then reserves from the warehouse (`parts-shop/server/catalogue.ts:30`, `server/orders.ts:141`). The customer is refused at checkout. Low.
