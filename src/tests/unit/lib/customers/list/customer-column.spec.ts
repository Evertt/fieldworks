import { equipmentColumns } from "#lib/equipment/list/columns.ts";
import { orderColumns } from "#lib/orders/list/columns.ts";
import { testCustomerColumn } from "#unit/customer-column.test-support.ts";

testCustomerColumn("orders", orderColumns(), m.orders_column_customer, "linkWithCode");
testCustomerColumn("equipment", equipmentColumns(), m.equipment_column_customer, "linkWithCode");
