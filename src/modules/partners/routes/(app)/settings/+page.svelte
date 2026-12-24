<script lang="ts">
	import type { RouteParams } from "$app/types";

	import { canManage } from "#lib/auth/can-manage.ts";
	import ModuleSettingsPage from "#lib/modules/settings/module-settings-page.svelte";
	import Companies from "#modules/partners/companies.svelte";

	const _props: { params: RouteParams<"/(app)/(modules)/partners/settings"> } = $props();
</script>

<ModuleSettingsPage
	module="partners"
	title={m.partnerships_title()}
	description={m.partnerships_description()}
>
	{#if await canManage()}<Companies />{:else}<p>{m.common_settings_managers()}</p>{/if}
</ModuleSettingsPage>
