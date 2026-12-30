<script lang="ts" module>
	import { browser } from "$app/env";

	/** The label command is bundled only on iOS. The Android scanner and manual search stay available. */
	export const canReadLabel =
		__MOBILE_BACKEND__ && browser && /iPhone|iPad|Macintosh/.test(navigator.userAgent);
</script>

<script lang="ts">
	import { onDestroy } from "svelte";

	import { shrinkPhoto } from "#lib/shrink-photo.ts";

	import { labelMatches, labelValues, type LabelEntry } from "./label-values.ts";

	let {
		entries,
		photo,
		assigned = false,
		onchoose,
	}: {
		entries: LabelEntry[];
		/** A single local JPEG already chosen in the photo draft. Otherwise make a private lookup. */
		photo?: File;
		assigned?: boolean;
		onchoose: (id: number) => void;
	} = $props();

	let input = $state<HTMLInputElement | null>(null);
	let pending = $state(false);
	let failed = $state(false);
	let values = $state.raw<ReturnType<typeof labelValues>>();
	const matches = $derived(labelMatches(entries, values ?? []));
	const labels = {
		article: m.common_label_article,
		model: m.common_label_model,
		serial: m.common_label_serial,
		unknown: m.common_label_number,
	};
	let requestId = 0;
	onDestroy(() => {
		requestId++;
	});

	function close() {
		requestId++;
		pending = false;
		values = undefined;
	}

	async function read(file: File, prepared: boolean) {
		const current = ++requestId;
		pending = true;
		failed = false;
		values = undefined;
		try {
			const image = prepared ? file : await shrinkPhoto(file);
			const bytes = await image.arrayBuffer();
			const { invoke } = await import("@tauri-apps/api/core");
			if (current !== requestId) return;
			const result = await invoke<string[]>("read_label", bytes);
			if (current === requestId) values = labelValues(result);
		} catch {
			if (current === requestId) {
				failed = true;
				values = [];
			}
		} finally {
			if (current === requestId) pending = false;
		}
	}

	export function start() {
		if (photo) void read(photo, true);
		else input?.click();
	}
</script>

{#if photo}
	<Button type="button" class="min-h-12" variant="outline" onclick={start} disabled={pending}>
		{m.common_read_plate()}
	</Button>
{:else}
	<!-- Never submitted as an order photo. Release the input's reference immediately. -->
	<input
		bind:this={input}
		type="file"
		accept="image/*"
		hidden
		data-private
		onchange={(event) => {
			const { currentTarget } = event;
			const file = currentTarget.files?.[0];
			currentTarget.value = "";
			if (file) void read(file, false);
		}}
	/>
{/if}
{#if pending || values}
	<section
		class="flex flex-col gap-2 rounded-lg border p-3 text-sm wrap-anywhere"
		data-private
		aria-label={m.common_read_plate()}
	>
		{#if pending}
			<p role="status" class="flex gap-2"><Spinner />{m.common_label_reading()}</p>
		{:else if values?.length}
			<p>{m.common_label_review()}</p>
			<dl>
				{#each values as item, i (i)}
					<div class="flex flex-wrap justify-between gap-2">
						<dt>{labels[item.field]()}</dt>
						<dd class="font-medium">{item.value}</dd>
					</div>
				{/each}
			</dl>
			{#if assigned}<p>{m.common_label_assigned()}</p>{/if}
			{#each matches.slice(0, 5) as match (match.entry.id)}
				{#if assigned}
					<p class="font-medium">{match.entry.name}</p>
				{:else}
					<Button
						type="button"
						variant="outline"
						class="h-auto min-h-12 whitespace-normal"
						onclick={() => {
							close();
							onchoose(match.entry.id);
						}}
					>
						{photo
							? m.common_label_select({ name: match.entry.name })
							: m.common_label_lookup({ name: match.entry.name })}
					</Button>
				{/if}
			{:else}
				<p role="status">{m.common_label_no_match()}</p>
			{/each}
			{#if matches.length > 5}
				<p>{m.common_label_many()}</p>
			{/if}
		{:else}
			<p role="status">{failed ? m.common_label_failed() : m.common_label_unreadable()}</p>
		{/if}
		<Button type="button" variant="ghost" class="min-h-12" onclick={close}
			>{m.common_cancel()}</Button
		>
	</section>
{/if}
