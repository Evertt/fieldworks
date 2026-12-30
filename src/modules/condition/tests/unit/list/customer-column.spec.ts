import { columns } from "#modules/condition/list/columns.ts";
import { testCustomerColumn } from "#unit/customer-column.test-support.ts";

testCustomerColumn("condition", columns, m.condition_column_customer, "link");
