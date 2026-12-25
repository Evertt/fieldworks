<!--
	@component
	A customer's first dock, in their page's "Add" row, for managers.
-->
<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";

	import { canManage } from "#lib/auth/can-manage.ts";
	import AddFirst from "#lib/components/add-first.svelte";

	import { getCustomerDocks } from "../../docks.remote.ts";
	import DockDialog from "../../form/dock-dialog.svelte";

	let { code }: { code: string } = $props();

	const [data, manager] = $derived(await Promise.all([getCustomerDocks(code), canManage()]));
</script>

{#if manager && data.sites.length}
	<AddFirst empty={!data.docks.length} label={m.docks_add_first()} icon={PlusIcon}>
		{#snippet children(dialog)}<DockDialog bind:open={dialog.open} {data} />{/snippet}
	</AddFirst>
{/if}
