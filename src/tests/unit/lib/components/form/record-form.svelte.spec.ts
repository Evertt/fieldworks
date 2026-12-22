import { expect, test, vi } from "vite-plus/test";
import { render } from "vitest-browser-svelte";

import RecordForm from "./record-form.test-harness.svelte";

// Outside a SvelteKit app there's no router: what the form keeps with the history entry, by id.
const kept = vi.hoisted(
	() => new Map<string, { capture: () => unknown; restore: (value: unknown) => void }>(),
);
vi.mock("$app/navigation", () => ({
	snapshot: (options: { id: string; capture: () => unknown; restore: (v: unknown) => void }) =>
		kept.set(options.id, options),
}));

const filled = () => kept.get("form:order:filled")!;
const hidden = (container: HTMLElement) =>
	Object.fromEntries(
		[...container.querySelectorAll<HTMLInputElement>("input[type=hidden]")].map((input) => [
			input.name,
			input.value,
		]),
	);

test("keeps the version it was filled from when the page reads a newer one", async () => {
	const { container, rerender } = await render(RecordForm, { record: { id: 7, version: 41 } });
	expect(hidden(container)).toEqual({ id: "7", version: "41" });
	// Someone else saved it, or another record has its name in the address now.
	await rerender({ record: { id: 8, version: 42 } });
	expect(hidden(container)).toEqual({ id: "7", version: "41" });
});

test("comes back with the version what was typed was typed on, also in a module's part", async () => {
	const { container } = await render(RecordForm, { record: { id: 7, version: 42 } });
	// Nothing typed: it comes back filled afresh.
	expect(filled().capture()).toBeNull();
	container.querySelector<HTMLInputElement>("[name=part]")!.value = "2";
	expect(filled().capture()).toEqual({ id: 7, version: 42 });

	filled().restore({ id: 7, version: 41 });
	await expect.poll(() => hidden(container)).toEqual({ id: "7", version: "41" });
	// Left again without typing more, it still holds what was typed on 41.
	container.querySelector<HTMLInputElement>("[name=part]")!.value = "1";
	expect(filled().capture()).toEqual({ id: 7, version: 41 });
});
