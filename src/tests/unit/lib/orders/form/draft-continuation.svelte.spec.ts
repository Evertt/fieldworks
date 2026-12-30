import type { ComponentProps } from "svelte";
import { beforeEach, expect, test, vi } from "vite-plus/test";
import { render } from "vitest-browser-svelte";

import type { FormDraft } from "#lib/components/form/form-snapshot.ts";
import type { continueDrafts } from "#lib/orders/form/draft-continuation.svelte.ts";

import Harness from "./draft-continuation.test-harness.svelte";

const refresh = vi.hoisted(() => vi.fn<() => Promise<void>>());
vi.mock("#lib/orders/order.remote.ts", () => ({ getOrderFormOptions: () => ({ refresh }) }));

type Order = Parameters<typeof continueDrafts>[1];
type Shell = NonNullable<ComponentProps<typeof Harness>["shell"]>;

const options = {
	draftOwner: "north:ada",
	customers: [{ id: 1 }],
	sites: [{ id: 4, customerId: 1 }],
	equipments: [{ id: 7, customerId: 1, site: { id: 4 } }],
} as unknown as ReturnType<Order["options"]>;

beforeEach(() => {
	refresh.mockReset().mockResolvedValue();
});

/** Opens the form; `shell` is that of an earlier one, whose drafts it finds. */
async function open(shell?: Shell, given: Partial<Order> = {}) {
	let key: string | undefined;
	const showStep = vi.fn<(step: number) => void>();
	const restore = vi.fn<(draft: FormDraft) => void>();
	let opened: { shell: Shell; drafts: ReturnType<typeof continueDrafts> } | undefined;
	const view = await render(Harness, {
		shell,
		order: {
			options: () => options,
			key: () => ({ value: () => key, set: (next: string) => (key = next) }),
			prefilled: () => false,
			progress: () => ({ step: 3, customerId: "1", siteId: "4", unitIds: [7] }),
			showStep,
			...given,
		},
		onready: (own, drafts) => (opened = { shell: own, drafts }),
	});
	const { drafts, shell: own } = opened!;
	restore.mockImplementation((draft) => {
		if (drafts.continuation!.allow(draft)) key = draft.input!.clientKey as string;
	});
	drafts.continuation!.connect(restore);
	const leave = async () => {
		drafts.continuation!.keep({
			sent: null,
			filled: null,
			input: { clientKey: key, description: "Door sticks" },
			parts: {},
		});
		await view.unmount();
	};
	return { drafts, shell: own, showStep, restore, leave };
}

test("an order that's left is offered on a fresh start, and resumed at its step", async () => {
	const first = await open();
	expect(first.drafts.choices).toEqual([]);
	await first.leave();

	const next = await open(first.shell);
	const [draft] = next.drafts.choices;
	expect(draft).toMatchObject({ owner: "north:ada", step: 3, customerId: "1", unitIds: [7] });
	await next.drafts.resume(draft);
	// With what the starting URL had filled in.
	expect(next.restore.mock.lastCall![0].input).toMatchObject({
		description: "Door sticks",
		customerId: "1",
		siteId: "4",
		equipmentIds: ["7"],
	});
	expect(next.showStep).toHaveBeenCalledWith(3);
	expect(next.drafts.choices).toEqual([]);
});

test("nothing is kept without progress, nor offered to someone else or over a prefilled order", async () => {
	const empty = await open(undefined, { progress: () => undefined });
	await empty.leave();
	expect((await open(empty.shell)).drafts.choices).toEqual([]);

	const first = await open();
	await first.leave();
	expect((await open(first.shell, { prefilled: () => true })).drafts.choices).toEqual([]);
	const other = { ...options, draftOwner: "south:ben" };
	expect((await open(first.shell, { options: () => other })).drafts.choices).toEqual([]);
});

test("a draft isn't resumed once its unit is gone, or it was discarded meanwhile", async () => {
	const first = await open();
	await first.leave();

	let current = options;
	const next = await open(first.shell, { options: () => current });
	const [draft] = next.drafts.choices;
	refresh.mockImplementation(async () => void (current = { ...options, equipments: [] }));
	await next.drafts.resume(draft);
	expect(next.restore).not.toHaveBeenCalled();
	expect(next.drafts.choices).toEqual([draft]);

	refresh.mockImplementation(async () => {
		current = options;
		next.drafts.discard(draft);
	});
	await next.drafts.resume(draft);
	expect(next.restore).not.toHaveBeenCalled();
	expect(next.drafts.choices).toEqual([]);
});

test("a late receipt closes its own draft only, and says its planner has moved on", async () => {
	const sent = await open();
	await sent.leave();
	const other = await open(sent.shell);
	await other.leave();
	const now = await open(sent.shell);
	expect(now.drafts.choices).toHaveLength(2);

	expect(sent.drafts.finish()).toBe(false);
	expect(now.drafts.choices).toHaveLength(1);
	// It can't be kept or restored after all.
	await sent.leave();
	expect((await open(sent.shell)).drafts.choices).toHaveLength(1);
	expect(now.drafts.finish()).toBe(true);
});

test("a draft check that finishes after leaving cannot restore the form or change the page", async () => {
	const first = await open();
	await first.leave();
	const next = await open(first.shell);
	const checked = Promise.withResolvers<void>();
	refresh.mockReturnValueOnce(checked.promise);
	const pending = next.drafts.resume(next.drafts.choices[0]);
	await next.leave();
	checked.resolve();
	await pending;
	expect(next.restore).not.toHaveBeenCalled();
	expect(next.showStep).not.toHaveBeenCalled();
});
