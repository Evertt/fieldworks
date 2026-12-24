<script lang="ts">
	import type { RouteParams } from "$app/types";

	import { canManage } from "#lib/auth/can-manage.ts";
	import ModuleSettingsPage from "#lib/modules/settings/module-settings-page.svelte";
	import AutomationSettings from "#modules/automations/settings/automation-settings.svelte";

	// The props the route passes; this page needs none of them.
	const _props: { params: RouteParams<"/(app)/(modules)/automations/settings"> } = $props();
</script>

<ModuleSettingsPage
	module="automations"
	title={m.automations_title()}
	description={m.automations_description()}
>
	{#if await canManage()}<AutomationSettings />{:else}<p>{m.common_settings_managers()}</p>{/if}
</ModuleSettingsPage>
