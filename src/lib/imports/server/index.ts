import { customerSheet } from "#lib/customers/server/index.ts";
import { equipmentSheet } from "#lib/equipment/server/index.ts";
import { collect } from "#lib/server/extensions.ts";

import { spreadsheets } from "../extensions.ts";
export { batch } from "./batch.ts";
export const destinations = async () => [
	customerSheet,
	equipmentSheet,
	...(await collect(spreadsheets, undefined)),
];
