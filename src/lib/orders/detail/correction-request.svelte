<script lang="ts" module>
	import type { getVisitVersions } from "./corrections.remote.ts";
	type Versions = NonNullable<Awaited<ReturnType<typeof getVisitVersions>>>;
	type Proposal = NonNullable<Versions["pending"]>;
	export type HandOver = (
		proposal: Proposal & { token: string },
		code: string,
		refresh: () => void,
	) => void;
</script>

<script lang="ts">
	import FilePenIcon from "@lucide/svelte/icons/file-pen";
	import { untrack } from "svelte";

	import { MAX_QUANTITY } from "#lib/amounts.ts";
	import FormField from "#lib/components/form/form-field.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import { formatMinutes } from "#lib/i18n/index.ts";

	import VisitDocument from "../ui/visit-document.svelte";
	import WorkOrderPart from "../ui/work-order-part.svelte";
	import WorkSignature from "../ui/work-signature.svelte";
	import { proposeCorrection, cancelCorrection, signInPortal } from "./corrections.remote.ts";

	let {
		number,
		versions,
		onhand,
		refresh,
		approved,
	}: {
		number: string;
		versions: Versions;
		onhand?: HandOver;
		refresh: () => Promise<void>;
		approved: (revision: string) => Promise<void>;
	} = $props();
	const proposal = $derived(versions.pending);
	const initial = untrack(() => versions.pending?.edit ?? versions.editor);
	let editing = $state(false);
	let withdrawing = $state(false);
	let busy = $state(false);
	let reason = $state(untrack(() => versions.pending?.edit?.reason ?? ""));
	let result = $state(initial?.result ?? "");
	let hours = $state(Math.floor((initial?.minutes ?? 0) / 60));
	let minutes = $state((initial?.minutes ?? 0) % 60);
	const valid = $derived(
		Number.isInteger(hours) &&
			hours >= 0 &&
			hours * 60 + minutes <= MAX_QUANTITY * 60 &&
			Number.isInteger(minutes) &&
			minutes >= 0 &&
			minutes < 60,
	);
	const total = $derived(hours * 60 + minutes);
	const different = $derived(
		total !== versions.editor?.minutes || result.trim() !== versions.editor?.result,
	);
	let code = $state("");
	let ink = $state("");
	let accepted = $state(false);
	let retry = $state.raw<Parameters<typeof signInPortal>[0]>();

	async function update() {
		if (busy) return;
		busy = true;
		const ok = await ran(async () => {
			if (withdrawing && proposal) await cancelCorrection({ number, revision: proposal.revision });
			else
				await proposeCorrection({
					number,
					previous: proposal?.revision ?? null,
					base: versions.base,
					result,
					reason,
					minutes: total,
				});
		});
		if (ok) {
			editing = false;
			withdrawing = false;
		}
		await ran(refresh);
		busy = false;
	}
	async function sign() {
		if (!proposal?.token || !accepted || !ink || busy) return;
		busy = true;
		const mark = retry ?? {
			number,
			operation: crypto.randomUUID(),
			revision: proposal.revision,
			token: proposal.token,
			signature: ink,
		};
		const ok = await ran(() => signInPortal(mark));
		if (ok) await ran(() => approved(mark.revision));
		else {
			retry = mark;

			await ran(refresh);
		}
		busy = false;
	}
	function hand() {
		if (!proposal?.token || !onhand) return;
		onhand({ ...proposal, token: proposal.token }, code, () => void ran(refresh));
		code = "";
	}
</script>

<section
	class="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 text-left wrap-anywhere"
	data-correction
