<!--
	@component
	Settings that only managers see (`canManage()`): the others read that they can't change them. The
	gates (`forManagers`) refuse them besides. A module's settings page has it as `managersOnly`.
-->
<script lang="ts">
	import type { Snippet } from "svelte";

	import { canManage } from "./can-manage.ts";

	let { children }: { children: Snippet } = $props();
</script>

{#if await canManage()}
	{@render children()}
{:else}
	<p>{m.common_settings_managers()}</p>
{/if}
