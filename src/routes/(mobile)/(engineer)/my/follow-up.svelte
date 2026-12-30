<script lang="ts">
	import { resolve } from "$app/paths";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import { ran } from "#lib/components/form/submitted.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { currentDay } from "#lib/dates.ts";
	import { formatNumber, labelOptions } from "#lib/i18n/index.ts";
	import { orderPriorities } from "#lib/models.ts";
	import { offeredOrderTypes } from "#lib/orders/index.ts";
	import { getOrderTypes } from "#lib/orders/remotes.ts";
	import type { FollowUpDraft } from "#lib/shells/engineer/extensions.ts";

	import { followUp, getFollowUpOptions } from "./follow-up.remote.ts";
	let {
		kind,
		id,
		context,
		description,
		customerId,
		siteId,
		sourceOrderId,
		pointId,
		request,
		open = $bindable(false),
	}: {
		open?: boolean;
		kind: "unit" | "order";
		id: number;
		context: string;
		description: string;
		customerId: number;
		siteId?: number;
		sourceOrderId?: number;
		pointId?: number;
		request?: FollowUpDraft["request"];
	} = $props();
	const settings = $derived(await getOrderTypes());
	const types = $derived(offeredOrderTypes(settings));
	const shown = new ShownRecord(
		() => ({
			context,
			description,
			customerId,
			siteId,
			source: { kind, id, sourceOrderId, pointId },
			request,
			type: types.includes("repair") ? "repair" : types[0],
		}),
		() => open,
	);
	const record = $derived(shown.record);
	const form = $derived(followUp.for(shown.key));
	const fields = $derived(form.fields);
	let selected = $derived(record.type);
	let corrected = $state<{ key: string; minutes: number | null }>();
	let urgency = $state<{ key: string; priority: string }>();
	const plan = $derived(types.some((type) => type === selected && settings[type]?.selfPlan));
</script>

{#snippet planning(options?: Awaited<ReturnType<typeof getFollowUpOptions>>)}
	{const estimate = $derived(selected === "repair" ? options?.estimate : null)}
	<div class="grid grid-cols-2 gap-3">
		<NumberField
			field={fields.estimatedMinutes}
			label={m.orders_follow_minutes()}
			min={1}
			max={1440}
			value={corrected?.key === shown.key ? corrected.minutes : estimate?.minutes}
			onvalue={(minutes) => (corrected = { key: shown.key, minutes })}
			description={corrected?.key !== shown.key && estimate
				? m.orders_follow_sample({ count: formatNumber(estimate.sample) })
				: undefined}
		/>
		<SelectField
			field={fields.priority}
			label={m.orders_triage_priority()}
			options={labelOptions("orderPriority", orderPriorities)}
			placeholder={m.orders_follow_unknown()}
			value={urgency?.key === shown.key ? urgency.priority : options?.priority}
			onvalue={(priority) => (urgency = { key: shown.key, priority })}
			description={options?.priority && urgency?.key !== shown.key
				? m.orders_follow_impact()
				: undefined}
		/>
	</div>
{/snippet}

<FormDialog
	bind:open
	{form}
	title={m.orders_follow_up()}
	description={record.context}
	hidden={{
		id: String(record.source.id),
		kind: record.source.kind,
		clientKey: record.request?.clientKey ?? shown.key,
		sourceOrderId: record.source.sourceOrderId?.toString(),
		pointId: record.source.pointId?.toString(),
		customerId: String(record.customerId),
		siteId: record.siteId?.toString(),
	}}
	done={m.orders_follow_saved()}
	ondone={record.request?.oncreated}
	reset
>
	{#snippet trigger(props)}<Button {...props} variant="outline">{m.orders_follow_up()}</Button
		>{/snippet}
	<Field.FieldGroup>
		<TextField
			field={fields.description}
			value={record.description}
			label={m.orders_field_description()}
			multiline
		/>
		<SelectField
			field={fields.type}
			label={m.orders_field_type()}
			options={labelOptions("orderType", types)}
			value={selected}
			onchange={(value) => (selected = types.find((type) => type === value) ?? types[0])}
		/>
		{#if open}
			<svelte:boundary>
				{const options = $derived(await getFollowUpOptions(record.source))}
				{@render planning(options)}
				{#if options.photos.length || options.materials.length}
					<div class="flex flex-col gap-3">
						{#if options.materials.length}
							<fieldset>
								<legend class="text-sm font-medium">{m.orders_follow_parts()}</legend>
								{#each options.materials as item (item.id)}
									<label class="flex min-h-11 items-center gap-3 text-sm">
										<input
											{...fields.materialIds.as("checkbox", String(item.id))}
											class="size-5 shrink-0 accent-primary"
										/>
										<span class="wrap-anywhere">{item.name} · {item.sku}</span>
									</label>
								{/each}
							</fieldset>
						{/if}
						{#if options.photos.length}
							<fieldset>
								<legend class="mb-2 text-sm font-medium">{m.orders_photos()}</legend>
								<div class="grid grid-cols-3 gap-2 sm:grid-cols-5">
									{#each options.photos as photo, i (photo.id)}
										<label class="relative cursor-pointer" data-follow-photo={photo.id}>
											<img
												src={resolve("/photos/[id]", { id: String(photo.id) })}
												alt={m.orders_photo_alt({ number: formatNumber(i + 1) })}
												loading="lazy"
												class="aspect-square w-full rounded-md border object-cover"
											/>
											<input
												{...fields.photoIds.as("checkbox", String(photo.id))}
												class="absolute top-1 left-1 size-5 accent-primary"
											/>
										</label>
									{/each}
								</div>
							</fieldset>
						{/if}
						<p class="text-xs text-muted-foreground">{m.orders_follow_private()}</p>
					</div>
				{/if}
				{#if fields.photoIds.issues()?.length || fields.materialIds.issues()?.length}
					<Field.FieldError errors={fields.materialIds.issues()} />
					<Field.FieldError errors={fields.photoIds.issues()} />
					<Button
						type="button"
						variant="outline"
						onclick={() => ran(getFollowUpOptions(record.source).refresh())}
						>{m.common_try_again()}</Button
					>
				{/if}
				{#snippet pending()}<p class="text-sm text-muted-foreground" role="status">
						{m.orders_follow_loading()}
					</p>{/snippet}
				{#snippet failed(_error, reset)}
					{@render planning()}
					<p class="text-sm text-muted-foreground">{m.orders_follow_unavailable()}</p>
					<Button
						type="button"
						variant="outline"
						onclick={async () => {
							// Reset alone would read the failed query from the cache again.
							const key = shown.key;
							if (await ran(() => getFollowUpOptions(record.source).refresh())) {
								if (open && shown.key === key) reset();
							}
						}}>{m.common_try_again()}</Button
					>
				{/snippet}
			</svelte:boundary>
		{/if}
		{#if plan}
			<TextField
				field={fields.day}
				type="date"
				label={m.orders_field_scheduled_for()}
				value={currentDay().toString()}
				description={m.orders_plan_me()}
			/>
			<TextField field={fields.time} type="time" label={m.orders_field_time()} value="09:00" />
		{:else}<p class="text-sm text-muted-foreground">{m.orders_follow_pending()}</p>{/if}
	</Field.FieldGroup>
</FormDialog>
