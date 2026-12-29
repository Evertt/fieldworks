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

	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import { recheck } from "#lib/components/form/recheck.svelte.ts";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { getTimeZone } from "#lib/dates.ts";
	import { formatDate, formatMinutes } from "#lib/i18n/index.ts";

	import type { TimeEntry } from "../server/work-record.ts";
	import JourneyFields from "./journey-fields.svelte";
	import {
		canUseUsual,
		revisedReturn,
		resolveJourney,
		type Journey,
		type RouteChoice,
	} from "./journey.ts";
	import { suggestReturn, type ReturnTrip, type TravelDay } from "./return.ts";
	import TimeTable from "./time-table.svelte";
	import { deleteOrderTime, saveOrderTime } from "./time.remote.ts";
	import {
		hasEntryOn,
		travelLine,
		labourBasis,
		minutesBetween,
		previewLabour,
		sharedRide,
		suggestEntry,
		timeSchema,
		type Visit,
	} from "./time.ts";

	let {
		order,
		entries,
		visit = { departedAt: null, startedAt: null, completedAt: null },
		travelDay,
		loadJourney,
		owner,
		canAdd,
		engineers,
		size = "default",
	}: {
		order: { id: number; engineerId: number | null; laborHours: number };
		entries: readonly TimeEntry[];
		visit?: Visit;
		travelDay?: TravelDay | null;
		loadJourney?: () => { current: Journey | undefined; error: unknown };
		owner?: string | null;
		canAdd: boolean;
		/** For the office: who may have worked. */
		engineers?: readonly { id: number; name: string }[];
		/** `lg` for the engineer portal's large buttons on a phone. */
		size?: "default" | "lg";
	} = $props();

	/** What the dialog's fields start with: an entry's, or a new one's. */
	type Start = Partial<Omit<TimeEntry, "day">> & { day: Temporal.PlainDate };

	let start = $state.raw<Start | null>(null);
	const shown = new ShownRecord(() => start);
	let removing = $state.raw<TimeEntry | null>(null);
	let removeOpen = $state(false);

	const form = $derived(saveOrderTime.for(shown.key).preflight(timeSchema));
	const fields = $derived(form.fields);
	const latest = $derived(labourBasis(order.laborHours, entries));
	let basis = $state.raw<ReturnType<typeof labourBasis>>();
	let previous = $state.raw<TimeEntry>();
	let outward = $state<number | null>(null);
	let distance = $state<number | null>(null);
	const ride = $derived(
		!engineers && start && !start.id
			? sharedRide(entries, fields.day.value() ?? start.day.toString())
			: undefined,
	);
	const id = $props.id();
	const preference = $derived(owner && !engineers ? `usual-round-trip:${owner}` : null);
	let usual = $state(false);
	let decision = $state.raw<ReturnTrip>();
	const itinerary = $derived(
		!engineers &&
			start &&
			!start.id &&
			travelDay &&
			travelDay.day.toString() === (fields.day.value() ?? start.day.toString())
			? travelDay
			: null,
	);
	const later = $derived(!!itinerary && hasEntryOn(itinerary.day, entries));
	const depotKey = $derived(owner && !engineers ? `usual-depot:${owner}` : null);
	let usualDepot = $state<number | null>(null);
	let choice = $state.raw<RouteChoice>({});
	const request = $derived(
		shown.open && depotKey && start && !start.id && !hasEntryOn(start.day, entries)
			? loadJourney?.()
			: null,
	);
	const candidate = $derived(request?.current);
	const journey = $derived(
		candidate && candidate.day.toString() === (fields.day.value() ?? start?.day.toString())
			? candidate
			: null,
	);
	const route = $derived(journey ? resolveJourney(journey, itinerary, choice, usualDepot) : null);

	function rememberDepot(id: number | null) {
		if (!depotKey) return;
		usualDepot = id;
		if (id) localStorage.setItem(depotKey, String(id));
		else localStorage.removeItem(depotKey);
	}

	function proposal(next: RouteChoice, leg: "same" | "base" | undefined) {
		return suggestReturn({
			laterEntry: later,
			travelDay: itinerary,
			route: leg,
			usualRoundTrip:
				usual && (!loadJourney || !!journey || !!request?.error) && canUseUsual(journey, next),
		});
	}

	const trip = $derived(decision ?? proposal(choice, route?.route));

	function choose(next: RouteChoice) {
		if (!journey) return;
		const updated = resolveJourney(journey, itinerary, next, usualDepot);
		// A site correction keeps both legs. Only untouched figures can follow a changed route.
		const changedEnd = next.returnTo !== choice.returnTo;
		if (changedEnd || updated.origin !== route?.origin) {
			const suggested = proposal(next, updated.route);
			if (decision || (changedEnd && trip.on)) {
				decision = revisedReturn(trip, updated, next, suggested);
			}
		}
		choice = next;
	}
	const back = $derived(trip.copy && trip.minutes === undefined ? outward : trip.minutes);
	const distanceBack = $derived(
		trip.copy && trip.distance === undefined ? distance : trip.distance,
	);
	const copying = $derived(
		trip.copy && (trip.minutes === undefined || trip.distance === undefined),
	);
	const travel = $derived(
		travelLine(
			(outward ?? 0) + (trip.on ? (back ?? 0) : 0),
			(distance ?? 0) + (trip.on ? (distanceBack ?? 0) : 0),
		),
	);

	function remember(value: boolean) {
		if (!preference) return;
		decision =
			value && trip.minutes === undefined && trip.distance === undefined
				? { on: true, copy: true }
				: trip;
		usual = value;
		if (value) localStorage.setItem(preference, "yes");
		else localStorage.removeItem(preference);
	}

	const proposed = $derived.by(() => {
		if (!start || !basis) return;
		const from = fields.workStart.value() ?? start.workStart;
		const to = fields.workEnd.value() ?? start.workEnd;
		if (!!from !== !!to) return;
		const workMinutes =
			from && to
				? minutesBetween(from, to) - (fields.breakMinutes.value() ?? 0)
				: previous && !previous.workStart
					? previous.workMinutes
					: 0;
		const extraMinutes = fields.extraMinutes.value() ?? 0;
		const correctionMinutes = engineers
			? (fields.correctionMinutes.value() ?? 0)
			: (previous?.correctionMinutes ?? 0);
		if (workMinutes < 0 || workMinutes + extraMinutes + correctionMinutes < 0) return;
		return previewLabour(latest, previous, { workMinutes, extraMinutes, correctionMinutes });
	});

	const totals = (before: number, after: number) =>
		m.orders_time_change({
			before: formatMinutes(before),
			after: formatMinutes(after),
		});

	function rideTogether() {
		if (!ride) return;
		outward = ride.travelToMinutes;
		distance = 0;
		if (!decision) decision = { on: false, copy: false };
	}

	function add() {
		basis = latest;
		previous = undefined;
		distance = null;
		decision = undefined;
		choice = {};
		usualDepot = depotKey ? Number(localStorage.getItem(depotKey)) || null : null;
		usual = !!preference && localStorage.getItem(preference) === "yes";
		start = {
			engineerId: order.engineerId,
			...suggestEntry(visit, entries, Temporal.Now.instant(), getTimeZone()),
		};
		outward = start.travelToMinutes || null;
		shown.open = true;
	}

	function change(entry: TimeEntry) {
		basis = latest;
		previous = entry;
		distance = entry.distanceTo || null;
		outward = entry.travelToMinutes || null;
		decision = {
			on: !!(entry.travelBackMinutes || entry.distanceBack),
			copy: false,
			minutes: entry.travelBackMinutes || null,
			distance: entry.distanceBack || null,
		};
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
		{#if entries.length || order.laborHours}
			<TimeTable {entries} {actions} laborHours={order.laborHours} />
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
					data-start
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
					basis = latest;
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
			recheck={recheck(form)}
			submitLabel={proposed?.replacement
				? m.orders_time_replace({
						before: formatMinutes(latest.minutes),
						after: formatMinutes(proposed.minutes),
					})
				: m.common_save()}
			title={start.id ? m.orders_time_edit_title() : m.orders_time_add()}
			hidden={{
				laborBasis: latest.key,
				version: start.id ? shown.version : undefined,
				orderId: String(order.id),
				entryId: start.id ? String(start.id) : undefined,
			}}
			done={m.orders_time_saved()}
			reset
			class="sm:max-w-lg [&_button[type=submit]]:h-auto [&_button[type=submit]]:min-h-11 [&_button[type=submit]]:whitespace-normal"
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
			<!-- Chromium can collapse size containers inside a fieldset when the return
				description changes. These travel fields have fixed column layouts. -->
			<Field.Set class="[&_[data-slot=field-group]]:[container-type:normal]">
				<Field.Legend>{m.orders_time_travel()}</Field.Legend>
				{#if journey && route}
					<JourneyFields
						{journey}
						{route}
						{choice}
						{choose}
						{usualDepot}
						{rememberDepot}
						first={!!itinerary?.firstVisit}
						returning={trip.on}
					/>
				{/if}
				{#if ride && distance === null}
					<Button
						type="button"
						variant="outline"
						class="h-auto min-h-11 whitespace-normal"
						onclick={rideTogether}
					>
						{m.orders_time_ride({
							worker: ride.worker,
							time: formatMinutes(ride.travelToMinutes),
						})}
					</Button>
				{/if}
				<!-- Leave room below the focused input for the return switch above the iOS toolbar. -->
				<Field.FieldGroup class="grid grid-cols-2 gap-4 [&_input]:scroll-mb-48">
					<NumberField
						field={fields.travelToMinutes}
						label={m.orders_time_travel_to()}
						value={outward}
						onvalue={(value) => (outward = value ?? null)}
						min={0}
					/>
					<NumberField
						field={fields.distanceTo}
						label={m.orders_time_distance_to()}
						value={distance}
						onvalue={(value) => (distance = value ?? null)}
						min={0}
					/>
				</Field.FieldGroup>
				<Field.Field orientation="horizontal" class="min-h-11">
					<Field.FieldContent>
						<Field.FieldLabel for="{id}-return">{m.orders_time_return()}</Field.FieldLabel>
						{#if trip.on && route?.end}<Field.FieldDescription
								>{m.orders_route_back_to({ name: route.end.name })}</Field.FieldDescription
							>{/if}
						{#if !trip.on}
							<Field.FieldDescription>
								{itinerary?.nextCustomer
									? m.orders_time_next({ customer: itinerary.nextCustomer })
									: m.orders_time_no_return()}
							</Field.FieldDescription>
						{:else if copying}
							<Field.FieldDescription>{m.orders_time_copied()}</Field.FieldDescription>
						{:else if !back && !distanceBack}
							<Field.FieldDescription>{m.orders_time_return_empty()}</Field.FieldDescription>
						{/if}
					</Field.FieldContent>
					<Switch
						id="{id}-return"
						checked={trip.on}
						onCheckedChange={(on) => (decision = { ...trip, on })}
					/>
				</Field.Field>
				{#if trip.on}
					<Field.FieldGroup class="grid grid-cols-2 gap-4">
						<NumberField
							field={fields.travelBackMinutes}
							label={m.orders_time_travel_back()}
							value={back}
							onvalue={(value) => (decision = { ...trip, minutes: value ?? null })}
							min={0}
						/>
						<NumberField
							field={fields.distanceBack}
							label={m.orders_time_distance_back()}
							value={distanceBack}
							onvalue={(value) => (decision = { ...trip, distance: value ?? null })}
							min={0}
						/>
					</Field.FieldGroup>
					{#if (outward || distance) && (outward !== back || distance !== distanceBack)}
						<Button
							type="button"
							variant="outline"
							class="min-h-11"
							onclick={() => (decision = { on: true, copy: true })}
						>
							{m.orders_time_copy()}
						</Button>
					{/if}
					{#if preference && itinerary?.onlyVisit && !later && canUseUsual(journey, choice)}
						<Field.Field orientation="horizontal">
							<Checkbox id="{id}-usual" checked={usual} onCheckedChange={remember} />
							<Field.FieldLabel for="{id}-usual">{m.orders_time_usual()}</Field.FieldLabel>
						</Field.Field>
					{/if}
				{/if}
				{#if travel}
					<p class="text-sm font-medium tabular-nums" role="status">
						{m.orders_time_trip_total({ travel })}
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
							{totals(latest.minutes, proposed.minutes)}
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

<ConfirmDialog
	bind:open={removeOpen}
	form={deleteOrderTime}
	hidden={{
		laborBasis: basis?.key,
		version: removing ? String(removing.version) : undefined,
		id: removing ? String(removing.id) : undefined,
	}}
	title={m.orders_time_delete_title()}
	description={m.orders_time_delete_description({
		worker: removing?.worker ?? "",
		day: removing ? formatDate(removing.day) : "",
	}) +
		(basis && removing
			? " " + totals(basis.minutes, previewLabour(basis, removing, undefined).minutes)
			: "")}
	confirmLabel={m.common_delete()}
	confirmIcon={Trash2Icon}
	destructive
	done={m.orders_time_deleted()}
/>
