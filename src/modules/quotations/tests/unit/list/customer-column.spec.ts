import { columns } from "#modules/quotations/list/columns.ts";
import { testCustomerColumn } from "#unit/customer-column.test-support.ts";

testCustomerColumn("quotations", columns, m.orders_customer, "linkWithCode");
