import { unitStatus } from "#lib/equipment/server/index.ts";
import { orderAssign, orderStatus } from "#lib/orders/server/index.ts";

export const operations = () => [unitStatus, orderStatus, orderAssign];
