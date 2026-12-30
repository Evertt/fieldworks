<!-- A new order's form as far as its draft goes, in a planner shell of its own or a `shell` given. -->
<script lang="ts">
	import { untrack } from "svelte";

	import { continueDrafts } from "#lib/orders/form/draft-continuation.svelte.ts";
	import { provideOrderDrafts } from "#lib/orders/form/order-drafts.ts";

	type Shell = ReturnType<typeof provideOrderDrafts>;

	let {
		shell,
		order,
		onready,
	}: {
		shell?: Shell;
		order: Parameters<typeof continueDrafts>[1];
		onready: (shell: Shell, drafts: ReturnType<typeof continueDrafts>) => void;
	} = $props();

	untrack(() => {
		const own = shell ?? provideOrderDrafts();
		onready(own, continueDrafts(own, order));
	});
</script>
