/** The settings page's: the tenant's own statuses and its automations. Managers change them. */
import * as v from "valibot";

import { id, moveSchema } from "#lib/schema.ts";

import { forManagers } from "../remote-functions.ts";
import {
	automations,
	createAutomation,
	customerOptions,
	lastRuns,
	removeAutomation,
	updateAutomation,
} from "../server/automations.ts";
import {
	createStatus,
	moveStatus,
	removeStatus,
	statuses,
	updateStatus,
} from "../server/statuses.ts";
import { automationSchema, newAutomationSchema, newStatusSchema, statusSchema } from "./schemas.ts";

export const getAutomationSettings = forManagers.query(async () => {
	const [choices, rules, customers, runs] = await Promise.all([
		statuses(),
		automations(),
		customerOptions(),
		lastRuns(),
	]);
	return { statuses: choices, automations: rules, customers, runs };
});

const refresh = () => void getAutomationSettings().refresh();

export const addStatus = forManagers.form(newStatusSchema, async (input) => {
	await createStatus(input);
	refresh();
});
export const editStatus = forManagers.form(statusSchema, async ({ id, version, ...input }) => {
	await updateStatus(id, input, version);
	refresh();
});
export const reorderStatus = forManagers.form(moveSchema, async ({ id, direction }) => {
	await moveStatus(id, direction);
	refresh();
});
export const deleteStatus = forManagers.form(v.object({ id: id() }), async ({ id }) => {
	const result = await removeStatus(id);
	refresh();
	return result;
});

export const addAutomation = forManagers.form(newAutomationSchema, async (input) => {
	await createAutomation(input);
	refresh();
});
export const editAutomation = forManagers.form(
	automationSchema,
	async ({ id, version, ...input }) => {
		await updateAutomation(id, input, version);
		refresh();
	},
);
export const deleteAutomation = forManagers.form(v.object({ id: id() }), async ({ id }) => {
	const result = await removeAutomation(id);
	refresh();
	return result;
});
