<!--
	@component
	The one way to lay out a record's page (an order, a customer, a contract): its header, with the
	trail to it (`list`, then the record), `badges`, `actions`, the Edit button (`edit`) and a menu
	with Delete (`remove`), so the loudest button is never the one that destroys; the notice that someone else changed it (`<ChangedElsewhere>`, for the
	types in `watchedTypes`), and the page read again after the user's own undo or a change the feed
	missed; `summary` (key figures) above the two columns, `main` (two thirds) and `side`; the modules' cards in each column after the page's own (`slots`, the record's
	`points.detail` from `defineRecordPoints()`, given `slotProps`); and its "Activity" card last.

	`cards` are the page's cards that may have nothing in them: one shows once it has something,
	after the column's own. Until then it's a button in the "Add" row under the main column, which
	shows the card, ready to fill in. The modules' own buttons join the row (`slots.add`).

	`layout="masonry"` packs `main` (two columns wide) and `side`'s cards together instead
	(`#lib/components/masonry.ts`): a unit's page. `printMain` prints the main column alone, the
	page's document (an invoice).
-->
<script lang="ts" generics="Props extends Record<string, unknown>">
	import { refreshAll } from "$app/navigation";
	import { page } from "$app/state";
	import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";
	import { type ComponentProps, type Snippet, settled, untrack } from "svelte";
	import { SvelteSet } from "svelte/reactivity";

	import { ACCESS_REVOKED, isGone, type LoggedType } from "#lib/activity/index.ts";
	import type { RecordPoints } from "#lib/extensions/define.ts";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { isOneOf } from "#lib/one-of.ts";

	import ActivityCard from "./activity/activity-card.svelte";
	import { onRecordChange } from "./activity/change-feed.svelte.ts";
	import ChangedElsewhere from "./activity/changed-elsewhere.svelte";
	import { watchedTypes } from "./activity/watched.ts";
	import DeleteDialog from "./form/delete-dialog.svelte";
	import { masonry, masonryGrid } from "./masonry.ts";
	import { type OptionalCard, startIn } from "./optional-card.ts";
	import PageHeader, { type Crumb } from "./page-header.svelte";

	let {
		title,
		subtitle,
		list,
		crumb = title,
		documentTitle,
		badges,
		actions: buttons,
		edit,
		remove,
		subject,
		slots,
		slotProps,
		summary,
		main,
		side,
		cards = [],
		layout = "columns",
		printMain = false,
	}: {
		title: string;
		subtitle?: string;
		/** The trail to the record: its list, and what it's in (a location's customer). */
		list: Crumb | Crumb[];
		/** The record in the trail, if not its title (a unit's serial number). */
		crumb?: string;
		/** The browser tab's title, if not the title and the trail's nearest page. */
		documentTitle?: string;
		/** Next to the title, e.g. its status. */
		badges?: Snippet;
		/** The header's buttons before Edit and Delete, e.g. Print. */
		actions?: Snippet;
		/** The edit page's address, for the Edit button: none, no button. */
		edit?: string;
		/** The menu's Delete: none, no menu. */
		remove?: ComponentProps<typeof DeleteDialog>;
		/** The record's activity subject: its "Activity" card, and the notice of changes elsewhere. */
		subject: { type: LoggedType; id: number };
		/** Above the columns: key figures. */
		summary?: Snippet;
		main: Snippet;
		side?: Snippet;
		/** The page's own cards that may be empty, in their order. */
		cards?: readonly OptionalCard[];
		layout?: "columns" | "masonry";
		/** Prints the main column alone, without the header and the side column. */
		printMain?: boolean;
	} & (
		| {
				/** The modules' cards in each column: the record's `points.detail`. */
				slots: RecordPoints<Props, unknown>["detail"];
				slotProps: Props;
		  }
		| { slots?: undefined; slotProps?: undefined }
	) = $props();

	// The user's own undo or restore, from a toast of a list or in another tab: the notice below doesn't speak of
	// their own changes, and the undo doesn't know which pages show the record. So everything on the
	// page is asked for again, the modules' cards too. Also after a change the feed can't tell (made
	// while it reconnected), which may have been one; but only a real one, as `refreshAll()` reconnects
	// the feed too.
	onRecordChange(
		() => subject,
		(change, at) => {
			if (change ? change.mine && ["undone", "restored"].includes(change.action) : at > 0)
				void refreshAll();
		},
	);

	/**
	 * The optional cards that are on the page, by record: those it added, and those that had something
	 * in them, which stay when the last of it is deleted (from a dialog of the card's own).
	 */
	const opened = new SvelteSet<string>();
	const keyOf = (card: OptionalCard) => `${subject.type}/${subject.id}/${card.id}`;
	const onPage = (card: OptionalCard) => !card.empty || opened.has(keyOf(card));
	// `?add=photos` shows the card where the "Add" row can't: without JavaScript. So it's read once:
	// a page that follows its URL is drawn again whenever a dialog adds its history entry or goes back.
	untrack(() => {
		const asked = page.url.searchParams.get("add");
		for (const card of cards) if (card.add && card.id === asked) opened.add(keyOf(card));
	});
	const addable = $derived(cards.filter((card) => card.add && !onPage(card)));
	$effect(() => {
		for (const card of cards) if (!card.empty) opened.add(keyOf(card));
	});

	// Live: the first thing in a card, added elsewhere, brings the card.
	const awaited = $derived(cards.filter((card) => card.follow && !onPage(card)));
	const awaiting = $derived(awaited.length > 0);
	onRecordChange(
		() => awaiting && subject,
		(change) => {
			if (isGone(change?.action) || change?.action === ACCESS_REVOKED) return;
			for (const { follow } of awaited) {
				if (!follow?.stream || !change || change.stream === follow.stream) follow?.refresh();
			}
		},
	);

	async function add(card: OptionalCard) {
		opened.add(keyOf(card));
		// Once what the card asks for is there too.
		await settled();
		startIn(document.querySelector(`[data-optional-card="${card.id}"]`));
	}

	const trail = $derived([...[list].flat(), { label: crumb }]);
