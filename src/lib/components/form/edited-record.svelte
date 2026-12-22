<!--
	@component
	What an edit page puts around its record's form (`children`, a `RecordForm`): the notice that
	someone else changed the record (`ChangedElsewhere`), and loading its latest version from there
	and from the form's own refusal, which starts the form afresh.

	A form is filled once, from the record as it was read then, and its save is refused once the
	record changed after that version (`refuseIfChanged()`). So what fills the form may be newer than
	its version, but never older.

	Only the server's own page has just read them. After a navigation in the browser, a query may
	still hold the answer to an earlier visit, a preload or a hover card, so the form waits until
	they're read afresh:
	- `refresh` reads the queries that fill the form, for a record that comes with its version in one
	  answer.
	- `latest` is for a form whose modules' parts have queries of their own (an order's lines). It
	  reads the record's version afresh; after it, everything the page reads is read again.

	A draft that comes back with the page is kept while the form waits (`HeldDraft`). So the form's
	`snapshot` is the record's `type`.

	Put it in a `{#key}` of the record's name in the address, so another record starts afresh.
-->
<script lang="ts">
	import { goto, refreshAll } from "$app/navigation";
	import { page } from "$app/state";
	import { onDestroy, onMount, type Snippet } from "svelte";

	import ChangedElsewhere from "#lib/components/activity/changed-elsewhere.svelte";
	import type { WatchedType } from "#lib/components/activity/watched.ts";

	import { isFirstPage, provideReload, Reload } from "./edited-record.svelte.ts";
	import HeldDraft from "./held-draft.svelte";

	let {
		type,
		record,
		locked = false,
		refresh,
		latest,
		children,
	}: {
		/** The record's activity subject type, e.g. `order`. */
		type: WatchedType;
		record: { id: number; version: number };
		/**
		 * Whether `children` shows that it can't be edited now, instead of the form: then there's no
		 * notice to load the latest version, which would drop a draft that isn't shown.
		 */
		locked?: boolean;
		/** The form, given the version it's filled from. */
		children: Snippet<[version: number]>;
	} & (
		| {
				/** Reads the queries that fill the form afresh. */
				refresh: () => Promise<unknown>;
				latest?: never;
		  }
		| {
				refresh?: never;
				/** Reads the record afresh and answers its version, for a form with modules' parts. */
				latest: () => Promise<number>;
		  }
	) = $props();

	/** The version read before the page's other data; none while the page is as the server sent it. */
	let version = $state<number>();
	/** How often the latest version was loaded: each time starts the form afresh. */
	let loaded = $state(0);
	let ready = $state(isFirstPage());
	let failure = $state.raw<{ error: unknown }>();

	let gone = false;
	onDestroy(() => (gone = true));

	async function load() {
		if (latest) {
			const read = await latest();
			// The user went on to another page meanwhile, which has its own data to load.
			if (gone) return;
			await refreshAll();
			version = read;
		} else await refresh?.();
		loaded++;
		ready = true;
	}

	const reload = new Reload(async () => {
		// The history entry may still hold what was typed (after coming back to the page), which would
		// fill the form again: replacing the entry drops it.
		await goto("", { shallow: true, replace: true, state: page.state });
		await load();
	});
	provideReload(reload);

	// Once mounted, so a preload of the page (a fork, which mounts nothing) doesn't load everything.
	onMount(async () => {
		if (ready) return;
		reload.loading = true;
		try {
			await load();
		} catch (error) {
			failure = { error };
		}
		reload.loading = false;
	});

	/** Fails the page's boundary with what `latest` or its data failed with. */
	const fail = (error: unknown): never => {
		throw error;
	};
</script>

{#key loaded}
	{#if !locked}
		<ChangedElsewhere {type} id={record.id} {reload} />
	{/if}
	{#if failure}
		{fail(failure.error)}
	{:else if ready}
		{@render children(version ?? record.version)}
	{:else}
		<HeldDraft id={type} />
		<Spinner class="mx-auto my-12 size-6" />
	{/if}
{/key}
