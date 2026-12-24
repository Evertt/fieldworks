<!--
	@component
	The time registered on an order, on its page in the office and in the engineer portal, with a
	dialog to register more (`canAdd`) or change an entry the viewer may change. A new entry starts
	with what's known of the visit (`suggestEntry()`), so the engineer mostly has to agree. With
	`engineers` (the office) it also asks who worked, and takes a correction.
-->
<script lang="ts">
	import ClockIcon from "@lucide/svelte/icons/clock";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";
	import { onMount, type Snippet } from "svelte";

	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { getTimeZone } from "#lib/dates.ts";
	import { formatDate } from "#lib/i18n/index.ts";

	import type { TimeEntry } from "../server/work-record.ts";
	import TimeTable from "./time-table.svelte";
	import { deleteOrderTime, saveOrderTime } from "./time.remote.ts";
	import { suggestEntry, type Visit } from "./time.ts";

	let {
		order,
		entries,
		visit = { departedAt: null, startedAt: null, completedAt: null },
		canAdd,
		engineers,
		size = "default",
		empty,
		adding = false,
	}: {
		order: { id: number; engineerId: number | null };
		entries: readonly TimeEntry[];
		visit?: Visit;
		canAdd: boolean;
		/** For the office: who may have worked. */
		engineers?: readonly { id: number; name: string }[];
		/** `lg` for the engineer portal's large buttons on a phone. */
		size?: "default" | "lg";
		/** Shown while no time is registered, in place of the plain line that says so. */
		empty?: Snippet;
		/** Opens the dialog for a new entry at once. */
		adding?: boolean;
	} = $props();

	/** What the dialog's fields start with: an entry's, or a new one's. */
	type Start = Partial<Omit<TimeEntry, "day">> & { day: Temporal.PlainDate };

	let start = $state.raw<Start | null>(null);
	const shown = new ShownRecord(() => start);
	let removing = $state.raw<TimeEntry | null>(null);
	let removeOpen = $state(false);

	const form = $derived(saveOrderTime.for(shown.key));
	const fields = $derived(form.fields);

	function add() {
		start = {
			engineerId: order.engineerId,
			...suggestEntry(visit, entries, Temporal.Now.instant(), getTimeZone()),
		};
		shown.open = true;
	}

	onMount(() => {
		if (adding) add();
	});

	function change(entry: TimeEntry) {
		start = entry;
		shown.open = true;
	}

	/** Zero reads as nothing entered. */
	const orEmpty = (value: number | undefined) => value || null;
</script>

