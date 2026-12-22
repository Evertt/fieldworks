import { unitStatus } from "#lib/equipment/server/index.ts";
import { orderAssign, orderDelete, orderStatus } from "#lib/orders/server/index.ts";
import { recordDelete } from "#lib/server/records.ts";

export const operations = () => [unitStatus, orderStatus, orderAssign, orderDelete, recordDelete];
