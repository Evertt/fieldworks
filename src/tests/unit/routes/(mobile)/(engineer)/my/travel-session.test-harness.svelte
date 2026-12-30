<script lang="ts">
	import { untrack } from "svelte";

	import {
		getTravel,
		provideTravel,
	} from "#routes/(mobile)/(engineer)/my/travel-assistance.svelte.ts";
	let {
		owner,
		connect,
	}: { owner: string; connect: (controller: ReturnType<typeof getTravel>) => void } = $props();
	provideTravel(() => owner);
	untrack(() => connect(getTravel()));
</script>
