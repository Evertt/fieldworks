<!--
	@component
	A customer's first dock, in their page's "Add" row, for managers.
-->
<script lang="ts">
	import { canManage } from "#lib/auth/can-manage.ts";

	import { getCustomerDocks } from "../../docks.remote.ts";
	import DockDialog from "../../form/dock-dialog.svelte";

	let { code }: { code: string } = $props();

	const [data, manager] = $derived(await Promise.all([getCustomerDocks(code), canManage()]));
</script>

{#if manager && data.sites.length}
	<DockDialog {data} label={m.docks_add_first()} offered={!data.docks.length} />
{/if}
