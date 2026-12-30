<!-- Hide sections without unmounting their forms. A late save still belongs to the same draft. -->
<script lang="ts">
	import type { Snippet } from "svelte";

	let {
		current,
		view,
		alsoOnOverview = false,
		children,
	}: {
		/** The app's current view, or null on the web where the visit is one page. */
		current: string | null;
		view: "overview" | "work" | "time" | "photos" | "chat" | "notes" | "complete";
		/** A completed visit shows the signed or unsigned record on the overview too. */
		alsoOnOverview?: boolean;
		children: Snippet;
	} = $props();

	const visible = $derived(
		current === null || current === view || (alsoOnOverview && current === "overview"),
	);
	const work = $derived(view === "work");
</script>

<div
	class={visible ? "contents" : "hidden"}
	id={work ? "visit-work" : undefined}
	data-part-work={work ? "" : undefined}
	data-part={view !== "overview" && !work && !alsoOnOverview ? "" : undefined}
>
	{@render children()}
</div>
