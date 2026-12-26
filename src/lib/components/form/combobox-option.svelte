<!--
	@component
	An option of a `Combobox`, ticked when it's the chosen one.
-->
<script lang="ts">
	import CheckIcon from "@lucide/svelte/icons/check";

	import { cn } from "#lib/utils.ts";

	let {
		value,
		label,
		chosen,
		onchoose,
		class: className,
	}: {
		value: string;
		label: string;
		chosen: boolean;
		onchoose: () => void;
		class?: string;
	} = $props();
</script>

<Command.Item {value} class={className} onSelect={onchoose}>
	<CheckIcon class={cn("size-4 shrink-0", !chosen && "invisible")} />
	<span>{label}</span>
</Command.Item>
