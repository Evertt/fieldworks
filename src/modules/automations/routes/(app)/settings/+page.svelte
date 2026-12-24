<script lang="ts">
	import type { RouteParams } from "$app/types";

	import ModuleSettingsPage from "#lib/modules/settings/module-settings-page.svelte";
	import AutomationSettings from "#modules/automations/settings/automation-settings.svelte";

	// The props the route passes; this page needs none of them.
	const _props: { params: RouteParams<"/(app)/(modules)/automations/settings"> } = $props();
</script>

<ModuleSettingsPage
	module="automations"
	title={m.automations_title()}
	description={m.automations_description()}
	managersOnly
>
	<AutomationSettings />
</ModuleSettingsPage>
