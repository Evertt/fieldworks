/**
 * The move buttons of a unit's components on its page: each is named by its row and direction, in
 * English and Dutch, sends that row's move, and is disabled where the row can't go or while its
 * move is on its way.
 */
import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import { getLocale, overwriteGetLocale } from "#lib/paraglide/runtime.js";
import Parts from "#modules/condition/slots/equipment.detail.side/parts.svelte";

/** The moves sent, and those still on their way (`<id>-<direction>`). */
const moves = vi.hoisted(() => ({ sent: vi.fn(), pending: new Set<string>() }));

vi.mock("#modules/condition/components.remote.ts", async () => {
	const { fakeForm, fakeIdForm } = await import("#unit/lib/components/form/fake-form.ts");
	const part = (id: number, name: string) => ({
		id,
		number: `OC-000${id}`,
		name,
		article: null,
		score: null,
		band: "unknown",
		advice: null,
		status: "ok",
		concern: "ok",
		checkpointIds: [],
	});
	return {
		// Two components of the same name, which only their numbers tell apart.
		getUnitComponents: async () => ({
			unit: { id: 1 },
			components: [part(1, "Spring"), part(2, "Cable"), part(3, "Spring")],
			checkpoints: [],
			has: { materials: false, checklists: false },
		}),
		findArticles: async () => [],
		moveComponent: {
			for: (key: string) =>
				fakeForm<{ id: string; direction: string }>(["id", "direction"], {
					pending: moves.pending.has(key) ? 1 : 0,
					onsubmit: (data) => moves.sent(Object.fromEntries(data)),
				}),
		},
		removeComponent: { for: () => fakeIdForm() },
		saveComponent: fakeIdForm(),
	};
});
vi.mock("#lib/components/activity/change-feed.svelte.ts", () => ({
	refreshOnRecordChange: () => {},
}));

const englishByDefault = getLocale;

beforeEach(() => {
	moves.sent.mockReset();
	moves.pending.clear();
});
afterEach(() => overwriteGetLocale(englishByDefault));

const button = (name: string) => page.getByRole("button", { name, exact: true });

const named = {
	en: [
		["Move Spring (OC-0001) up", "Move Spring (OC-0001) down"],
		["Move Cable (OC-0002) up", "Move Cable (OC-0002) down"],
		["Move Spring (OC-0003) up", "Move Spring (OC-0003) down"],
	],
	nl: [
		["Spring (OC-0001) omhoog", "Spring (OC-0001) omlaag"],
		["Cable (OC-0002) omhoog", "Cable (OC-0002) omlaag"],
		["Spring (OC-0003) omhoog", "Spring (OC-0003) omlaag"],
	],
} as const;

test.each(["en", "nl"] as const)(
	"each move button names its row and direction, the ends disabled (%s)",
	async (locale) => {
		overwriteGetLocale(() => locale);
		await render(Parts, { serialNumber: "SN-1" });

		const [first, middle, last] = named[locale];
		await expect.element(button(first[0])).toBeDisabled();
		await expect.element(button(first[1])).toBeEnabled();
		await expect.element(button(middle[0])).toBeEnabled();
		await expect.element(button(middle[1])).toBeEnabled();
		await expect.element(button(last[0])).toBeEnabled();
		await expect.element(button(last[1])).toBeDisabled();
	},
);

test("a move button sends its own row and direction", async () => {
	await render(Parts, { serialNumber: "SN-1" });

	await button("Move Spring (OC-0003) up").click();
	await button("Move Cable (OC-0002) down").click();

	expect(moves.sent.mock.calls).toEqual([
		[{ id: "3", direction: "up" }],
		[{ id: "2", direction: "down" }],
	]);
});

test("a move on its way disables only its own button, which keeps its name", async () => {
	moves.pending.add("2-up");
	await render(Parts, { serialNumber: "SN-1" });

	await expect.element(button("Move Cable (OC-0002) up")).toBeDisabled();
	await expect.element(button("Move Cable (OC-0002) down")).toBeEnabled();
});
