<script lang="ts">
	import { watch } from "runed";
	import { tick } from "svelte";
	import { toast } from "svelte-sonner";

	import FormField from "#lib/components/form/form-field.svelte";
	import { withoutValue } from "#lib/components/form/line-items.svelte.ts";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import type { FollowUpDraft } from "#lib/shells/engineer/extensions.ts";
	import { visitForm } from "#lib/shells/engineer/visit-edits.svelte.ts";

	import { checkCompletion, saveWorkPerformed } from "../engineer.remote.ts";
	import { recordReportTrial } from "../work-draft.remote.ts";
	import ServiceReport from "./service-report.svelte";
	import WorkExplanation from "./work-explanation.svelte";

	let {
		assistance,
		onfollowup,
		editable,
		order,
		owner,
		text,
		revision,
	}: {
		assistance?: { limit?: number; engineerId: number; pilot?: "full" | true };
		onfollowup: (draft: FollowUpDraft) => void;
		editable: boolean;
		order: { id: number; customerId: number };
		owner: string;
		text: string | null;
		revision: number;
	} = $props();

	// Keep the version the engineer started from, including during live updates.
	const form = $derived(saveWorkPerformed.for([order.id, order.customerId, owner].join("/")));
	let report = $state<HTMLTextAreaElement | null>(null);
	let draft = $state.raw<{ text: string; revision: number }>();
	const saved = $derived(text ?? "");
	const dirty = $derived(draft !== undefined && draft.text.trim() !== saved);
	const conflict = $derived(dirty && draft?.revision !== revision && !form.pending);
	let refused = $state<number>();
	const stale = $derived(dirty && refused === revision);
	const refresh = () => ran(checkCompletion(String(order.id)));
	function discard() {
		draft = undefined;
		trial?.reset();
	}

	// A live refresh of the same engineer's offer must not restart the clock.
	// A report-only offer from an older server cannot authorize a full request.
	const limit = $derived(assistance?.pilot === true ? undefined : assistance?.limit);
	const pilot = $derived(assistance?.pilot === "full" ? assistance.engineerId : undefined);
	const trial = $derived(pilot ? reportTrial() : undefined);

	function reportTrial() {
		type Sample = Parameters<typeof recordReportTrial>[0];
		let finished = false;
		let started: number | undefined;
		let requested = false;
		let applied: string | undefined;
		let outlined = false;

		function reset() {
			started = undefined;
			applied = undefined;
			requested = false;
			outlined = false;
		}

		function input() {
			// A cleared report still has a revision. Only time the first report on the job.
			if (!finished && !saved && !revision) started ??= performance.now();
		}

		function record(event: Sample["event"], mode: Sample["mode"]) {
			if (started === undefined) return;
			const seconds = Math.min(3600, Math.round((performance.now() - started) / 1000));
			const { id, customerId } = order;
			void recordReportTrial({ id, customerId, owner, event, mode, seconds }).catch(() => {});
		}

		return {
			reset,
			input,
			request() {
				input();
				requested = true;
			},
			dismiss: () => record("dismissed", "fallback"),
			apply(text: string) {
				input();
				applied = text.trim();
				outlined = false;
				record("applied", "assisted");
			},
			outline(before: string, after: string) {
				outlined = true;
				// Formatting unchanged wording isn't a correction by the engineer.
				if (applied === before.trim()) applied = after.trim();
			},
			mode(text: string): Sample["mode"] | undefined {
				if (started === undefined || saved || revision) return;
				if (applied !== undefined) return text.trim() === applied ? "assisted" : "edited";
				if (requested) return "fallback";
				if (!outlined) return "manual";
			},
			saved(mode?: Sample["mode"]) {
				if (mode) record("saved", mode);
				finished = true;
				reset();
			},
		};
	}

	async function copy() {
		const value = draft?.text;
		if (value && (await ran(() => navigator.clipboard.writeText(value))))
			toast.success(m.portal_report_copied());
	}

	// A whitespace-only change or an identical save by a colleague isn't an outstanding draft.
	watch.pre(
		() => saved,
		(next, before) => {
			if (!form.pending && draft && (draft.text.trim() === before || draft.text.trim() === next))
				discard();
		},
		{ lazy: true },
	);

	function change(value: string) {
		trial?.input();
		draft =
			!form.pending && value === saved
				? undefined
				: {
						text: value,
						revision: draft && (dirty || form.pending) ? draft.revision : revision,
					};
	}

	const edit = visitForm({
		label: m.orders_work_performed,
		beforeCompletion: true,
		pending: () => form.pending,
		dirty: () => dirty,
		canSave: () => !conflict && !stale,
		checkSaved: async () => {
			await checkCompletion(String(order.id));
			await tick();
			if (!dirty) discard();
		},
		discard,
	});

	const current = $derived(draft?.text ?? saved);
	const disabled = $derived(!!form.pending || conflict || stale || edit.uncertain());
	async function apply(value: string) {
		change(value);
		// After the preview collapses, show the result without opening the phone keyboard.
		await tick();
		report?.form?.focus({ preventScroll: true });
		report?.scrollIntoView({ block: "center" });
	}
