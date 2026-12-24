<!--
	@component
	The links under a feed that shows the newest first, a page at a time: "Older" to the page before
	the id its query answered as `older` (none if it's `null`), "Newest" back to the first page. The
	page is in the URL (`?before=`), which the page reads with `beforeIn(page.url)` for its query, so
	back, forward and a reload keep it. The other parameters stay as they are.
-->
<script module lang="ts">
	/** The id the page's entries come before, from the URL; none on the first page or if malformed. */
	export function beforeIn(url: { searchParams: Pick<URLSearchParams, "get"> }) {
		const before = Number(url.searchParams.get("before"));
		return Number.isSafeInteger(before) && before > 0 ? before : undefined;
	}
</script>

<script lang="ts">
	import { page } from "$app/state";
	import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
	import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";

	let { older }: { older: number | null } = $props();

	const before = $derived(beforeIn(page.url));

	/** This page's URL with another `before`. */
	function to(id: number | null) {
		const params = new URLSearchParams(page.url.search);
		if (id === null) params.delete("before");
		else params.set("before", String(id));
		const query = params.toString();
		return `${page.url.pathname}${query ? `?${query}` : ""}`;
	}
</script>

{#if before || older}
	<nav class="flex w-full justify-between gap-2 print:hidden" aria-label={m.common_older_pages()}>
		{#if before}
			<Button variant="outline" size="sm" href={to(null)}>
				<ArrowLeftIcon data-icon="inline-start" />
				{m.common_newest()}
			</Button>
		{/if}
		{#if older}
			<Button variant="outline" size="sm" class="ms-auto" href={to(older)}>
				{m.common_older()}
				<ArrowRightIcon data-icon="inline-end" />
			</Button>
		{/if}
	</nav>
{/if}
