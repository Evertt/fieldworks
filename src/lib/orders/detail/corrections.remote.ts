import * as v from "valibot";

import { MAX_QUANTITY } from "#lib/amounts.ts";
import { text, textMax, wholeIn } from "#lib/schema.ts";
import {
	forAnyRole,
	forMembers,
	forEngineers,
	forCustomers,
} from "#lib/server/remote-functions.ts";
import { signature } from "#lib/signature.ts";

import {
	acceptCorrection,
	requestCorrection,
	visitVersions,
	withdrawCorrection,
} from "../server/corrections.ts";
import { orderCommitted } from "../server/hooks.ts";

const revision = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/));
const request = { number: v.string(), revision };
const mark = {
	...request,
	token: revision,
	signature: signature(),
	operation: v.pipe(v.string(), v.uuid()),
};

export const getVisitVersions = forAnyRole.query(v.string(), visitVersions);
export const proposeCorrection = forMembers.command(
	v.strictObject({
		number: v.string(),
		base: revision,
		previous: v.nullable(revision),
		result: v.pipe(v.string(), v.trim(), textMax(1000)),
		reason: v.pipe(text(), textMax(500)),
		minutes: wholeIn({ max: MAX_QUANTITY * 60 }),
	}),
	requestCorrection,
);
export const cancelCorrection = forMembers.command(v.strictObject(request), withdrawCorrection);

async function sign(input: Parameters<typeof acceptCorrection>[0]) {
	const receipt = await acceptCorrection(input);
	if (!receipt.replayed) orderCommitted({ number: receipt.number });
	return receipt;
}
export const signInPortal = forCustomers.command(v.strictObject(mark), sign);
export const signInPerson = forEngineers.command(
	v.strictObject({ ...mark, signerName: v.pipe(text(), textMax(200)) }),
	sign,
);
