<!--
	@component
	On the page of a job of several days: which of them each of its engineers works on it, and a
	dialog to choose them (`canEdit`, while the order can be changed).
-->
<script lang="ts">
	import CalendarDaysIcon from "@lucide/svelte/icons/calendar-days";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatDate } from "#lib/i18n/index.ts";

	import { type CrewMember, type DaySpan, workerSpan } from "../appointment.ts";
	import { setOrderDays } from "./colleagues.remote.ts";

	let {
		orderId,
		version,
		job,
		crew,
		canEdit,
	}: {
		orderId: number;
		version: number;
		/** The job's first and last day. */
		job: DaySpan;
		/** Who works on it, its engineer first, with their own days if they have any. */
		crew: readonly (CrewMember & { name: string })[];
		canEdit: boolean;
	} = $props();

	const shown = new ShownRecord(() => ({ version, orderId, job, crew }));
	const form = $derived(setOrderDays.for(shown.key));
</script>

<div class="flex flex-col gap-1" data-worker-days>
	<h3 class="text-xs text-muted-foreground">{m.orders_days_title()}</h3>
	<ul class="flex flex-col gap-1 text-sm">
		{#each crew as { id, name, days } (id)}
			{const span = $derived(workerSpan(job, days))}
			<li>{name}: {days ? formatDate.range(span.from, span.until) : m.orders_days_all()}</li>
		{/each}
	</ul>
</div>
{#if canEdit}
	<FormDialog
		bind:open={shown.open}
		{form}
		title={m.orders_days_title()}
		description={m.orders_days_description({
			from: formatDate(shown.record.job.from),
			until: formatDate(shown.record.job.until),
		})}
		hidden={{ id: String(shown.record.orderId), version: shown.version }}
		done={m.orders_days_saved()}
	>
		{#snippet trigger(props)}
			<Button {...props} variant="outline" size="sm" class="self-start">
				<CalendarDaysIcon data-icon="inline-start" />
				{m.orders_days_choose()}
			</Button>
		{/snippet}
		<Field.FieldGroup>
			{#each shown.record.crew as { id, name, days }, i (id)}
				{const span = $derived(workerSpan(shown.record.job, days))}
				<input {...form.fields.days[i].engineerId.as("hidden", String(id))} />
				<div class="grid grid-cols-2 gap-4">
					<TextField
						field={form.fields.days[i].from}
						label={m.orders_days_from({ name })}
						type="date"
						value={span.from.toString()}
					/>
					<TextField
						field={form.fields.days[i].until}
						label={m.orders_days_until({ name })}
						type="date"
						value={span.until.toString()}
					/>
				</div>
			{/each}
		</Field.FieldGroup>
	</FormDialog>
{/if}
