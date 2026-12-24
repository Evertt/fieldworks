<script lang="ts">
	import type { RouteParams } from "$app/types";

	import { canManage } from "#lib/auth/can-manage.ts";
	import ModuleSettingsPage from "#lib/modules/settings/module-settings-page.svelte";
	import PlaceSettings from "#modules/materials/settings/place-settings.svelte";

	// The props the route passes; this page needs none of them.
	const _props: { params: RouteParams<"/(app)/(modules)/materials/settings"> } = $props();
</script>

<ModuleSettingsPage
	module="materials"
	title={m.materials_module_name()}
	description={m.materials_module_description()}
>
	{#if await canManage()}<PlaceSettings />{:else}<p>{m.common_settings_managers()}</p>{/if}
</ModuleSettingsPage>
