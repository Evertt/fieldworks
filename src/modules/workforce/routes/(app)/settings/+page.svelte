<script lang="ts">
	import type { RouteParams } from "$app/types";

	import { canManage } from "#lib/auth/can-manage.ts";
	import ModuleSettingsPage from "#lib/modules/settings/module-settings-page.svelte";
	import Settings from "#modules/workforce/settings.svelte";
	const _props: { params: RouteParams<"/(app)/(modules)/workforce/settings"> } = $props();
</script>

<ModuleSettingsPage
	module="workforce"
	title={m.workforce_title()}
	description={m.workforce_description()}
>
	{#if await canManage()}<Settings />{:else}<p>{m.common_settings_managers()}</p>{/if}
</ModuleSettingsPage>
