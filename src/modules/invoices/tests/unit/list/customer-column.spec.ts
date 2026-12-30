import { columns } from "#modules/invoices/list/columns.ts";
import { creditNoteColumns } from "#modules/invoices/list/credit-note-columns.ts";
import { testCustomerColumn } from "#unit/customer-column.test-support.ts";

testCustomerColumn("invoices", columns, m.invoices_column_customer, "linkWithCode");
testCustomerColumn("credit notes", creditNoteColumns, m.invoices_column_customer, "linkWithCode");
