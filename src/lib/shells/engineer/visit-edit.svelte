<!-- Before a submission that would close this editor, let the engineer settle the change. -->
<script lang="ts">
	import { goto } from "$app/navigation";
	import { tick } from "svelte";

	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import { connectionMessage } from "#lib/errors/messages.ts";

	import type { VisitEdit } from "./visit-edits.svelte.ts";

	let { edit, href }: { edit: VisitEdit; href?: string } = $props();

	async function review() {
		const target = edit.target();
		if (href) await goto(href);
		await tick();
		if (!target) return;
		target.scrollIntoView({ block: "center" });
		const focus =
			target instanceof HTMLFormElement
				? target.querySelector<HTMLElement>(
						'[aria-invalid="true"], input:not([type="hidden"]):not(:disabled), textarea, button:not(:disabled)',
					)
				: target;
		focus?.focus({ preventScroll: true });
	}
</script>

<section class="flex flex-col gap-3 rounded-xl border bg-card p-4" data-visit-edit>
	<h3 class="font-semibold wrap-anywhere" role="status">
		{edit.pending()
			? m.portal_edit_saving({ section: edit.label() })
			: m.portal_edit_unsaved({ section: edit.label() })}
	</h3>
	{#if edit.detail}<p class="text-sm wrap-anywhere whitespace-pre-line">{edit.detail()}</p>{/if}
	{#if edit.failed}
		<p class="text-sm text-destructive" role="alert">
			{edit.disconnected ? connectionMessage(edit.disconnected) : m.portal_edit_failed()}
		</p>
	{/if}
	{#if !edit.pending()}
		{#if edit.disconnected?.outcome === "unknown" && edit.checkSaved}
			<Button type="button" class="h-auto min-h-12 whitespace-normal" onclick={edit.checkSaved}>
				{m.common_check_saved()}
			</Button>
		{:else if edit.disconnected?.outcome !== "unknown" && (edit.canSave?.() ?? true)}
			<Button
				type="button"
				class="h-auto min-h-12 whitespace-normal"
				onclick={() => {
					if (!edit.submit()) void review();
				}}
			>
				{m.portal_edit_save()}
			</Button>
		{/if}
		<Button type="button" variant="outline" onclick={review}>{m.portal_edit_review()}</Button>
		{#if !edit.verifyBeforeDiscard || edit.disconnected?.outcome !== "unknown"}
			<ConfirmDialog
				title={m.portal_edit_discard_title({ section: edit.label() })}
				confirmLabel={m.portal_edit_discard()}
				destructive
				onconfirm={async () => edit.discard()}
			>
				{#snippet trigger(props)}
					<Button {...props} type="button" variant="ghost">{m.portal_edit_discard()}</Button>
				{/snippet}
			</ConfirmDialog>
		{/if}
	{/if}
</section>
