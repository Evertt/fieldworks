<script lang="ts">
	import { onMount } from "svelte";

	import { ran } from "#lib/components/form/submitted.ts";

	import { sendQueuedNote } from "./my/portal.remote.ts";
	import { deliver, partition, phoneStore, wake, type Pending } from "./note-outbox.ts";

	let { owner }: { owner: string } = $props();
	const scope = $derived(partition(owner));
	const store = $derived(phoneStore(scope));
	let pending = $state<Pending[]>([]);
	let failed = $state(false),
		busy = $state(false);
	async function drain(retry?: string) {
		if (busy) return;
		busy = true;
		try {
			pending = await store.list();
			failed = false;
			await deliver(store, owner, scope, async (note) => await sendQueuedNote(note), retry);
			pending = await store.list();
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}
	onMount(() => {
		const run = () => void drain();
		const timer = setInterval(() => {
			if (!document.hidden && (failed || pending.some((row) => !row.held))) run();
		}, 30000);
		window.addEventListener(wake, run);
		window.addEventListener("online", run);
		window.addEventListener("focus", run);
		run();
		return () => {
			clearInterval(timer);
			window.removeEventListener(wake, run);
			window.removeEventListener("online", run);
			window.removeEventListener("focus", run);
		};
	});
</script>

{#if failed}<p role="alert">{m.portal_queue_storage()}</p>{/if}
{#each pending as row (row.key)}
	<details class="mx-4 my-2 rounded-md border p-3 text-sm">
		<summary>{m.portal_queue_pending()} · {row.number}</summary>
		<p class="break-words whitespace-pre-wrap">{row.text}</p>
		{#if row.held}<p>{m.portal_queue_conflict()}</p>{/if}
		<Button variant="outline" disabled={busy} onclick={() => drain(row.key)}
			>{m.portal_queue_retry()}</Button
		>
		{#if row.held}<Button
				variant="ghost"
				disabled={busy}
				onclick={async () => {
					if (await ran(store.remove(row.key))) await drain();
				}}>{m.portal_queue_discard()}</Button
			>{/if}
	</details>
{/each}
