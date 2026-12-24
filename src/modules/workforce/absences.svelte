<script lang="ts">
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { currentDay, mondayOf } from "#lib/dates.ts";
	import { formatDate, formatMinutes } from "#lib/i18n/index.ts";

	import AbsenceEditor from "./absence-editor.svelte";
	import { absenceVersion } from "./model.ts";
	import type { Sheet } from "./week.ts";
	import {
		requestLeave,
		withdrawLeave,
		decideLeave,
		reportSick,
		recover,
	} from "./workforce.remote.ts";
	let {
		sheet,
		own = false,
		manage = false,
	}: { sheet: Sheet; own?: boolean; manage?: boolean } = $props();
	const today = currentDay();
	const suggested = $derived(
		sheet.start.equals(mondayOf(today))
			? today.dayOfWeek > 5
				? sheet.start.add({ weeks: 1 })
				: today
			: sheet.start,
	);
	const leave = $derived(
		sheet.options
			.filter((o) => o.active && o.leave)
			.toSorted((a, b) => Number(b.approval && b.paid) - Number(a.approval && a.paid))
			.map((o) => ({
				value: String(o.id),
				label: o.name + " · " + (o.paid ? m.workforce_paid() : m.workforce_unpaid()),
			})),
	);
	const sick = $derived(
		sheet.absences.find((a) => a.row.kind === "sickness" && !a.row.firstDayBack),
	);
	const states = {
		approved: m.workforce_approved,
		pending: m.workforce_pending,
		rejected: m.workforce_rejected,
		withdrawn: m.workforce_withdrawn,
	};
	const ordered = $derived(
		sheet.absences.toSorted(
			(a, b) => Number(b.row.state === "pending") - Number(a.row.state === "pending"),
		),
	);
</script>

<Card.Root>
	<Card.Header
		><Card.Title>{m.workforce_away()}</Card.Title>
		{#if own}
			<Card.Description
				>{m.workforce_balance({
					year: String(sheet.year),
					time: formatMinutes(sheet.team[0].allowance - sheet.team[0].used),
				})}</Card.Description
			>
		{/if}
	</Card.Header>
	<Card.Content class="grid gap-3">
		{#if own}
			<div class="flex flex-wrap gap-2">
				{#if leave.length}
					<FormDialog
						form={requestLeave}
						title={m.workforce_request()}
						done={m.workforce_saved()}
						reset
					>
						{#snippet trigger(props)}<Button {...props} size="lg">{m.workforce_request()}</Button
							>{/snippet}
						<Field.FieldGroup>
							<SelectField
								field={requestLeave.fields.typeId}
								label={m.workforce_type()}
								options={leave}
								value={leave[0].value}
							/>
							<TextField
								field={requestLeave.fields.start}
								label={m.workforce_from()}
								type="date"
								value={suggested.toString()}
							/>
							<TextField field={requestLeave.fields.end} label={m.workforce_until()} type="date" />
							<NumberField
								field={requestLeave.fields.minutes}
								label={m.workforce_minutes()}
								description={m.workforce_partial_help()}
								min={0}
							/>
						</Field.FieldGroup>
					</FormDialog>
				{:else}<p>{m.workforce_no_types()}</p>{/if}
				{#if sick}
					<ConfirmDialog
						form={recover}
						hidden={{ id: String(sick.row.id) }}
						title={m.workforce_recover()}
						confirmLabel={m.workforce_recover()}
						done={m.workforce_saved()}
					>
						{#snippet trigger(props)}<Button {...props} size="lg" variant="outline"
								>{m.workforce_recover()}</Button
							>{/snippet}
					</ConfirmDialog>
				{:else}
					<ConfirmDialog
						form={reportSick}
						title={m.workforce_report()}
						description={m.workforce_sick_hint()}
						confirmLabel={m.workforce_report()}
						done={m.workforce_saved()}
					>
						{#snippet trigger(props)}<Button {...props} size="lg" variant="outline"
								>{m.workforce_report()}</Button
							>{/snippet}
					</ConfirmDialog>
				{/if}
			</div>
		{/if}
		{#each ordered as { row, name, type } (row.id)}
			<div class="flex flex-wrap items-center gap-2 border-t pt-3 text-sm" data-absence={row.id}>
				<div class="mr-auto">
					<strong
						>{#if !own}{name} ·
						{/if}{type ?? m.workforce_sick()}</strong
					>
					<p>
						{row.kind === "leave" && !row.start.equals(row.lastDay)
							? formatDate.range(row.start, row.lastDay)
							: formatDate(row.start)}{#if row.minutes}
							· {formatMinutes(row.minutes)}{/if}
					</p>
					<p class="text-muted-foreground">
						{row.kind === "leave"
							? states[row.state]()
							: row.firstDayBack
								? m.workforce_recovered({ day: formatDate(row.firstDayBack) })
								: m.workforce_open()}
					</p>
					{#if row.reason}<p class="wrap-anywhere">{row.reason}</p>{/if}
				</div>
				{#if manage && (row.state === "approved" || row.state === "pending")}
					{#key absenceVersion(row)}<AbsenceEditor
							{sheet}
							{row}
							engineerId={row.engineerId}
							sick={row.kind === "sickness"}
						/>{/key}
				{/if}
				{#if row.kind === "leave" && row.state === "pending"}
					{#if own}
						<ConfirmDialog
							form={withdrawLeave.for(String(row.id))}
							hidden={{ id: String(row.id) }}
							title={m.workforce_withdraw()}
							confirmLabel={m.workforce_withdraw()}
							done={m.workforce_saved()}
						>
							{#snippet trigger(props)}<Button {...props} variant="outline"
									>{m.workforce_withdraw()}</Button
								>{/snippet}
						</ConfirmDialog>
					{:else if manage}
						{#each ["accepted", "rejected"] as action (action)}
							{@const form = decideLeave.for(row.id + "-" + action)}
							{@const title = action === "accepted" ? m.workforce_approve() : m.workforce_reject()}
							<FormDialog
								{form}
								{title}
								description={name + " · " + formatDate(row.start)}
								hidden={{ id: String(row.id), action }}
								submitLabel={title}
								done={m.workforce_saved()}
							>
								{#snippet trigger(props)}<Button
										{...props}
										variant={action === "accepted" ? "default" : "outline"}>{title}</Button
									>{/snippet}
								<TextField field={form.fields.reason} label={m.workforce_reason()} />
							</FormDialog>
						{/each}
					{/if}
				{/if}
			</div>
		{:else}<p class="text-sm text-muted-foreground">{m.workforce_empty()}</p>{/each}
	</Card.Content>
</Card.Root>
