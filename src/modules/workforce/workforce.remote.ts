import * as v from "valibot";

import { date, year, id, hiddenInt, omittableText } from "#lib/schema.ts";

import { field, query, form, managers } from "./remote-functions.ts";
import { sheet, settings } from "./server/read.ts";
import {
	optionSchema,
	saveOption,
	contractSchema,
	saveContract,
	timeSchema,
	saveTime,
	removeTime,
	leaveSchema,
	request,
	decide,
} from "./server/write.ts";
export const getWeek = query(date(), async (day) => sheet(day, false));
export const myWeek = field.query(date(), async (day) => sheet(day, true));
export const getSettings = managers.query(year(), async (year) => settings(year));
export const keepOption = managers.form(optionSchema, async (input) => saveOption(input));
export const keepContract = managers.form(contractSchema, async (input) => saveContract(input));
export const registerTime = field.form(timeSchema, async (input) => saveTime(input));
export const deleteTime = field.form(v.object({ id: id(), revision: hiddenInt() }), async (input) =>
	removeTime(input.id, input.revision),
);
export const requestLeave = field.form(leaveSchema, async (input) => request(input));
export const reportSick = field.form(v.object({}), async () => request(null));
export const recover = field.form(v.object({ id: id() }), async (input) =>
	decide(input.id, "completed"),
);
export const withdrawLeave = field.form(v.object({ id: id() }), async (input) =>
	decide(input.id, "cancelled"),
);
export const decideLeave = form(
	v.object({ id: id(), action: v.picklist(["accepted", "rejected"]), reason: omittableText(500) }),
	async (input) => decide(input.id, input.action, input.reason),
);
