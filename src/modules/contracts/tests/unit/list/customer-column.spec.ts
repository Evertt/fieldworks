import { columns } from "#modules/contracts/list/columns.ts";
import { testCustomerColumn } from "#unit/customer-column.test-support.ts";

testCustomerColumn("contracts", columns, m.contracts_customer, "plainText");
