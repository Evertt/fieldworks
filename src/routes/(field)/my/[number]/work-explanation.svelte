<script lang="ts">
	import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import ClockIcon from "@lucide/svelte/icons/clock";
	import SparklesIcon from "@lucide/svelte/icons/sparkles";
	import XIcon from "@lucide/svelte/icons/x";
	import { onDestroy } from "svelte";
	import { SvelteMap } from "svelte/reactivity";

	import FormField from "#lib/components/form/form-field.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import type { FollowUpDraft } from "#lib/portal/extensions.ts";
	import { visitDraft, visitSuggestions } from "#lib/portal/visit-edits.svelte.ts";

	import { proposeWorkPerformed } from "../work-draft.remote.ts";

	type Proposal = Extract<Awaited<ReturnType<typeof proposeWorkPerformed>>, { kind: "draft" }>;

	let {
		order,
		owner,
		trial,
		limit,
		current,
		disabled,
		onapply,
		onfollowup,
	}: {
		order: { id: number; customerId: number };
		owner: string;
		trial?: { input(): void; request(): void; dismiss(): void; apply(text: string): void };
		limit: number;
		current: string;
		disabled: boolean;
		onapply: (text: string) => void;
		onfollowup: (draft: FollowUpDraft) => void;
	} = $props();

	let open = $state(false);
	let input = $state<HTMLTextAreaElement | null>(null);
	let text = $state("");
	let unapplied = $state(false);
	let pending = $state(false);
	let applied = $state(false);
	let failed = $state(false);
	let proposal = $state.raw<Proposal>();
	// Keep the receipt if correcting the explanation yields the same task in a new position.
	const requests = new SvelteMap<
		string,
		{ clientKey: string; number?: string; description: string }
	>();
	const followUpKeys = $derived(
		proposal?.followUp.map((item) => JSON.stringify([item.unitId, item.text.trim()])) ?? [],
	);
	const paragraph = $derived(
		proposal?.report ?? proposal?.work.map((item) => item.text.trim()).join(" ") ?? "",
	);
	let requestId = 0;
	const suggestions = visitSuggestions();
	onDestroy(() => {
		requestId++;
		if (proposal) suggestions.clear(proposal);
	});

	// Offer review at completion without making a private explanation a required save.
	visitDraft({
		label: m.portal_explain_input,
		pending: () => false,
		dirty: () => unapplied,
		failed: false,
		canSave: () => false,
		submit: () => false,
		target: () => {
			open = true;
			return input;
		},
		discard: () => {
			dismiss();
			text = "";
		},
	});

	function dismiss() {
		if (proposal && !applied) trial?.dismiss();
		open = true;
		applied = false;
		requestId++;
		unapplied = false;
		pending = false;
		if (proposal) suggestions.clear(proposal);
		proposal = undefined;
		failed = false;
	}

	function requestFollowUp(index: number, key: string) {
		const draft = suggestions.followUp(index);
		const previous = requests.get(key);
		if (!draft || previous?.number) return;
		const clientKey = previous?.clientKey ?? crypto.randomUUID();
		const receipt = { clientKey, description: draft.description };
		if (!previous) requests.set(key, receipt);
		onfollowup({
			...draft,
			request: {
				clientKey,
				oncreated(number) {
					if (number) requests.set(key, { ...receipt, number });
				},
			},
		});
	}

	async function suggest() {
		if (pending || !text.trim()) return;
		trial?.request();
		pending = true;
		failed = false;
		const sent = requestId;
		const { id, customerId } = order;
		await ran(async () => {
			const result = await proposeWorkPerformed({
				id,
				customerId,
				owner,
				text,
				...(trial && { pilot: true as const }),
			});
			if (requestId !== sent || result.kind !== "draft") return;
			if (trial) {
				if (!result.report?.trim()) return;
				proposal = { ...result, followUp: [], times: [], parts: [], findings: [] };
				open = false;
			} else if (
				result.work.length ||
				result.followUp.length ||
				result.times.length ||
				result.findings.some((item) => item.unitId !== null) ||
				result.parts.length
			) {
				proposal = result;
				open = false;
				suggestions.offer(result);
			}
		});
		if (requestId !== sent) return;
		pending = false;
		failed = !proposal;
	}
</script>

