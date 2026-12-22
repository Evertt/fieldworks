<!--
	@component
	What an edit page puts around its record's form (`children`, a `RecordForm`): the notice that
	someone else changed the record (`ChangedElsewhere`), and loading its latest version from there
	and from the form's own refusal, which starts the form afresh.

	A form is filled once, from the record as it was read then, and its save is refused once the
	record changed after that version (`refuseIfChanged()`). So what fills the form may be newer than
	its version, but never older. A form whose modules' parts have queries of their own (an order's
	lines) passes `latest`, which reads the record's version afresh: the form then waits for that
	version and, after it, for everything the page reads. Only the server's own page has read them in
	that order: a query the browser asked for on an earlier visit, or for a preload, may be from
	before the change that the version counts.

	Put it in a `{#key}` of the record's name in the address, so another record starts afresh.
-->
<script lang="ts">
	import { goto, refreshAll } from "$app/navigation";
	import { page } from "$app/state";
	import { onDestroy, onMount, type Snippet } from "svelte";

	import ChangedElsewhere from "#lib/components/activity/changed-elsewhere.svelte";
	import type { WatchedType } from "#lib/components/activity/watched.ts";

	import { isFirstPage, provideReload, Reload } from "./edited-record.svelte.ts";

	let {
		type,
		record,
		latest,
		children,
	}: {
		/** The record's activity subject type, e.g. `order`. */
		type: WatchedType;
		record: { id: number; version: number };
		/** Reads the record afresh and answers its version, for a form with modules' parts. */
		latest?: () => Promise<number>;
		/** The form, given the version it's filled from. */
		children: Snippet<[version: number]>;
	} = $props();

	/** The version read before the page's other data; none while the page is as the server sent it. */
	let version = $state<number>();
	/** How often the latest version was loaded: each time starts the form afresh. */
	let loaded = $state(0);
	// A client navigation can reuse an old hover card's answer. Refresh before filling the form.
	let ready = $state(isFirstPage());
	let failure = $state.raw<{ error: unknown }>();

	let gone = false;
	onDestroy(() => (gone = true));

	async function load() {
		const read = await latest?.();
		// The user went on to another page meanwhile, which has its own data to load.
		if (gone) return;
		await refreshAll();
		version = read;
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
	<ChangedElsewhere {type} id={record.id} {reload} />
	{#if failure}
		{fail(failure.error)}
	{:else if ready}
		{@render children(version ?? record.version)}
	{:else}
		<Spinner class="mx-auto my-12 size-6" />
	{/if}
{/key}
