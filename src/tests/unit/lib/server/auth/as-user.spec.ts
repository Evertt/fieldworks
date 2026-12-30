/** What `asUser()` hands better-auth's endpoints, and what it makes of the errors they throw. */
import { APIError } from "better-auth/api";
import { beforeEach, expect, test, vi } from "vite-plus/test";

import { asUser } from "#lib/server/auth/as-user.ts";
import { Refused } from "#lib/server/refused.ts";

const headers = new Headers({ cookie: "session=north" });
vi.mock("$app/server", () => ({ getRequestEvent: () => ({ request: { headers } }) }));

const fallback = vi.fn(() => "That isn't possible.");
beforeEach(() => fallback.mockClear());

/** What `asUser()` throws when the endpoint throws `error`. */
const thrownFor = (error: unknown) =>
	asUser(() => Promise.reject(error), fallback).then(
		() => expect.unreachable("asUser() should throw"),
		(thrown: unknown) => thrown,
	);

test("calls the endpoint with the request's headers and answers what it did", async () => {
	const call = async (given: Headers) => ({ id: "invitation", given });
	const answer = await asUser(call, fallback);
	expect(answer.id).toBe("invitation");
	expect(answer.given).toBe(headers);
	expect(fallback).not.toHaveBeenCalled();
});

test("refuses with better-auth's own message", async () => {
	const thrown = await thrownFor(new APIError("FORBIDDEN", { message: "Not allowed" }));
	expect(thrown).toBeInstanceOf(Refused);
	expect(thrown).toMatchObject({ problems: [{ message: "Not allowed" }] });
	expect(fallback).not.toHaveBeenCalled();
});

test("refuses with the caller's fallback when better-auth gives no message", async () => {
	const thrown = await thrownFor(new APIError("BAD_REQUEST"));
	expect(thrown).toBeInstanceOf(Refused);
	expect(thrown).toMatchObject({ problems: [{ message: "That isn't possible." }] });
});

test.each([
	["better-auth's server error", new APIError("INTERNAL_SERVER_ERROR", { message: "Down" })],
	["any other error", new TypeError("fetch failed")],
])("throws %s as it is", async (_, error) => {
	expect(await thrownFor(error)).toBe(error);
	expect(fallback).not.toHaveBeenCalled();
});
