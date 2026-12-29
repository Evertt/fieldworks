<script lang="ts">
	import { onDestroy } from "svelte";

	import FormField from "#lib/components/form/form-field.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import { visitDraft, visitSuggestions } from "#lib/portal/visit-edits.svelte.ts";

	import { proposeWorkPerformed } from "../work-draft.remote.ts";

	type Proposal = Extract<Awaited<ReturnType<typeof proposeWorkPerformed>>, { kind: "draft" }>;

	let {
		order,
		owner,
		limit,
		current,
		disabled,
		onapply,
		onfollowup,
	}: {
		order: { id: number; customerId: number };
		owner: string;
		limit: number;
		current: string;
		disabled: boolean;
		onapply: (text: string) => void;
		onfollowup: (draft: { description: string; unitId?: number }) => void;
	} = $props();

	let open = $state(false);
	let input = $state<HTMLTextAreaElement | null>(null);
	let text = $state("");
	let unapplied = $state(false);
	let pending = $state(false);
	let failed = $state(false);
	let proposal = $state.raw<Proposal>();
	const paragraph = $derived(proposal?.work.map((item) => item.text.trim()).join(" ") ?? "");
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
		requestId++;
		unapplied = false;
		pending = false;
		if (proposal) suggestions.clear(proposal);
		proposal = undefined;
		failed = false;
	}

	async function suggest() {
		if (pending || !text.trim()) return;
		pending = true;
		failed = false;
		const sent = requestId;
		const { id, customerId } = order;
		await ran(async () => {
			const result = await proposeWorkPerformed({ id, customerId, owner, text });
			if (requestId !== sent || result.kind !== "draft") return;
			if (
				result.work.length ||
				result.followUp.length ||
				result.times.length ||
				result.findings.length ||
				result.parts.length
			) {
				proposal = result;
				suggestions.offer(result);
			}
		});
		if (requestId !== sent) return;
		pending = false;
		failed = !proposal;
	}
</script>

<!-- Outside the report form and omitted from bug recordings. Closing keeps the original wording. -->
<details bind:open class="mb-3 border-b" data-private>
	<summary class="cursor-pointer py-3 font-medium text-primary">{m.portal_explain()}</summary>
	<div class="flex flex-col gap-3 pb-3 wrap-anywhere">
		<FormField
			label={m.portal_explain_input()}
			issues={undefined}
			description={m.portal_explain_hint()}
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
							text = value;
							unapplied = !!value.trim();
						}
					}
				/>
			{/snippet}
		</FormField>
		{#if proposal}
			{#if paragraph}
				<section class="flex flex-col gap-2">
					<h3 class="font-medium">{m.portal_explain_proposed()}</h3>
					<p class="whitespace-pre-wrap">{paragraph}</p>
					<p class="text-sm text-muted-foreground">
						{proposal.work.map((item) => "“" + item.evidence + "”").join(" ")}
					</p>
					{#if paragraph.length > 1000}
						<p role="status" class="text-sm">{m.portal_explain_long()}</p>
					{:else}
						<Button
							type="button"
							class="h-auto min-h-12 whitespace-normal"
							disabled={disabled || paragraph === current}
							onclick={() => {
								onapply(paragraph);
								unapplied = false;
							}}>{current ? m.portal_explain_replace() : m.portal_explain_apply()}</Button
						>
					{/if}
				</section>
			{/if}
			{#if proposal.followUp.length}
				<section class="flex flex-col gap-2">
					<h3 class="font-medium">{m.portal_explain_next()}</h3>
					{#each proposal.followUp as item, i (i)}
						<p>{item.text}</p>
						<p class="text-sm text-muted-foreground">“{item.evidence}”</p>
						<Button
							type="button"
							class="h-auto min-h-12 whitespace-normal"
							variant="outline"
							onclick={() => {
								const draft = suggestions.followUp(i);
								if (draft) onfollowup(draft);
							}}>{m.orders_follow_up()}</Button
						>
					{/each}
				</section>
			{/if}
			{#if proposal.times.length}
				<p class="text-sm">{proposal.times.join(" ")} {m.portal_explain_time()}</p>
			{/if}
			<Button
				type="button"
				variant="ghost"
				class="h-auto min-h-12 whitespace-normal"
				onclick={dismiss}>{m.portal_explain_dismiss()}</Button
			>
		{:else}
			{#if failed}
				<p role="status" class="text-sm">{m.portal_explain_failed()}</p>
			{/if}
			<Button
				type="button"
				class="h-auto min-h-12 whitespace-normal"
				variant="outline"
				disabled={!text.trim() || pending}
				onclick={suggest}
			>
				{#if pending}<Spinner data-icon="inline-start" />{/if}
				{m.portal_explain_suggest()}
			</Button>
		{/if}
	</div>
</details>
