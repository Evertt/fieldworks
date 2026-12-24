<script lang="ts">
	import type { RouteParams } from "$app/types";

	import DetailItem from "#lib/components/detail-item.svelte";
	import MoneyField from "#lib/components/form/money-field.svelte";
	import { formatCents } from "#lib/i18n/index.ts";
	import ModuleSettingsPage from "#lib/modules/settings/module-settings-page.svelte";
	import { getCharges, saveCharges } from "#modules/charges/settings.remote.ts";

	const _props: { params: RouteParams<"/(app)/(modules)/charges/settings"> } = $props();
	const settings = $derived(await getCharges());
	const rates = $derived([
		["travel", m.charges_travel()],
		["distance", m.charges_distance()],
		["callOut", m.charges_call_out()],
		["extra", m.charges_extra()],
	] as const);
</script>

<ModuleSettingsPage
	module="charges"
	title={m.charges_title()}
	description={m.charges_intro()}
	form={saveCharges}
>
	{#snippet fields()}
		<Field.FieldGroup>
			{#each rates as [key, label] (key)}
				<MoneyField field={saveCharges.fields[key]} {label} cents={settings[key]} />
			{/each}
		</Field.FieldGroup>
	{/snippet}
	{#snippet details()}
		{#each rates as [key, label] (key)}
			<DetailItem {label} value={formatCents(settings[key])} />
		{/each}
	{/snippet}
</ModuleSettingsPage>
