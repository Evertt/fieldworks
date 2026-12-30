<!--
	@component
	The dialog in which an entry of the time card is registered or changed (`timeEntry()`). With
	`engineers` (the office) it also asks who worked, and takes a correction.
-->
<script lang="ts">
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import { recheck } from "#lib/components/form/recheck.svelte.ts";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatMinutes } from "#lib/i18n/index.ts";

	import JourneyFields from "./journey-fields.svelte";
	import type { TimeEntryDraft } from "./time-entry.svelte.ts";

	let {
		entry,
		orderId,
		engineers,
	}: {
		entry: TimeEntryDraft;
		orderId: number;
		/** For the office: who may have worked. */
		engineers?: readonly { id: number; name: string }[];
	} = $props();

	const id = $props.id();
	const form = $derived(entry.form);
	const fields = $derived(form.fields);
	const { start, basis, latest, proposed } = $derived(entry);
	const travel = $derived(entry.travel);
	const { outbound: there, back, trip } = $derived(travel);

	/** Zero reads as nothing entered. */
	const orEmpty = (value: number | undefined) => value || null;
</script>

{#if start}
	{#key start}
		<FormDialog
			{form}
			recheck={recheck(form)}
			disabled={there.distanceMissing ||
				back.distanceMissing ||
				there.minutesMissing ||
				back.minutesMissing}
			submitLabel={proposed?.replacement
				? m.orders_time_replace({
						before: formatMinutes(latest.minutes),
						after: formatMinutes(proposed.minutes),
					})
				: m.common_save()}
			title={start.id ? m.orders_time_edit_title() : m.orders_time_add()}
			hidden={{
				travelPolicy: travel.allocation?.travelPolicy,
				previousSiteId: travel.allocation?.previousSiteId,
				laborBasis: latest.key,
				manualTo: there.manualKey,
				manualBack: back.manualKey,
				declaredReturn: travel.declaredReturn,
				version: start.id ? entry.shown.version : undefined,
				orderId: String(orderId),
				entryId: start.id ? String(start.id) : undefined,
			}}
			done={m.orders_time_saved()}
			reset
			class="sm:max-w-lg [&_button[type=submit]]:h-auto [&_button[type=submit]]:min-h-11 [&_button[type=submit]]:whitespace-normal"
			bind:open={entry.shown.open}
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
			<!-- Chromium can collapse size containers inside a fieldset when the return
				description changes. These travel fields have fixed column layouts. -->
			<Field.Set class="[&_[data-slot=field-group]]:[container-type:normal]">
				<Field.Legend>{m.orders_time_travel()}</Field.Legend>
				<!-- The sheet can animate out after saving has already cleared the route.
				     Keep the last pair together for the lifetime of the exiting controls. -->
				{#each travel.journey && travel.route ? [{ journey: travel.journey, route: travel.route }] : [] as selection (selection.journey.day.toString())}
					<JourneyFields
						journey={selection.journey}
						route={selection.route}
						choice={travel.choice}
						choose={travel.choose}
						usualDepot={travel.usualDepot.id}
						rememberDepot={travel.usualDepot.remember}
						first={!!travel.itinerary?.firstVisit}
						returning={trip.on}
					/>
				{/each}
				{#if travel.ride}
					<Button
						type="button"
						variant="outline"
						class="h-auto min-h-11 whitespace-normal"
						onclick={travel.rideTogether}
					>
						{travel.ride}
					</Button>
				{/if}
				{#if start.outboundAllocation === "hours"}
					<p class="text-sm">{m.orders_trip_hours()}</p>
				{:else}
					<!-- Leave room below the focused input for the return switch above the iOS toolbar. -->
					<Field.FieldGroup class="grid grid-cols-2 gap-4 [&_input]:scroll-mb-48">
						<NumberField
							field={fields.travelToMinutes}
							label={m.orders_time_travel_to()}
							value={there.minutes}
							description={there.minutesHint}
							onvalue={there.setMinutes}
							min={0}
						/>
						<NumberField
							field={fields.distanceTo}
							label={m.orders_time_distance_to()}
							value={there.distance}
							description={there.distanceHint}
							onvalue={there.setDistance}
							min={0}
						/>
					</Field.FieldGroup>
					{#if travel.allocation?.message}<p class="text-sm font-medium">
							{travel.allocation.message}
						</p>{/if}
				{/if}
				{#if engineers && start.outboundAllocation === "review"}
					<CheckboxField
						field={fields.confirmOutbound}
						label={m.orders_trip_confirm()}
						description={m.orders_trip_confirm_hint()}
					/>
				{/if}
				{#if there.distanceMissing}
					<p class="text-sm">{m.orders_quick_missing()}</p>
					<Button
						type="button"
						class="min-h-11"
						variant="outline"
						onclick={() => there.setDistance(0)}>{m.orders_quick_without()}</Button
					>
				{/if}
				<Field.Field orientation="horizontal" class="min-h-11">
					<Field.FieldContent>
						<Field.FieldLabel for="{id}-return">{m.orders_time_return()}</Field.FieldLabel>
						{#if trip.on && back.name}<Field.FieldDescription
								>{m.orders_route_back_to({ name: back.name })}</Field.FieldDescription
							>{/if}
						{#if !trip.on}
							<Field.FieldDescription>
								{travel.itinerary?.nextCustomer
									? m.orders_time_next({ customer: travel.itinerary.nextCustomer })
									: m.orders_time_no_return()}
							</Field.FieldDescription>
						{:else if travel.copying}
							<Field.FieldDescription>{m.orders_time_copied()}</Field.FieldDescription>
						{:else if !back.minutes && !back.distance}
							<Field.FieldDescription>{m.orders_time_return_empty()}</Field.FieldDescription>
						{/if}
					</Field.FieldContent>
					<Switch id="{id}-return" checked={trip.on} onCheckedChange={travel.setReturn} />
				</Field.Field>
				{#if trip.on}
					{#if start.id && !engineers}
						<SelectField
							field={fields.declaredReturn}
							label={m.orders_route_end()}
							placeholder={m.orders_route_keep_end()}
							value={start.travelBackMinutes || start.distanceBack ? "" : "other"}
							options={[
								...(travel.editingDepots ?? []).map((depot) => ({
									value: String(depot.id),
									label: depot.name,
								})),
								{ value: "other", label: m.orders_route_other() },
							]}
						/>
					{/if}
					<Field.FieldGroup class="grid grid-cols-2 gap-4">
						<NumberField
							field={fields.travelBackMinutes}
							label={m.orders_time_travel_back()}
							value={back.minutes}
							description={back.minutesHint}
							onvalue={back.setMinutes}
							min={0}
						/>
						<NumberField
							field={fields.distanceBack}
							label={m.orders_time_distance_back()}
							value={back.distance}
							description={back.distanceHint}
							onvalue={back.setDistance}
							min={0}
						/>
					</Field.FieldGroup>
					{#if back.distanceMissing}
						<p class="text-sm">{m.orders_quick_missing()}</p>
						<Button
							type="button"
							class="min-h-11"
							variant="outline"
							onclick={() => back.setDistance(0)}>{m.orders_quick_without()}</Button
						>
					{/if}
					{#if (there.minutes || there.distance) && (there.minutes !== back.minutes || there.distance !== back.distance)}
						<Button type="button" variant="outline" class="min-h-11" onclick={travel.copyBack}>
							{m.orders_time_copy()}
						</Button>
					{/if}
					{#if travel.usualReturn.offered}
						<Field.Field orientation="horizontal">
							<Checkbox
								id="{id}-usual"
								checked={travel.usualReturn.on}
								onCheckedChange={travel.usualReturn.remember}
							/>
							<Field.FieldLabel for="{id}-usual">{m.orders_time_usual()}</Field.FieldLabel>
						</Field.Field>
					{/if}
				{/if}
				{#if travel.byRoad}
					<a
						class="text-xs text-muted-foreground underline underline-offset-2"
						href="https://www.openstreetmap.org/copyright"
						target="_blank"
						rel="noreferrer">{m.orders_route_credit()}</a
					>
				{/if}
				{#if travel.line}
					<p class="text-sm font-medium tabular-nums" role="status">
						{m.orders_time_trip_total({ travel: travel.line })}
					</p>
				{/if}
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
			{#if basis}
				<div
					class="flex flex-col gap-2 rounded-lg bg-muted p-3 text-sm"
					role="status"
					data-time-preview
				>
					<p class="text-muted-foreground">{m.orders_time_preview()}</p>
					{#if proposed}
						<p class="text-lg font-semibold tabular-nums">
							{m.orders_time_change({
								before: formatMinutes(latest.minutes),
								after: formatMinutes(proposed.minutes),
							})}
						</p>
						{#if proposed.replacement}
							<p>{m.orders_time_reconcile()}</p>
						{/if}
					{:else}
						<p class="tabular-nums">{formatMinutes(latest.minutes)}</p>
					{/if}
				</div>
			{/if}
		</FormDialog>
	{/key}
{/if}
