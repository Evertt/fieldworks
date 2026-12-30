import { columns } from "#modules/maintenance/list/columns.ts";
import { testCustomerColumn } from "#unit/customer-column.test-support.ts";

testCustomerColumn("maintenance", columns, m.maintenance_column_customer, "linkWithCode");
