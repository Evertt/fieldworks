import * as v from "valibot";

import { currentDay } from "#lib/dates.ts";
import { date, year, id, hiddenInt, omittableText } from "#lib/schema.ts";
import { viewerAs } from "#lib/server/access/viewer.ts";

import { forEngineers, query, managers } from "./remote-functions.ts";
import { journeySchema, saveJourney, removeJourney } from "./server/journeys.ts";
import { settings, week, month } from "./server/read.ts";
import { sheet } from "./server/sheet.ts";
import {
	absenceSchema,
	optionSchema,
	saveOption,
	contractSchema,
	saveContract,
	timeSchema,
	saveTime,
	removeTime,
	leaveSchema,
	saveLeave,
	saveSickness,
	recoverSickness,
	withdraw,
	manage,
	decide,
} from "./server/write.ts";
export const getWeek = query(date(), async (day) => sheet(await viewerAs("office"), week(day)));
export const getMonth = query(date(), async (day) => sheet(await viewerAs("office"), month(day)));
export const myWeek = forEngineers.query(date(), async (day) =>
	sheet(await viewerAs("engineer"), week(day)),
);
export const getSettings = managers.query(year(), async (year) => settings(year));
export const keepOption = managers.form(optionSchema, async (input) => saveOption(input));
export const keepContract = managers.form(contractSchema, async (input) => saveContract(input));
export const confirmJourney = forEngineers.form(journeySchema, async (input) => saveJourney(input));
export const deleteJourney = forEngineers.form(
	v.object({ id: id(), version: hiddenInt(), entryVersion: v.optional(hiddenInt()) }),
	async (input) => removeJourney(input.id, input.version, input.entryVersion),
);
export const registerTime = forEngineers.form(timeSchema, async (input) => saveTime(input));
export const deleteTime = forEngineers.form(
	v.object({ id: id(), version: hiddenInt() }),
	async (input) => removeTime(input.id, input.version),
);
export const requestLeave = forEngineers.form(leaveSchema, async (input) => saveLeave(input));
export const reportSick = forEngineers.form(v.object({}), async () =>
	saveSickness(currentDay(), null),
);
export const recover = forEngineers.form(v.object({ id: id() }), async (input) =>
	recoverSickness(input.id),
);
export const withdrawLeave = forEngineers.form(v.object({ id: id() }), async (input) =>
	withdraw(input.id),
);
export const decideLeave = managers.form(
	v.object({ id: id(), action: v.picklist(["accepted", "rejected"]), reason: omittableText(500) }),
	async (input) => decide(input.id, input.action, input.reason),
);

export const manageTime = managers.form(
	v.object({ ...timeSchema.entries, engineerId: id() }),
	async ({ engineerId, ...input }) => saveTime(input, engineerId),
);
export const manageAbsence = managers.form(absenceSchema, async (input) => manage(input));
