import * as v from "valibot";

import { text, textMax } from "#lib/schema.ts";
import { forEngineers, forMembers } from "#lib/server/remote-functions.ts";

import { orderThread, postMessage } from "../server/messages.ts";

export const getOfficeThread = forMembers.query(v.string(), orderThread);
export const getFieldThread = forEngineers.query(v.string(), orderThread);
const input = v.object({ number: text(), text: v.pipe(text(), textMax(2000)) });
export const postOfficeMessage = forMembers.form(input, async (data) => {
	await postMessage(data, false);
	void getOfficeThread(data.number).refresh();
});
export const postFieldMessage = forEngineers.form(input, async (data) => {
	await postMessage(data, true);
	void getFieldThread(data.number).refresh();
});
