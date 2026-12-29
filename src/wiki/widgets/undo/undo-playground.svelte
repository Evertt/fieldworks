<!--
	@component
	Try undo on a made-up order: give it a status, and its toast offers Undo with the app's own ring
	(`UndoRing`) for the window (`UNDO_SECONDS`). As in the office, closing the toast only hides the
	offer, and the app's own shortcut (`UndoShortcut`) undoes the newest. Your colleague can change it
	too, after which your undo is refused, and on an order the customer reported there's none; both as
	the server decides it (`undo-playground.ts`). The history shows each change, an undone one marked
	so, and the undo after it. Nothing is sent anywhere: it's all in the page.
-->
<script lang="ts">
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import OctagonXIcon from "@lucide/svelte/icons/octagon-x";
	import RotateCcwIcon from "@lucide/svelte/icons/rotate-ccw";
	import XIcon from "@lucide/svelte/icons/x";
	import { onDestroy } from "svelte";

	import { UNDO_SECONDS } from "#lib/activity/undo.ts";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import UndoRing from "#lib/components/undo/undo-ring.svelte";
	import UndoShortcut from "#lib/components/undo/undo-shortcut.svelte";
	import { label } from "#lib/i18n/index.ts";
	import { type ManualOrderStatus } from "#lib/models.ts";
	import { orderStatusDisplay } from "#lib/orders/index.ts";
	import InlineCode from "#wiki/parts/inline-code.svelte";

	import { choices, colleague, type PlayEntry, playgroundOrder } from "./undo-playground.ts";
	import { undoSession } from "./undo-session.svelte.ts";

	let {
		seconds = UNDO_SECONDS,
	}: {
		/** How long a change can be undone (the app's window; shorter in a test). */
		seconds?: number;
	} = $props();

	const id = $props.id();

	const session = undoSession(() => seconds);
	onDestroy(session.dispose);
	const { change, close, startOver, undo, undoNewest } = session;
	const order = $derived(session.order);
	const statusLabel = (status: ManualOrderStatus) => label("orderStatus", status);

	/** An entry as the history reads it; only you undo here. */
	const sentence = (entry: PlayEntry) => {
		const subject = playgroundOrder;
		if (entry.action === "undone") return m.wiki_undo_you_undid({ subject });
		return entry.who === "you"
			? m.wiki_undo_you_updated({ subject })
			: m.activity_action_updated({ user: colleague, subject });
	};

	const newestFirst = $derived(order.entries.toReversed());
</script>

<!-- Anywhere on the page, as in the office. -->
<UndoShortcut undo={undoNewest} />

<figure
	class="not-prose @container my-6 rounded-xl border bg-card p-3 text-card-foreground sm:p-4"
	aria-label={m.wiki_undo_playground()}
>
	<div class="grid gap-4 @xl:grid-cols-2">
		<div class="flex flex-col gap-3">
			<div class="flex flex-wrap items-center gap-2">
				<span class="font-mono text-sm font-semibold">{playgroundOrder}</span>
				<EnumBadge display={orderStatusDisplay} value={order.status} data-playground-status />
			</div>
			<div class="flex items-center gap-2">
				<Switch
					id="{id}-reported"
					bind:checked={() => order.reported, (reported) => startOver(reported)}
				/>
				<Label for="{id}-reported">{m.wiki_undo_reported()}</Label>
			</div>
			<div class="grid gap-1.5">
				<Label for="{id}-status" class="text-xs text-muted-foreground">
					{m.wiki_undo_give_status()}
				</Label>
				<div class="flex flex-wrap gap-2">
					<NativeSelect.Root id="{id}-status" bind:value={session.chosen} size="sm">
						<NativeSelect.Option value="">{m.common_bulk_choose()}</NativeSelect.Option>
						{#each choices(order) as status (status)}
							<NativeSelect.Option value={status}>{statusLabel(status)}</NativeSelect.Option>
						{/each}
					</NativeSelect.Root>
					<Button
						size="sm"
						disabled={session.chosen === ""}
						onclick={() => {
							if (session.chosen !== "") change("you", session.chosen);
						}}
					>
						{m.common_bulk_apply()}
					</Button>
				</div>
			</div>
			<div class="flex flex-wrap gap-2">
				<Button
					variant="outline"
					size="sm"
					onclick={() => change("colleague", choices(order).at(-1)!)}
				>
					{m.wiki_undo_colleague_changes({ name: colleague })}
				</Button>
				<Button variant="ghost" size="sm" onclick={() => startOver()}>
					<RotateCcwIcon />
					{m.wiki_undo_start_over()}
				</Button>
			</div>
			<p class="text-xs text-muted-foreground">
				<InlineCode
					text={m.wiki_undo_shortcut()}
					class="rounded bg-muted px-1 py-0.5 font-mono text-[0.7rem] text-foreground"
				/>
			</p>
		</div>

		<div class="flex flex-col gap-2">
			<p class="text-xs font-medium tracking-wide text-muted-foreground uppercase">
				{m.wiki_undo_history()}
			</p>
			{#if newestFirst.length}
				<ul class="flex flex-col divide-y text-sm" data-playground-history>
					{#each newestFirst as entry (entry.id)}
						<li class="flex flex-col gap-0.5 py-2 first:pt-0">
							<p>
								{sentence(entry)}
								{#if entry.undone}
									<Badge variant="secondary">{m.activity_entry_undone()}</Badge>
								{/if}
							</p>
							<p class="text-muted-foreground">
								{m.orders_field_status()}: {statusLabel(entry.from)} → {statusLabel(entry.to)}
							</p>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-sm text-muted-foreground">{m.wiki_undo_history_empty()}</p>
			{/if}
		</div>
	</div>

	<!-- The toasts, where the app shows them: newest at the bottom. -->
	<ol class="mt-4 flex min-h-12 flex-col gap-2" aria-live="polite" data-playground-toasts>
		{#each session.toasts as toast (toast.key)}
			{const offer = $derived(toast.offer)}
			<li
				class="flex items-center gap-2 rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-sm"
				data-tone={toast.tone}
			>
				{#if toast.tone === "success"}
					<CircleCheckIcon class="size-4 shrink-0 text-success" aria-hidden="true" />
				{:else}
					<OctagonXIcon class="size-4 shrink-0 text-destructive" aria-hidden="true" />
				{/if}
				<div class="min-w-0 flex-1">
					<p>{toast.text}</p>
					{#if toast.detail}
						<p class="text-muted-foreground">{toast.detail}</p>
					{/if}
				</div>
				{#if offer}
					<Button size="sm" class="h-7 gap-1.5" onclick={() => undo(offer)}>
						<UndoRing until={offer.until} {seconds} />
						{m.common_undo()}
					</Button>
				{/if}
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={m.common_close()}
					onclick={() => close(toast.key)}
				>
					<XIcon />
				</Button>
			</li>
		{/each}
	</ol>
</figure>
