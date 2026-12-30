/**
 * The proof of delivery on the seeded demo database, as AMEX's driver (Kees Vos) signs for the last
 * unload of R-20418: a signature that isn't a whole PNG is refused and stores nothing, a drawn one
 * completes the trip, once. Another driver's stop is refused, as is anyone but a driver of the tenant.
 */
import { expect, test } from "vite-plus/test";

import { MAX_SIGNATURE_LENGTH } from "#lib/signature.ts";
import { signProofOfDelivery } from "#modules/transport/driver/driver.remote.ts";
import {
	as,
	call,
	demoAccount,
	organizationId,
	rows,
	shltr,
	value,
} from "#unit/lib/server/harness/index.ts";
import { drawn } from "#unit/signature.test-support.ts";

const kees = demoAccount("driver@amex.example");
const planner = demoAccount("planner@amex.example");

/** The last stop of an AMEX trip. */
const lastStop = (number: string) =>
	value<number>(
		`select s.id from transport_stop s join transport_trip t on t.id = s.trip_id
		 where t.organization_id = ? and t.number = ? order by s.position desc limit 1`,
		[organizationId("amex"), number],
	);

/** A stop's proof of delivery and its trip's status, as stored. */
const stored = async (stopId: number) =>
	(
		await rows(
			`select s.pod_name, s.pod_signature, s.pod_at is not null as signed, t.status
			 from transport_stop s join transport_trip t on t.id = s.trip_id where s.id = ?`,
			[stopId],
		)
	)[0];

const unsigned = { pod_name: null, pod_signature: null, signed: 0, status: "on_the_way" };

test.each([
	["nothing", ""],
	["a PNG's prefix without a drawing", "data:image/png;base64,"],
	["text called a PNG", `data:image/png;base64,${btoa("not a drawing, whatever it says it is")}`],
	["no base64", "data:image/png;base64,<script>"],
	["another type", drawn.replace("image/png", "image/svg+xml")],
	["a drawing cut short", drawn.slice(0, -16)],
	["a damaged drawing", drawn.replace("NkYPhf", "NkYPhg")],
	["one that's too large", `data:image/png;base64,${"A".repeat(MAX_SIGNATURE_LENGTH)}`],
])("refuses %s as a signature", async (_, signature) => {
	const stopId = await lastStop("R-20418");
	expect(signature).not.toBe(drawn);
	const answer = await as(kees, () =>
		call(signProofOfDelivery, { stopId, name: "Robin Receiver", signature }),
	);
	expect(answer).toMatchObject({ status: 400 });
	expect(await stored(stopId)).toEqual(unsigned);
});

test("only the trip's own driver signs for it", async () => {
	const own = await lastStop("R-20418");
	const others = await lastStop("24-0817");
	const sign = (stopId: number) =>
		call(signProofOfDelivery, { stopId, name: "Robin Receiver", signature: drawn });
	expect(await as(kees, () => sign(others))).toMatchObject({ status: 400 });
	expect((await as(planner, () => sign(own))).status).not.toBe(200);
	expect((await as(shltr.engineer, () => sign(own))).status).not.toBe(200);
	expect(await stored(own)).toEqual(unsigned);
	expect(await stored(others)).toEqual(unsigned);
});

test("stores a drawn signature with the receiver's name and completes the trip, once", async () => {
	const stopId = await lastStop("R-20418");
	const sign = (name: string) =>
		as(kees, () => call(signProofOfDelivery, { stopId, name, signature: drawn }));
	expect(await sign(" Robin Receiver ")).toMatchObject({ status: 200 });
	const signed = { pod_name: "Robin Receiver", pod_signature: drawn, signed: 1, status: "done" };
	expect(await stored(stopId)).toEqual(signed);
	expect(await sign("Someone Else")).toMatchObject({ status: 400 });
	expect(await stored(stopId)).toEqual(signed);
});
