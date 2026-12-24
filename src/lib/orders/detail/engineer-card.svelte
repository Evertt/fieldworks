<!--
	@component
	The engineer an order is assigned to, on its page: their name (linked to their page), region,
	specialty, rate and how to reach them, or that nobody is assigned yet. Below it, who works on it
	besides them, and a dialog to choose them (`choices`, while the order can be changed).
-->
<script lang="ts">
	import UsersIcon from "@lucide/svelte/icons/users";

	import DetailItem from "#lib/components/detail-item.svelte";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { EngineerLink } from "#lib/engineers/components.ts";
	import { engineerSpecialtyDisplay } from "#lib/engineers/index.ts";
	import { formatCents } from "#lib/i18n/index.ts";

	import type { getOrder } from "../order.remote.ts";
	import { setOrderColleagues } from "./colleagues.remote.ts";

	type Data = Awaited<ReturnType<typeof getOrder>>;

	let {
		orderId,
		version,
		engineer,
		colleagues,
		choices,
	}: {
		orderId: number;
		version: number;
		engineer: Data["order"]["engineer"];
		colleagues: Data["colleagues"];
		/** The engineers to choose from; none while the order can't be changed. */
		choices?: readonly { id: number; name: string }[];
	} = $props();

	const form = $derived(setOrderColleagues.for(String(orderId)));
	// Those on it who left the company can still be taken off.
	const options = $derived([
		...(choices ?? []).filter((one) => one.id !== engineer?.id),
		...colleagues.filter((one) => !choices?.some((choice) => choice.id === one.id)),
	]);
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.orders_engineer()}</Card.Title>
		{#if engineer}
			<Card.Description>{m.orders_engineer_region({ region: engineer.region })}</Card.Description>
			<Card.Action>
				<EnumBadge display={engineerSpecialtyDisplay} value={engineer.specialty} />
			</Card.Action>
		{/if}
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		{#if engineer}
			<dl class="grid grid-cols-2 gap-4">
				<DetailItem label={m.orders_detail_name()}>
					<EngineerLink
						id={engineer.id}
						name={engineer.name}
						class="underline-offset-4 hover:underline"
					/>
				</DetailItem>
				<DetailItem
					label={m.orders_detail_hourly_rate()}
					value={formatCents(engineer.hourlyRate)}
				/>
				<DetailItem
					label={m.orders_detail_email()}
					value={engineer.email}
					href={`mailto:${engineer.email}`}
				/>
				<DetailItem
					label={m.orders_detail_phone()}
					value={engineer.phone}
					href={`tel:${engineer.phone}`}
				/>
			</dl>
		{:else}
			<p class="text-sm text-muted-foreground">{m.orders_no_engineer()}</p>
		{/if}
		{#if colleagues.length}
			<div class="flex flex-col gap-1" data-colleagues>
				<h3 class="text-xs text-muted-foreground">{m.orders_colleagues()}</h3>
				<ul class="flex flex-col gap-1 text-sm">
					{#each colleagues as colleague (colleague.id)}
						<li>
							<EngineerLink
								id={colleague.id}
								name={colleague.name}
								class="underline-offset-4 hover:underline"
							/>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
		{#if choices && (engineer || colleagues.length)}
			{#key version}
				<FormDialog
					{form}
					title={m.orders_colleagues()}
					description={engineer
						? m.orders_colleagues_description({ name: engineer.name })
						: m.orders_no_engineer()}
					hidden={{ id: String(orderId), version: String(version) }}
					done={m.orders_colleagues_saved()}
					class="max-h-[90dvh] overflow-y-auto"
				>
					{#snippet trigger(props)}
						<Button {...props} variant="outline" size="sm" class="self-start">
							<UsersIcon data-icon="inline-start" />
							{m.orders_colleagues_choose()}
						</Button>
					{/snippet}
					<fieldset class="flex flex-col gap-2">
						<legend class="sr-only">{m.orders_colleagues()}</legend>
						{#each engineer ? options : colleagues as option (option.id)}
							<label class="flex items-center gap-2 text-sm">
								<input
									{...form.fields.engineerIds.as(
										"checkbox",
										String(option.id),
										colleagues.some((one) => one.id === option.id),
									)}
									class="size-4 accent-primary"
								/>
								{option.name}
							</label>
						{/each}
						<Field.FieldError errors={form.fields.engineerIds.issues()} />
					</fieldset>
				</FormDialog>
			{/key}
		{/if}
	</Card.Content>
</Card.Root>
