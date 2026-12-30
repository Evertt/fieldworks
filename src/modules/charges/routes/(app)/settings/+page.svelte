<script lang="ts">
	import type { RouteParams } from "$app/types";

	import DetailItem from "#lib/components/detail-item.svelte";
	import MoneyField from "#lib/components/form/money-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { formatCents } from "#lib/i18n/index.ts";
	import ModuleSettingsPage from "#lib/modules/settings/module-settings-page.svelte";
	import {
		getCharges,
		getTravelAvailability,
		saveCharges,
	} from "#modules/charges/settings.remote.ts";

	const _props: { params: RouteParams<"/(app)/(modules)/charges/settings"> } = $props();
	const [settings, available] = $derived(
		await Promise.all([getCharges(), getTravelAvailability()]),
	);
	const policy = $derived(available && settings.companyTravel ? "hours" : "order");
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
			{#if available}
				<SelectField
					field={saveCharges.fields.companyTravel}
					label={m.charges_between()}
					value={policy}
					description={m.charges_policy_hint()}
					options={[
						{ value: "order", label: m.charges_arriving() },
						{ value: "hours", label: m.charges_hours_only() },
					]}
				/>
			{:else}
				<p class="text-sm text-muted-foreground">{m.charges_hours_disabled()}</p>
			{/if}
		</Field.FieldGroup>
	{/snippet}
	{#snippet details()}
		<DetailItem
			label={m.charges_between()}
			value={policy === "hours" ? m.charges_hours_only() : m.charges_arriving()}
		/>
		{#each rates as [key, label] (key)}
			<DetailItem {label} value={formatCents(settings[key])} />
		{/each}
	{/snippet}
</ModuleSettingsPage>
