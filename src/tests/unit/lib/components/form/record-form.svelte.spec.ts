import { beforeEach, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import type { TenantChange } from "#lib/activity/index.ts";

import { fakeField, fakeForm } from "./fake-form.ts";
import RecordForm from "./record-form.test-harness.svelte";

interface Snapshot {
	id: string;
	capture: () => unknown;
	restore: (value: unknown) => void;
}

// Outside a SvelteKit app there's no router and no feed of changes.
const app = vi.hoisted(() => ({
	kept: [] as Snapshot[],
	refreshAll: vi.fn<() => Promise<void>>(),
	changed: undefined as ((change: TenantChange) => void) | undefined,
}));
vi.mock("$app/navigation", () => ({
	snapshot: (options: Snapshot) => app.kept.push(options),
	goto: () => Promise.resolve(),
	refreshAll: app.refreshAll,
}));
vi.mock("#lib/components/activity/change-feed.svelte.ts", () => ({
	onRecordChange: (_: unknown, listener: (change: TenantChange) => void) =>
		(app.changed = listener),
}));

beforeEach(() => {
	app.kept.length = 0;
	app.refreshAll.mockReset().mockResolvedValue();
});

/** The form's draft: the only thing it keeps with the history entry. */
const draft = () => {
	expect(app.kept.map((one) => one.id)).toEqual(["form:order"]);
	return app.kept[0];
};
const hidden = (container: HTMLElement) =>
	Object.fromEntries(
		[...container.querySelectorAll<HTMLInputElement>("input[type=hidden]")].map((input) => [
			input.name,
			input.value,
		]),
	);
const quantity = () => page.getByLabelText("Quantity");

/** An update form, whose submissions the server answers with `answer` once `answered` resolves. */
function versioned({
	issues,
	pending = 0,
	answered = Promise.resolve(),
}: { issues?: string[]; pending?: number; answered?: Promise<void> } = {}) {
	const sent: FormData[] = [];
	const form = fakeForm<{ id: string; version: string }>(["id", "version"], {
		issues,
		pending,
		onsubmit: (data) => sent.push(data),
		answered,
	});
	// What `formSnapshot()` uses of the fields.
	Object.assign(form.fields, { set: () => {}, value: () => ({}) });
	// The save's refusal is on the version.
	Object.assign(form.fields, {
		issues: () => undefined,
		version: fakeField("version", issues),
	});
	return { form, sent };
}

test("keeps the version it was filled from when the page reads a newer one", async () => {
	const { form } = versioned();
	const { container, rerender } = await render(RecordForm, {
		form,
		record: { id: 7, version: 41 },
	});
	expect(hidden(container)).toEqual({ id: "7", version: "41" });
	// Someone else saved it, or another record has its name in the address now.
	await rerender({ record: { id: 8, version: 42 } });
	expect(hidden(container)).toEqual({ id: "7", version: "41" });
});

test("keeps a part's draft with the version it was typed on, also while it's being saved", async () => {
	const { form } = versioned({ pending: 1 });
	const first = await render(RecordForm, { form, record: { id: 7, version: 41 } });
	// Nothing typed: it comes back filled afresh.
	expect(draft().capture()).toBeNull();
	await quantity().fill("2");
	const kept = draft().capture();
	expect(kept).toMatchObject({ filled: { id: 7, version: 41 }, parts: { part: "2" } });
	await first.unmount();

	app.kept.length = 0;
	const { container } = await render(RecordForm, { form, record: { id: 7, version: 42 } });
	draft().restore(kept);
	await expect.element(quantity()).toHaveValue("2");
	expect(hidden(container)).toEqual({ id: "7", version: "41" });
	// Left again without typing more, it still holds what was typed on 41.
	expect(draft().capture()).toMatchObject({ filled: { version: 41 }, parts: { part: "2" } });
});

test("a draft waits for a part that loads later, and stays while it's missing", async () => {
	const { form } = versioned();
	const record = { id: 7, version: 42 };
	const { rerender } = await render(RecordForm, { form, record, part: false });
	const kept = {
		sent: null,
		filled: { id: 7, version: 41 },
		input: null,
		parts: { part: "3" },
	};
	draft().restore(kept);
	expect(draft().capture()).toMatchObject({ filled: { version: 41 }, parts: { part: "3" } });
	await rerender({ part: true });
	await expect.element(quantity()).toHaveValue("3");
});

test("a draft that was saved doesn't come back, nor does its version", async () => {
	const { form } = versioned();
	const first = await render(RecordForm, { form, record: { id: 7, version: 41 } });
	await quantity().fill("2");
	await page.getByRole("button", { name: "Save" }).click();
	await expect.element(page.getByRole("button", { name: "Save" })).toBeEnabled();
	// The redirect leaves the page, which keeps the draft once more.
	const kept = draft().capture();
	expect(kept).not.toBeNull();
	await first.unmount();

	app.kept.length = 0;
	const { container } = await render(RecordForm, { form, record: { id: 7, version: 42 } });
	draft().restore(kept);
	expect(draft().capture()).toBeNull();
	await expect.element(quantity()).toHaveValue("1");
	expect(hidden(container)).toEqual({ id: "7", version: "42" });
});

/** A new record's form, left while it's being saved with "2" in its part. */
async function leftWhileCreating(issues?: string[]) {
	const answered = Promise.withResolvers<void>();
	const { form } = versioned({ issues, pending: 1, answered: answered.promise });
	const { unmount } = await render(RecordForm, { form });
	await quantity().fill("2");
	formOf(document.body).requestSubmit();
	const kept = draft().capture();
	await unmount();
	app.kept.length = 0;
	return {
		form,
		kept,
		answer: () => (answered.resolve(), new Promise((done) => setTimeout(done))),
	};
}

test("a new record's draft comes back when it's refused after leaving", async () => {
	const { form, kept, answer } = await leftWhileCreating(["No such customer"]);
	await answer();
	await render(RecordForm, { form });
	draft().restore(kept);
	await expect.element(quantity()).toHaveValue("2");
});

test("a new record's draft doesn't come back once it was created", async () => {
	const { form, kept, answer } = await leftWhileCreating();
	await answer();
	await render(RecordForm, { form });
	draft().restore(kept);
	expect(draft().capture()).toBeNull();
	await expect.element(quantity()).toHaveValue("1");
});

test("nor when its form was opened again before the answer", async () => {
	const { form, kept, answer } = await leftWhileCreating();
	const again = await render(RecordForm, { form });
	draft().restore(kept);
	await expect.element(quantity()).toHaveValue("2");
	const keptAgain = draft().capture();
	await answer();
	await again.unmount();

	app.kept.length = 0;
	await render(RecordForm, { form });
	draft().restore(keptAgain);
	expect(draft().capture()).toBeNull();
});

test("a save that fails while the page may be unloading counts as failed once it's still there", async () => {
	const answered = Promise.withResolvers<void>();
	const { form } = versioned({ answered: answered.promise });
	const listed = () => JSON.parse(sessionStorage.getItem("sent-drafts") ?? "[]") as string[];
	await render(RecordForm, { form });
	await quantity().fill("2");
	const before = listed();
	formOf(document.body).requestSubmit();
	const [sent] = listed().filter((id) => !before.includes(id));
	expect(draft().capture()).toMatchObject({ sent });
	vi.useFakeTimers({ toFake: ["setTimeout"] });
	try {
		window.dispatchEvent(new Event("beforeunload"));
		answered.reject(new Error("broken off"));
		await vi.waitUntil(() => vi.getTimerCount() > 0);
		// A slow reload: the next page would find it was sent.
		await vi.advanceTimersByTimeAsync(10_000);
		expect(listed()).toContain(sent);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(listed()).not.toContain(sent);
	} finally {
		vi.useRealTimers();
	}
});

test("what was changed after sending comes back, though what was sent was accepted", async () => {
	const { form, kept, answer } = await leftWhileCreating();
	const again = await render(RecordForm, { form });
	draft().restore(kept);
	await quantity().fill("3");
	const newer = draft().capture();
	await again.unmount();
	await answer();

	app.kept.length = 0;
	await render(RecordForm, { form });
	draft().restore(newer);
	await expect.element(quantity()).toHaveValue("3");
});

test.each([
	["the fields alone, as an earlier version of the app kept them", { description: "Typed" }],
	["no version", { sent: null, filled: null, input: null, parts: { part: "3" } }],
	["nothing", null],
])("a form that checks the version drops a draft with %s", async (_, kept) => {
	const { form } = versioned();
	const { container } = await render(RecordForm, { form, record: { id: 7, version: 42 } });
	draft().restore(kept);
	expect(draft().capture()).toBeNull();
	await expect.element(quantity()).toHaveValue("1");
	expect(hidden(container)).toEqual({ id: "7", version: "42" });
});

/** The two Reloads: the notice's, and the refusal's at the form. */
const reloads = () => page.getByRole("button", { name: "Reload" });
const formOf = (container: HTMLElement) => container.querySelector("form")!;

async function refused(options: Parameters<typeof versioned>[0] = {}) {
	const { form, sent } = versioned({ issues: ["Changed by Pieter"], ...options });
	const { container } = await render(RecordForm, { form, record: { id: 7, version: 41 } });
	app.changed!({
		type: "order",
		id: "7",
		action: "updated",
		name: "Pieter",
		mine: false,
		at: Date.now(),
	} as unknown as TenantChange);
	return { container, sent };
}

test.each([
	["the notice", 0],
	["the refusal", 1],
])("Reload at %s blocks the form and the other one until it loaded", async (_, index) => {
	const { container } = await refused();
	await page.getByRole("button", { name: "Save" }).click();
	await expect.poll(() => reloads().elements().length).toBe(2);
	const loading = Promise.withResolvers<void>();
	app.refreshAll.mockReturnValue(loading.promise);
	const before = formOf(container);
	await reloads().nth(index).click();
	await expect.poll(() => before.inert).toBe(true);
	for (const button of reloads().elements()) expect(button).toBeDisabled();
	loading.resolve();
	await expect.poll(() => formOf(container) !== before).toBe(true);
	expect(formOf(container).inert).toBe(false);
});

test("a Reload that fails leaves the form as it was, to use again", async () => {
	const { container } = await refused();
	await quantity().fill("2");
	app.refreshAll.mockRejectedValue(new Error("offline"));
	const before = formOf(container);
	await reloads().first().click();
	await expect.poll(() => app.refreshAll.mock.calls.length).toBe(1);
	await expect.poll(() => before.inert).toBe(false);
	expect(formOf(container)).toBe(before);
	await expect.element(quantity()).toHaveValue("2");
	await expect.element(reloads().first()).toBeEnabled();
});

test("there's no Reload while the form is being saved, so its answer shows", async () => {
	const answered = Promise.withResolvers<void>();
	await refused({ answered: answered.promise });
	await page.getByRole("button", { name: "Save" }).click();
	await expect.element(reloads().first()).toBeDisabled();
	answered.resolve();
	await expect.element(page.getByText("Changed by Pieter").last()).toBeVisible();
	await expect.element(reloads().first()).toBeEnabled();
});

test("the bar counts the fields to correct, not a version that's outdated", async () => {
	const issue = (path: string[]) => ({ path, message: "Wrong" });
	const answers = [[issue(["version"])], [issue(["version"]), issue(["name"]), issue(["name"])]];
	for (const [fields, issues] of answers.entries()) {
		const { form } = versioned({ issues: ["Changed by Pieter"] });
		Object.assign(form.fields, { allIssues: () => issues });
		const { unmount } = await render(RecordForm, { form, record: { id: 7, version: 41 } });
		await page.getByRole("button", { name: "Save" }).click();
		await expect.element(page.getByText("Changed by Pieter")).toBeVisible();
		const count = page.getByText("1 field needs attention");
		expect(count.elements()).toHaveLength(fields);
		await unmount();
	}
});

test("a draft leaves out the chosen files, which can't be kept", async () => {
	const { form } = versioned();
	const photos = [new File(["x"], "door.jpg")];
	Object.assign(form.fields, { value: () => ({ description: "Door", photos }) });
	await render(RecordForm, { form, part: false });
	expect(draft().capture()).toMatchObject({ input: { description: "Door" } });
	expect(draft().capture()).not.toHaveProperty("input.photos");
});

test("going back to an earlier step or dialog of the same visit keeps what was typed since", async () => {
	const { form } = versioned();
	const set = vi.fn();
	let input: Record<string, string> = { description: "First" };
	Object.assign(form.fields, { set, value: () => input });
	await render(RecordForm, { form, part: false });
	const earlier = draft().capture();
	input = { description: "Later" };
	set.mockClear();
	draft().restore(earlier);
	expect(set).not.toHaveBeenCalled();
});