</script>

{#if editable}
	<Card.Root>
		<Card.Content>
			{#if assistance && limit}
				{#key [assistance.engineerId, pilot].join("/")}
					<WorkExplanation
						{trial}
						{order}
						{owner}
						{limit}
						{current}
						{disabled}
						{onfollowup}
						onapply={apply}
					/>
				{/key}
			{/if}
			<form
				tabindex="-1"
				aria-label={m.portal_summary_work()}
				{@attach edit.register}
				{...form.enhance(async (instance) => {
					if (!dirty || conflict || stale || form.pending > 1) return;
					const sent = draft;
					const attempt = trial;
					const mode = sent && attempt?.mode(sent.text);
					if (!(await edit.save(instance.submit))) {
						// Kit omits server refreshes from validation responses.
						if (instance.element.isConnected && form.fields.revision.issues()?.length) {
							refused = sent?.revision;
							await refresh();
						}
						return;
					}
					if (!instance.element.isConnected) return;
					if (attempt === trial) attempt?.saved(mode);
					if (sent === draft || !dirty) discard();
					else if (draft && instance.result !== undefined)
						draft = { ...draft, revision: instance.result };
					toast.success(m.portal_report_saved());
				})}
				class="flex flex-col gap-3"
			>
				<input {...form.fields.id.as("hidden", String(order.id))} />
				<input {...form.fields.customerId.as("hidden", String(order.customerId))} />
				<input {...form.fields.owner.as("hidden", owner)} />
				<input {...form.fields.revision.as("hidden", String(draft?.revision ?? revision))} />
				<FormField
					label={m.orders_work_performed()}
					issues={form.fields.text.issues()}
					description={m.portal_report_hint()}
				>
					{#snippet children({ id })}
						<Textarea
							bind:ref={report}
							{id}
							{...withoutValue(form.fields.text.as("text"))}
							bind:value={() => draft?.text ?? saved, change}
							rows={3}
							maxlength={1000}
						/>
					{/snippet}
				</FormField>
				{#if conflict}
					<p role="alert" class="text-sm text-destructive">{m.portal_report_conflict()}</p>
					<div class="rounded-lg bg-muted p-3 text-sm">
						<p class="font-medium">{m.portal_report_latest()}</p>
						<p class="wrap-anywhere whitespace-pre-wrap">{saved || m.portal_report_empty()}</p>
					</div>
					<Button
						type="button"
						class="h-auto min-h-12 whitespace-normal"
						onclick={() => {
							if (draft) draft = { ...draft, revision };
						}}>{m.portal_report_keep()}</Button
					>
					<Button
						type="button"
						variant="outline"
						class="h-auto min-h-12 whitespace-normal"
						onclick={discard}>{m.portal_report_use()}</Button
					>
				{:else}
					<Field.FieldError errors={form.fields.issues()} />
					{#if stale}
						<p role="alert" class="text-sm text-destructive">{m.portal_report_conflict()}</p>
					{/if}
				{/if}
				{#if edit.uncertain()}
					<Button type="button" disabled={edit.checking} onclick={edit.checkSaved}
						>{m.common_check_saved()}</Button
					>
				{:else if stale}
					<Button type="button" onclick={refresh}>{m.common_check_saved()}</Button>
				{:else}
					<SubmitButton
						variant="outline"
						size="lg"
						class="h-auto min-h-12 whitespace-normal"
						disabled={!dirty || conflict}
						pending={form.pending}
					>
						{m.portal_report_save()}
					</SubmitButton>
				{/if}
			</form>
			{#if assistance && (!limit || current.trim())}
				{#key assistance.engineerId}
					<ServiceReport
						{order}
						{owner}
						{current}
						{disabled}
						onapply={(value) => {
							trial?.outline(current, value);
							return apply(value);
						}}
					/>
				{/key}
			{/if}
		</Card.Content>
	</Card.Root>
{:else if dirty && draft?.text.trim()}
	<Card.Root>
		<Card.Content class="flex flex-col gap-3">
			<p role="status">{m.portal_report_closed()}</p>
			<p class="wrap-anywhere whitespace-pre-wrap select-all">{draft.text}</p>
			<Button type="button" onclick={copy}>{m.common_token_copy()}</Button>
			<Button type="button" variant="outline" onclick={discard}>{m.portal_edit_discard()}</Button>
		</Card.Content>
	</Card.Root>
{/if}
