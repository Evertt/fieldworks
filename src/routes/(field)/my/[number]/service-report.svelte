<script lang="ts">
	import FileTextIcon from "@lucide/svelte/icons/file-text";
	import { watch } from "runed";
	import { onDestroy } from "svelte";

	import { ran } from "#lib/components/form/submitted.ts";
	import { locales } from "#lib/paraglide/runtime.js";

	import { prepareServiceReport } from "../work-draft.remote.ts";

	let {
		order,
		owner,
		current,
		disabled,
		onapply,
	}: {
		order: { id: number; customerId: number };
		owner: string;
		current: string;
		disabled: boolean;
		onapply: (text: string) => void;
	} = $props();

	type Evidence = Awaited<ReturnType<typeof prepareServiceReport>>;
	type Section = {
		title: string;
		legend?: string;
		rows: { text: string; checked: boolean; rejected?: boolean }[];
	};

	const prefix = $props.id();
	let pending = $state(false);
	let stale = $state(false);
	let evidence = $state.raw<Evidence>();
	let sections = $state<Section[]>([]);
	let version = 0;

	function close() {
		version++;
		pending = false;
		stale = false;
		evidence = undefined;
		sections = [];
	}

	// Any edit, even one that is then undone, invalidates the snapshot.
	watch.pre(() => current, close, { lazy: true });
	onDestroy(() => {
		version++;
	});

	const work = $derived(current.trim());
	// An approved report is free text. Never try to merge old claims into a new outline.
	const formatted = $derived(
		locales.some((locale) => work.split("\n").includes(m.portal_summary_work({}, { locale }))),
	);

	function show(facts: Evidence) {
		evidence = facts;
		sections = [
			{
				title: m.portal_summary_materials(),
				legend: m.portal_summary_confirm(),
				rows: facts.materials.map((text) => ({ text, checked: false })),
			},
			{
				title: m.portal_summary_findings(),
				rows: facts.findings.map((item) => ({ ...item, checked: true })),
			},
			{
				title: m.portal_summary_advice(),
				rows: facts.advice.map((text) => ({ text, checked: true })),
			},
		];
	}

	const outline = $derived.by(() => {
		if (!evidence) return "";
		const parts = [[m.portal_summary_problem(), evidence.problem]];
		if (work) parts.push([m.portal_summary_work(), work]);
		for (const section of sections) {
			const included = section.rows.filter((row) => row.checked).map((row) => row.text);
			if (included.length) parts.push([section.title, ...included]);
		}
		return parts.map((lines) => lines.join("\n")).join("\n\n");
	});

	async function previewOrApply() {
		if (disabled || pending || formatted) return;
		pending = true;
		stale = false;
		const sent = version;
		const { id, customerId } = order;
		await ran(async () => {
			const result = await prepareServiceReport({ id, customerId, owner });
			if (sent !== version || disabled) return;
			if (!evidence) show(result);
			else if (JSON.stringify(result) !== JSON.stringify(evidence)) {
				// Someone changed the evidence. Never transfer checkmarks by row position.
				show(result);
				stale = true;
			} else {
				onapply(outline);
				close();
			}
		});
		if (sent === version) pending = false;
	}
</script>

<div class="mt-3 flex flex-col gap-3 wrap-anywhere" data-private>
	{#if formatted}
		<p class="text-sm text-muted-foreground">{m.portal_summary_existing()}</p>
	{:else if evidence}
		<h3 class="font-medium" role="status">{m.portal_summary_preview()}</h3>
		{#if stale}
			<p role="alert" class="text-sm text-destructive">{m.portal_summary_changed()}</p>
		{/if}
		{#if evidence.incomplete.length}
			<p class="text-sm text-muted-foreground">
				{m.portal_summary_incomplete({ units: evidence.incomplete.join(", ") })}
			</p>
		{/if}
		{#each sections as section, i (i)}
			{#if section.rows.length}
				<fieldset class="flex flex-col gap-1" disabled={pending}>
					<legend class="text-sm text-muted-foreground">{section.legend ?? section.title}</legend>
					{#each section.rows as row, j (j)}
						<Field.Field orientation="horizontal" class="min-h-12 items-center">
							<Checkbox id={prefix + i + "-" + j} bind:checked={row.checked} disabled={pending} />
							<Field.FieldLabel for={prefix + i + "-" + j} class="min-w-0 grow wrap-anywhere"
								>{row.text}</Field.FieldLabel
							>
						</Field.Field>
						{#if row.rejected && !row.checked}
							<p role="alert" class="text-sm text-destructive">{m.portal_summary_omitted()}</p>
						{/if}
					{/each}
				</fieldset>
			{/if}
		{/each}
		<p class="rounded-lg bg-muted p-3 whitespace-pre-wrap" data-service-preview>{outline}</p>
		{#if !work}
			<p class="text-sm text-muted-foreground">{m.portal_summary_missing()}</p>
		{/if}
		{#if outline.length > 1000}
			<p class="text-sm">{m.portal_explain_long()}</p>
		{:else}
			<Button
				type="button"
				class="h-auto min-h-12 whitespace-normal"
				disabled={disabled || pending || !work}
				onclick={previewOrApply}
			>
				{#if pending}<Spinner data-icon="inline-start" />{/if}
				{m.portal_explain_apply()}
			</Button>
		{/if}
		<Button type="button" class="min-h-12" variant="ghost" onclick={close}
			>{m.common_close()}</Button
		>
	{:else}
		<Button
			type="button"
			class="h-auto min-h-12 whitespace-normal"
			variant="ghost"
			disabled={disabled || pending}
			onclick={previewOrApply}
		>
			{#if pending}<Spinner data-icon="inline-start" />{:else}<FileTextIcon
					data-icon="inline-start"
				/>{/if}
			{m.portal_summary_make()}
		</Button>
	{/if}
</div>