</script>

{#snippet optionalCards(column: "main" | "side")}
	{#each cards as card (keyOf(card))}
		{#if (card.column ?? "main") === column && onPage(card)}
			<div class="contents" data-optional-card={card.id}>
				{@render card.card()}
			</div>
		{/if}
	{/each}
{/snippet}

{#snippet addRow()}
	{#if addable.length || slots}
		<!-- Gone while neither the page nor a module has anything to add. -->
		<div
			class="flex flex-wrap items-center gap-2 not-has-[button,a]:hidden print:hidden"
			role="group"
			aria-label={m.common_add_to_record()}
			data-add-row
		>
			<span class="mr-1 text-sm text-muted-foreground" aria-hidden="true">
				{m.common_add_to_record()}
			</span>
			{#each addable as card (card.id)}
				{const { label, icon: Icon } = $derived(card.add!)}
				<form method="GET" class="contents">
					<Button
						type="submit"
						name="add"
						value={card.id}
						variant="outline"
						size="sm"
						onclick={(event) => {
							event.preventDefault();
							void add(card);
						}}
					>
						<Icon data-icon="inline-start" />
						{label}
					</Button>
				</form>
			{/each}
			{#if slots && slotProps}
				<ExtensionSlot point={slots.add} props={slotProps} notice="inline" />
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet moduleCards(column: "main" | "side")}
	{#if slots && slotProps}
		<ExtensionSlot point={slots[column]} props={slotProps} />
	{/if}
{/snippet}

<div class={["contents", printMain && "print:hidden"]}>
	<PageHeader {title} description={subtitle} breadcrumbs={trail} {documentTitle} {badges}>
		{#snippet actions()}
			{@render buttons?.()}
			{#if edit}
				<Button variant="outline" href={edit}>
					<PencilIcon data-icon="inline-start" />
					{m.common_edit()}
				</Button>
			{/if}
			{#if remove}
				<DeleteDialog {...remove}>
					{#snippet trigger({ ask, pending })}
						<DropdownMenu.Root>
							<DropdownMenu.Trigger>
								{#snippet child({ props })}
									<Button
										{...props}
										variant="outline"
										size="icon"
										aria-label={m.common_bulk_more_actions()}
										disabled={pending}
									>
										{#if pending}<Spinner />{:else}<EllipsisIcon />{/if}
									</Button>
								{/snippet}
							</DropdownMenu.Trigger>
							<DropdownMenu.Content align="end" class="min-w-40">
								<DropdownMenu.Item variant="destructive" onclick={ask}>
									<Trash2Icon />{remove.label ?? m.common_delete()}
								</DropdownMenu.Item>
							</DropdownMenu.Content>
						</DropdownMenu.Root>
					{/snippet}
				</DeleteDialog>
			{/if}
		{/snippet}
	</PageHeader>
</div>

{#if isOneOf(watchedTypes, subject.type)}
	<ChangedElsewhere type={subject.type} id={subject.id} />
{/if}

<!-- Anew for another record: a list folded open or a dialog is of the record it was opened on. -->
{#key `${subject.type}/${subject.id}`}
	{@render summary?.()}

	{#if layout === "masonry"}
		{@render addRow()}
		<!-- Columns at least 17rem wide (a card's header with a button still fits), three at most, by
		the page's width rather than the window's (the sidebar takes 16rem of it): one on a phone and
		next to the sidebar on a tablet, two on a small laptop, three on a laptop. The slots' wrappers
		are `display: contents`, so each of the modules' cards is placed on its own. -->
		<div
			class={[
				masonryGrid,
				"grid-cols-[repeat(auto-fill,minmax(min(100%,max(17rem,calc((100%_-_3rem)/3))),1fr))] gap-6",
			]}
			data-record-cards
			{@attach masonry}
		>
			<div class="min-w-0" data-wide>
				{@render main()}
			</div>
			{@render side?.()}
			{@render optionalCards("main")}
			{@render optionalCards("side")}
			{@render moduleCards("main")}
			{@render moduleCards("side")}
			<ActivityCard type={subject.type} id={subject.id} />
		</div>
	{:else}
		<div class="grid items-start gap-6 lg:grid-cols-3" data-record-columns>
			<div class={["flex min-w-0 flex-col gap-6 lg:col-span-2", printMain && "print:col-span-3"]}>
				{@render main()}
				{@render optionalCards("main")}
				{@render moduleCards("main")}
				{@render addRow()}
			</div>
			<div class={["flex min-w-0 flex-col gap-6", printMain && "print:hidden"]}>
				{@render side?.()}
				{@render optionalCards("side")}
				{@render moduleCards("side")}
				<ActivityCard type={subject.type} id={subject.id} />
			</div>
		</div>
	{/if}
{/key}
