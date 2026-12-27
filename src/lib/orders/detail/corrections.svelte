<script lang="ts">
	import { watch } from "runed";
	import { tick } from "svelte";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";

	import VisitDocument from "../ui/visit-document.svelte";
	import CorrectionRequest from "./correction-request.svelte";
	import type { HandOver } from "./correction-request.svelte";
	import { getVisitVersions } from "./corrections.remote.ts";

	let {
		number,
		id,
		onhand,
		onapproved,
	}: { number: string; id: number; onhand?: HandOver; onapproved?: () => unknown } = $props();
	const versions = $derived(await getVisitVersions(number));
	let signed = $state("");
	let revised = $state("");
	let closed = $state("");
	watch(
		() => versions?.pending,
		(current, previous) => {
			if (!previous?.signer) return;
			if (!current && versions?.base !== previous.revision) closed = number;
			if (current?.token && previous.token !== current.token) revised = current.token;
		},
	);
	function focusNotice(node: HTMLElement) {
		void tick().then(() => {
			if (!node.isConnected) return;
			node.focus({ preventScroll: true });
			node.scrollIntoView({ block: "start" });
		});
	}
	const refresh = () => getVisitVersions(number).refresh();
	refreshOnRecordChange(() => ({ type: "order", id }), refresh);
	async function approved(revision: string) {
		signed = revision;
		await Promise.all([onapproved?.(), refresh()]);
	}
</script>

{#if closed === number && !versions?.pending && !signed}
	<p
		{@attach focusNotice}
		tabindex="-1"
		class="scroll-mt-36 rounded-xl bg-card p-4 font-medium outline-none"
		role="status"
	>
		{m.portal_correction_closed()}
	</p>
{/if}
{#if signed && versions?.base === signed && !versions.pending}
	<p
		{@attach focusNotice}
		tabindex="-1"
		class="scroll-mt-36 rounded-xl bg-success/10 p-4 font-medium text-success outline-none"
		role="status"
	>
		{m.portal_correction_accepted()}
	</p>
{/if}
{#if versions}
	{#if revised && revised === versions.pending?.token}
		<p
			{@attach focusNotice}
			tabindex="-1"
			role="alert"
			class="scroll-mt-36 rounded-xl border border-warning bg-card p-4 font-medium outline-none"
		>
			{m.portal_correction_recheck()}
		</p>
	{/if}
	{#if versions.pending || versions.editor}
		{#key versions.pending?.token ?? versions.pending?.revision ?? versions.base}
			<CorrectionRequest {number} {versions} {onhand} {refresh} {approved} />
		{/key}
	{/if}
	{#if versions.history.length}
		<details class="rounded-xl border bg-card px-4" data-version-history>
			<summary class="cursor-pointer py-4 font-medium">{m.portal_correction_history()}</summary>
			{#each versions.history as copy (copy)}
				<details class="border-t pb-3">
					<summary class="cursor-pointer py-3 text-sm font-medium wrap-anywhere"
						>{copy.signerName} · {copy.accepted}</summary
					>
					<VisitDocument document={copy.document} {copy} showPhotos />
				</details>
			{/each}
		</details>
	{/if}
{/if}