<Card.Root data-time-card>
	<Card.Header>
		<Card.Title>{m.orders_time_title()}</Card.Title>
		<Card.Description>{m.orders_time_description()}</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		{#if entries.length}
			<TimeTable {entries} {actions} />
		{:else if empty}
			{@render empty()}
		{:else}
			<p class="text-sm text-muted-foreground">{m.orders_time_none()}</p>
		{/if}
		{#if canAdd}
			<div>
				<Button
					variant="outline"
					{size}
					class={size === "lg" ? "h-12 w-full" : undefined}
					onclick={add}
				>
					<ClockIcon data-icon="inline-start" />
					{m.orders_time_add()}
				</Button>
			</div>
		{/if}
	</Card.Content>
</Card.Root>

{#snippet actions(entry: TimeEntry)}
	{#if canAdd && entry.changeable}
		<div class="-my-1.5 flex">
			<Button
				variant="ghost"
				size="icon"
				aria-label={m.orders_time_edit({ day: formatDate(entry.day) })}
				onclick={() => change(entry)}
			>
				<PencilIcon />
			</Button>
			<Button
				variant="ghost"
				size="icon"
				aria-label={m.orders_time_delete({ day: formatDate(entry.day) })}
				onclick={() => {
					removing = entry;
					removeOpen = true;
				}}
			>
				<Trash2Icon />
			</Button>
		</div>
	{/if}
{/snippet}

{#if start}
	{#key start}
		<FormDialog
			{form}
			title={start.id ? m.orders_time_edit_title() : m.orders_time_add()}
			hidden={{
				version: start.id ? shown.version : undefined,
				orderId: String(order.id),
				entryId: start.id ? String(start.id) : undefined,
			}}
			done={m.orders_time_saved()}
			reset
			class="sm:max-w-lg"
			bind:open={shown.open}
		>
			<Field.FieldGroup class="grid grid-cols-2 gap-4">
				{#if engineers}
					<SelectField
						field={fields.engineerId}
						label={m.orders_time_engineer()}
						placeholder={m.orders_time_choose_engineer()}
						value={start.engineerId ? String(start.engineerId) : ""}
						options={engineers.map(({ id, name }) => ({ value: String(id), label: name }))}
						class="col-span-2"
					/>
				{/if}
				<TextField
					field={fields.day}
					label={m.orders_time_day()}
					type="date"
					value={start.day.toString()}
				/>
				<NumberField
					field={fields.breakMinutes}
					label={m.orders_time_break()}
					value={orEmpty(start.breakMinutes)}
					min={0}
				/>
				<TextField
					field={fields.workStart}
					label={m.orders_time_start()}
					type="time"
					value={start.workStart}
				/>
				<TextField
					field={fields.workEnd}
					label={m.orders_time_end()}
					type="time"
					value={start.workEnd}
				/>
			</Field.FieldGroup>
			<Field.Set>
				<Field.Legend>{m.orders_time_travel()}</Field.Legend>
				<Field.FieldGroup class="grid grid-cols-2 gap-4">
					<NumberField
						field={fields.travelToMinutes}
						label={m.orders_time_travel_to()}
						value={orEmpty(start.travelToMinutes)}
						min={0}
					/>
					<NumberField
						field={fields.travelBackMinutes}
						label={m.orders_time_travel_back()}
						value={orEmpty(start.travelBackMinutes)}
						min={0}
					/>
					<NumberField
						field={fields.distanceTo}
						label={m.orders_time_distance_to()}
						value={orEmpty(start.distanceTo)}
						min={0}
					/>
					<NumberField
						field={fields.distanceBack}
						label={m.orders_time_distance_back()}
						value={orEmpty(start.distanceBack)}
						min={0}
					/>
				</Field.FieldGroup>
			</Field.Set>
			<Field.Set>
				<Field.Legend>{m.orders_time_extra_title()}</Field.Legend>
				<Field.FieldDescription>{m.orders_time_extra_hint()}</Field.FieldDescription>
				<Field.FieldGroup class="gap-4">
					<NumberField
						field={fields.extraMinutes}
						label={m.orders_time_extra()}
						value={orEmpty(start.extraMinutes)}
						min={0}
					/>
					<TextField
						field={fields.extraDescription}
						label={m.orders_time_extra_description()}
						multiline
						value={start.extraDescription}
					/>
					<CheckboxField
						field={fields.extraUnforeseen}
						label={m.orders_time_extra_unforeseen()}
						checked={start.extraUnforeseen}
					/>
				</Field.FieldGroup>
			</Field.Set>
			{#if engineers}
				<NumberField
					field={fields.correctionMinutes}
					label={m.orders_time_correction()}
					description={m.orders_time_correction_hint()}
					value={orEmpty(start.correctionMinutes)}
				/>
			{/if}
		</FormDialog>
	{/key}
{/if}

<ConfirmDialog
	bind:open={removeOpen}
	form={deleteOrderTime}
	hidden={{
		version: removing ? String(removing.version) : undefined,
		id: removing ? String(removing.id) : undefined,
	}}
	title={m.orders_time_delete_title()}
	description={m.orders_time_delete_description({
		worker: removing?.worker ?? "",
		day: removing ? formatDate(removing.day) : "",
	})}
	confirmLabel={m.common_delete()}
	confirmIcon={Trash2Icon}
	destructive
	done={m.orders_time_deleted()}
/>
