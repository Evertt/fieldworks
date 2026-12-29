<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { lineItems } from "#lib/components/form/line-items.svelte.ts";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatDateTime, formatNumber } from "#lib/i18n/index.ts";

	import { createTrip as form, getTripDepots, type getTripChoices } from "./trips.remote.ts";

	let { orders }: { orders: Awaited<ReturnType<typeof getTripChoices>> } = $props();
	const depots = $derived(
		(await getTripDepots()).map(({ id, name }) => ({ value: String(id), label: name })),
	);
	const options = $derived(
		orders.map((o) => ({
			value: String(o.id),
			label: [o.at && formatDateTime(o.at), o.number, o.name].join(" · "),
		})),
	);
	const stops = lineItems(() => [{ orderId: "" }]);
	const fields = form.fields;
</script>

<FormDialog
	{form}
	title={m.trips_new()}
	description={m.trips_hint()}
	done={m.trips_saved()}
	reset
	ondone={() => stops.restart()}
	class="sm:max-w-xl"
>
	{#snippet trigger(props)}<Button {...props} disabled={!orders.length}
			><PlusIcon />{m.trips_new()}</Button
		>{/snippet}
	<Field.FieldGroup>
		<TextField field={fields.description} label={m.trips_description()} />
		<NumberField field={fields.required} label={m.trips_people()} min={1} max={100} value={1} />
		{#each stops.rows as stop, i (stop.key)}
			<div class="flex items-end gap-2">
				<SelectField
					class="min-w-0 flex-1"
					field={fields.stops[i].orderId}
					{options}
					value={stop.orderId}
					onvalue={(value) => (stop.orderId = value)}
					label={m.trips_stop({ n: formatNumber(i + 1) })}
					placeholder={m.trips_pick()}
				/>
				{#if stops.rows.length > 1}<Button
						type="button"
						variant="outline"
						size="icon"
						aria-label={m.trips_remove({ n: formatNumber(i + 1) })}
						onclick={() => stops.remove(i)}><Trash2Icon /></Button
					>{/if}
			</div>
		{/each}
		<Button
			type="button"
			variant="outline"
			disabled={stops.rows.length >= 50}
			onclick={() => stops.add({ orderId: "" })}><PlusIcon />{m.trips_add()}</Button
		>
		<details>
			<summary class="cursor-pointer text-sm font-medium">{m.trips_override()}</summary>
			<div class="mt-4 grid grid-cols-2 gap-3">
				<TextField field={fields.startDay} label={m.trips_from()} type="date" />
				<TextField field={fields.startTime} label={m.trips_start_time()} type="time" />
				{#if depots.length}
					<SelectField
						class="col-span-2"
						field={fields.startDepotId}
						options={depots}
						label={m.trips_start_depot()}
						placeholder={m.trips_no_depot()}
					/>
				{/if}
				{#if !fields.startDepotId.value()}
					<TextField class="col-span-2" field={fields.startPlace} label={m.trips_start_place()} />
				{/if}
				<TextField field={fields.endDay} label={m.trips_until()} type="date" />
				<TextField field={fields.endTime} label={m.trips_end_time()} type="time" />
				{#if depots.length}
					<SelectField
						class="col-span-2"
						field={fields.endDepotId}
						options={depots}
						label={m.trips_end_depot()}
						placeholder={m.trips_no_depot()}
					/>
				{/if}
				{#if !fields.endDepotId.value()}
					<TextField class="col-span-2" field={fields.endPlace} label={m.trips_end_place()} />
				{/if}
			</div>
		</details>
	</Field.FieldGroup>
</FormDialog>
