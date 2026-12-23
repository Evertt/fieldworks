import type { RequestEvent } from "@sveltejs/kit";
import { describe, expect, test, vi } from "vite-plus/test";

import {
	APP_API,
	APP_API_HEADER,
	APP_OUTDATED_CODE,
	APP_OUTDATED_STATUS,
	APP_SCOPE_HEADER,
	OLDEST_APP_API,
} from "#lib/mobile-app.ts";
import { handleMobileApp } from "#lib/server/mobile-app.ts";

const member = (organizationId: string, roles = ["field_engineer"]) =>
	({ user: { id: "user-1" }, tenant: { organizationId, roles } }) as unknown as App.Locals;

type Resolve = Parameters<typeof handleMobileApp>[0]["resolve"];

/** Sends a request of an app with the number `api` (none: a browser's), as `locals`. */
async function send(api: string | null, locals = {} as App.Locals) {
	const headers = new Headers(api === null ? {} : { [APP_API_HEADER]: api });
	const event = { request: new Request("https://app.test/", { headers }), locals };
	const resolve = vi.fn<Resolve>(async () => Response.redirect("https://app.test/my", 303));
	const response = await handleMobileApp({ event: event as unknown as RequestEvent, resolve });
	return { response, resolve, scope: response.headers.get(APP_SCOPE_HEADER) };
}

describe("the mobile app's requests", () => {
	test("this code's own app is not too old for it", () => {
		expect(APP_API).toBeGreaterThanOrEqual(OLDEST_APP_API);
	});

	test("an app too old, or with no number to tell, is refused before anything runs", async () => {
		for (const api of [String(OLDEST_APP_API - 1), "", "new"]) {
			const { response, resolve } = await send(api);
			expect(response.status).toBe(APP_OUTDATED_STATUS);
			expect(await response.json()).toEqual({ code: APP_OUTDATED_CODE });
			expect(resolve).not.toHaveBeenCalled();
		}
	});

	test("a browser's requests pass, without a scope", async () => {
		const { response, scope } = await send(null, member("north"));
		expect(response.status).toBe(303);
		expect(scope).toBeNull();
	});

	test("an answer's scope is the user's in one organization, with their roles", async () => {
		const scopeOf = async (locals: App.Locals) => (await send(String(APP_API), locals)).scope;
		const north = await scopeOf(member("north"));
		expect(north).toMatch(/^[0-9a-f]{64}$/);
		expect(await scopeOf(member("north"))).toBe(north);
		expect(await scopeOf(member("south"))).not.toBe(north);
		expect(await scopeOf(member("north", ["owner"]))).not.toBe(north);
		expect(await scopeOf({} as App.Locals)).toBe("");
	});
});
