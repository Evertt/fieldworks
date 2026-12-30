import { expect, test } from "vite-plus/test";

import { visitNavigation } from "#routes/(mobile)/(engineer)/my/[number]/visit/navigation.ts";

const visit = { order: { laborHours: 0 }, time: [], photos: [{}], notes: [] };
const href = "/my/ORD-12";
const open = (query: string) => visitNavigation(visit, href, new URLSearchParams(query));

test("each app row opens its own section with the same title", () => {
	const { rows } = open("");
	expect(rows.map(({ id }) => id)).toEqual(["time", "work", "photos", "chat", "notes"]);
	for (const row of rows) {
		expect(row.href).toBe(`${href}?part=${row.id}`);
		const selected = open(row.href.slice(href.length));
		expect(selected.current).toBe(row.id);
		expect(selected.partTitle).toBe(row.label);
	}
});

test.each(["", "part=", "part=unknown"])("opens the overview for %j", (query) => {
	expect(open(query)).toMatchObject({ current: "overview", partTitle: undefined });
});

test("completion opens its own screen in the app and scrolls to the form on the web", () => {
	expect(open("").completeHref).toBe(`${href}?part=complete`);
	const completion = open("part=complete");
	expect(completion.current).toBe("complete");
	expect(completion.partTitle).toBeTruthy();
	expect(visitNavigation(visit, href, null)).toMatchObject({
		current: null,
		partTitle: undefined,
		completeHref: "#complete",
	});
});
