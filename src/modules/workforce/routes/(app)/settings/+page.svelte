<script lang="ts">
	import type { RouteParams } from "$app/types";

	import ModuleSettingsPage from "#lib/modules/settings/module-settings-page.svelte";
	import Settings from "#modules/workforce/settings.svelte";
	const _props: { params: RouteParams<"/(app)/(modules)/workforce/settings"> } = $props();
</script>

<ModuleSettingsPage
	module="workforce"
	title={m.workforce_title()}
	description={m.workforce_description()}
	managersOnly
>
	<Settings />
</ModuleSettingsPage>