>
	{#if proposal}
		<header class="flex flex-col gap-2">
			<h2 class="flex items-start gap-2 text-lg leading-tight font-semibold">
				<FilePenIcon class="mt-0.5 size-5 shrink-0 text-primary" />{proposal.signer
					? m.portal_correction_view()
					: m.portal_correction_wait()}
			</h2>
			<p class="text-sm text-muted-foreground">
				{proposal.signer ? m.portal_correction_customer() : m.portal_correction_hold()}
			</p>
		</header>
		{#if proposal.signer}
			<VisitDocument document={proposal.document} showPhotos />
			{#if proposal.token}
				<p class="font-medium">{proposal.document.scope}</p>
				<p>{m.portal_signed_by()} · <strong>{proposal.signer}</strong></p>
				{#if !retry}<WorkSignature name={proposal.signer} bind:ink bind:accepted />{/if}
				{#if retry}<p role="alert">{m.portal_visit_unconfirmed()}</p>{/if}
				<Button
					class="h-auto min-h-12 whitespace-normal"
					disabled={busy || !accepted || !ink}
					onclick={sign}>{retry ? m.portal_visit_retry() : m.portal_correction_sign()}</Button
				>
			{/if}
		{:else if proposal.document.amendment && !editing}
			<WorkOrderPart part={proposal.document.amendment} />
		{/if}
		{#if !proposal.token}
			<p role="alert">{m.portal_correction_unavailable()}</p>
		{:else if onhand}
			<FormField
				label={m.portal_visit_code()}
				description={m.portal_visit_code_hint()}
				issues={undefined}
			>
				{#snippet children({ id })}<Input
						{id}
						type="password"
						maxlength={6}
						autocomplete="off"
						inputmode="numeric"
						bind:value={code}
					/>{/snippet}
			</FormField>
			<Button class="min-h-12" onclick={hand} disabled={!/^\d{6}$/.test(code)}
				>{m.portal_visit_handover()}</Button
			>
		{/if}
	{/if}
	{#if editing && versions.editor}
		<h2 class="font-semibold">
			{proposal ? m.portal_correction_replace() : m.portal_correction_reopen()}
		</h2>
		<p class="text-sm text-muted-foreground">{m.portal_correction_public()}</p>
		<p class="text-sm font-medium">
			{m.portal_correction_total()} · {formatMinutes(
				versions.editor.minutes,
			)}{#if valid && total !== versions.editor.minutes}
				→ {formatMinutes(total)}{/if}
		</p>
		<div class="grid grid-cols-2 gap-3">
			<FormField label={m.portal_correction_hours()} issues={undefined}>
				{#snippet children({ id })}<Input
						{id}
						type="number"
						min={0}
						max={MAX_QUANTITY}
						inputmode="numeric"
						bind:value={hours}
					/>{/snippet}
			</FormField>
			<FormField label={m.portal_correction_minutes()} issues={undefined}>
				{#snippet children({ id })}<Input
						{id}
						type="number"
						min={0}
						max={59}
						inputmode="numeric"
						bind:value={minutes}
					/>{/snippet}
			</FormField>
		</div>
		<FormField label={m.portal_visit_heading()} issues={undefined}>
			{#snippet children({ id })}<Textarea {id} maxlength={1000} bind:value={result} />{/snippet}
		</FormField>
		<FormField label={m.portal_correction_reason()} issues={undefined}>
			{#snippet children({ id })}<Textarea
					{id}
					maxlength={500}
					required
					bind:value={reason}
				/>{/snippet}
		</FormField>
		<Button
			disabled={busy ||
				!valid ||
				!reason.trim() ||
				!different ||
				(!!versions.editor.result && !result.trim())}
			onclick={update}>{m.portal_correction_request()}</Button
		>
		<Button variant="outline" disabled={busy} onclick={() => (editing = false)}
			>{m.common_cancel()}</Button
		>
	{:else if withdrawing}
		<p>{m.portal_correction_confirm()}</p>
		<Button disabled={busy} onclick={update}>{m.portal_correction_withdraw()}</Button>
		<Button variant="outline" disabled={busy} onclick={() => (withdrawing = false)}
			>{m.common_cancel()}</Button
		>
	{:else if versions.editor || proposal?.edit}
		<div class="flex flex-wrap gap-2">
			{#if versions.editor}<Button variant="outline" onclick={() => (editing = true)}
					><FilePenIcon />{proposal
						? m.portal_correction_replace()
						: m.portal_correction_reopen()}</Button
				>{/if}
			{#if proposal?.edit}<Button variant="ghost" onclick={() => (withdrawing = true)}
					>{m.portal_correction_withdraw()}</Button
				>{/if}
		</div>
	{/if}
</section>