<!-- The original remains editable, but the engineer reads each suggestion only once. -->
<div class="mb-3 border-b wrap-anywhere" data-private>
	<div class="relative">
		<details bind:open class="group">
			<summary
				{@attach (summary) => {
					if (
						proposal &&
						(document.activeElement === document.body ||
							summary.closest("details")?.contains(document.activeElement))
					) {
						summary.focus({ preventScroll: true });
					}
				}}
				class={[
					"flex min-h-12 cursor-pointer list-none items-center gap-2 font-medium text-primary [&::-webkit-details-marker]:hidden",
					proposal && "pr-12",
				]}
			>
				<SparklesIcon class="size-4 shrink-0" />
				{proposal ? m.portal_explain_edit() : m.portal_explain()}
				<ChevronDownIcon class="size-4 shrink-0 group-open:rotate-180" />
			</summary>
			<div class="flex flex-col gap-2 pb-3">
				<FormField
					label={m.portal_explain_input()}
					issues={undefined}
					description={trial ? m.portal_explain_pilot_hint() : m.portal_explain_hint()}
					class="[&>label]:sr-only"
				>
					{#snippet children({ id })}
						<Textarea
							bind:ref={input}
							{id}
							autocomplete="off"
							maxlength={limit}
							rows={3}
							bind:value={
								() => text,
								(value) => {
									dismiss();
									trial?.input();
									text = value;
									unapplied = !!value.trim();
								}
							}
						/>
					{/snippet}
				</FormField>
				{#if !proposal}
					{#if failed}
						<p role="status" class="text-sm">{m.portal_explain_failed()}</p>
					{/if}
					<Button
						type="button"
						class="h-auto min-h-12 whitespace-normal"
						disabled={!text.trim() || pending}
						onclick={suggest}
					>
						{#if pending}<Spinner data-icon="inline-start" />{/if}
						{m.portal_explain_suggest()}
					</Button>
				{/if}
			</div>
		</details>
		{#if proposal}
			<Button
				type="button"
				variant="ghost"
				size="icon-lg"
				class="absolute top-0 right-0 size-12"
				aria-label={m.portal_explain_dismiss()}
				onclick={dismiss}><XIcon /></Button
			>
		{/if}
	</div>
	<div role="status" class="text-sm text-muted-foreground">
		{#if proposal}
			<span class="sr-only">{m.portal_explain_ready()}</span>
			{#if !paragraph && !proposal.followUp.length}
				{#if suggestions.used.length}
					<p class="pb-3">{m.portal_explain_parts()}</p>
				{/if}
				{#if proposal.findings.some((item) => item.unitId !== null)}
					<p class="pb-3">{m.portal_explain_findings()}</p>
				{/if}
			{/if}
		{/if}
	</div>
	{#each requests as [key, request] (key)}
		{#if request.number && !followUpKeys.includes(key)}
			<p role="status" class="pb-3 text-sm">
				<strong>{m.orders_follow_saved()} · {request.number}</strong> · {request.description}
			</p>
		{/if}
	{/each}
	{#if proposal}
		{#if paragraph && (!applied || !current) && paragraph !== current}
			<section class="flex flex-col gap-2 pb-3">
				<h3 class="text-sm font-medium text-muted-foreground">{m.portal_explain_proposed()}</h3>
				<p class="whitespace-pre-wrap">{paragraph}</p>
				{#if paragraph.length > 1000}
					<p role="status" class="text-sm">{m.portal_explain_long()}</p>
				{:else}
					<Button
						type="button"
						class="h-auto min-h-12 whitespace-normal"
						{disabled}
						onclick={() => {
							trial?.apply(paragraph);
							onapply(paragraph);
							applied = true;
							unapplied = false;
						}}>{current ? m.portal_explain_replace() : m.portal_explain_apply()}</Button
					>
				{/if}
			</section>
		{/if}
		{#each proposal.followUp as item, i (i)}
			{const key = $derived(followUpKeys[i])}
			{const number = $derived(requests.get(key)?.number)}
			{#if number}
				<p role="status" class="pb-3 text-sm">
					<strong>{m.orders_follow_saved()} · {number}</strong> · {item.text}
				</p>
			{:else}
				<button
					type="button"
					class="flex min-h-12 w-full items-center gap-3 border-t py-3 text-left"
					onclick={() => requestFollowUp(i, key)}
				>
					<span class="min-w-0 grow">
						<span class="block text-sm font-medium text-primary">{m.orders_follow_up()}</span>
						<span class="block">{item.text}</span>
					</span>
					<ChevronRightIcon class="size-5 shrink-0 text-primary" />
				</button>
			{/if}
		{/each}
		{#if proposal.times.length}
			<p class="flex items-start gap-2 pb-3 text-sm text-muted-foreground">
				<ClockIcon class="mt-0.5 size-4 shrink-0" />{m.portal_explain_time()}
			</p>
		{/if}
	{/if}
</div>
