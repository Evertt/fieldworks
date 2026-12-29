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
	import { currentDay, getTimeZone } from "#lib/dates.ts";
	import { formatDate, formatMinutes } from "#lib/i18n/index.ts";

	import type { TimeEntry } from "../server/work-record.ts";
	import { legEstimate, type EstimateJourney } from "./estimates.svelte.ts";
	import JourneyFields from "./journey-fields.svelte";
	import {
		canUseUsual,
		revisedReturn,
		resolveJourney,
		type Journey,
		type JourneyMatch,
		type RouteChoice,
	} from "./journey.ts";
	import { suggestReturn, type ReturnTrip, type TravelDay } from "./return.ts";
	import { reviewInterval } from "./review.ts";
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
		estimateJourney,
		match,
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
		estimateJourney?: EstimateJourney;
		match?: JourneyMatch;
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
	// Undefined accepts a proposal. Null is a deliberate blank.
	let typedMinutes = $state<number | null>();
	let typedDistance = $state<number | null>();
	const ride = $derived(
		!engineers && start && !start.id
			? sharedRide(entries, fields.day.value() ?? start.day.toString())
			: undefined,
	);
	const id = $props.id();
	const preference = $derived(owner && !engineers ? `usual-round-trip:${owner}` : null);
	let usual = $state(false);
	let decision = $state.raw<ReturnTrip>();
	let sameBack = $state(false);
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
	let review = $state.raw<{
		opening: string;
		interval: NonNullable<ReturnType<typeof reviewInterval>>;
		token: string;
		labour: ReturnType<typeof labourBasis>;
	}>();
	const request = $derived(
		(shown.open || review) && depotKey && start && !start.id && !hasEntryOn(start.day, entries)
			? loadJourney?.()
			: null,
	);
	const candidate = $derived(request?.current);
	const journey = $derived(
		candidate && candidate.day.toString() === (fields.day.value() ?? start?.day.toString())
			? candidate
			: null,
	);
	const route = $derived(
		journey ? resolveJourney(journey, itinerary, choice, usualDepot, match) : null,
	);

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

	// A colleague already registered a vehicle. Let the engineer choose their own
	// route or ride along before proposing a second vehicle's travel.
	const shared = $derived(!!ride && !choice.origin && !choice.returnTo);
	const trip = $derived(
		decision ?? (shared ? { on: false, copy: false } : proposal(choice, route?.route)),
	);
	const editingDepots = $derived(
		shown.open && start?.id && !engineers && trip.on ? loadJourney?.().current?.depots : undefined,
	);

	function choose(next: RouteChoice) {
		if (!journey) return;
		const updated = resolveJourney(journey, itinerary, next, usualDepot, match);
		sameBack = false;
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

	const destination = $derived(
		!shared &&
			journey?.estimates &&
			owner &&
			route?.destination &&
			(!journey.ambiguous || choice.siteId)
			? { orderId: order.id, owner, day: journey.day, siteId: route.destination.id }
			: undefined,
	);
	const origin = $derived(route?.origin);
	const toBase = $derived(
		route?.end?.id ??
			(trip.copy && typeof origin === "number" && !choice.returnTo ? origin : undefined),
	);
	const there = legEstimate(
		"outbound",
		() => review?.opening ?? shown.key,
		() => {
			if (!destination || !route?.from) return;
			if (origin === "previous") return { ...destination, origin, previousSiteId: route.from.id };
			if (typeof origin === "number") return { ...destination, origin };
		},
		() => estimateJourney,
	);
	const home = legEstimate(
		"back",
		() => review?.opening ?? shown.key,
		() => (destination && trip.on && toBase ? { ...destination, returnTo: toBase } : undefined),
		() => estimateJourney,
	);
	const clock = $derived(
		start && !start.id && (fields.day.value() ?? start.day.toString()) === start.day.toString()
			? start.travelToMinutes
			: undefined,
	);
	const outward = $derived(
		typedMinutes !== undefined ? typedMinutes : clock || there.minutes || null,
	);
	const distance = $derived(typedDistance !== undefined ? typedDistance : (there.distance ?? null));
	const allocation = $derived.by(() => {
		if (start?.id || !journey?.travelPolicy || !origin || (!outward && !distance)) return;
		if (origin === "previous" && journey.previous) {
			const travelPolicy = journey.travelPolicy;
			return {
				travelPolicy,
				previousSiteId: String(journey.previous.site.id),
				message: travelPolicy === "hours" ? m.orders_trip_hours() : m.orders_trip_order(),
			};
		}
		return { travelPolicy: "other" as const };
	});
	const mirror = $derived(trip.copy);
	const estimatedBack = $derived(sameBack ? undefined : home.minutes);
	const estimatedDistance = $derived(sameBack ? undefined : home.distance);
	const back = $derived(
		trip.minutes !== undefined
			? trip.minutes
			: (estimatedBack ?? (mirror && outward ? outward : null)),
	);
	const distanceBack = $derived(
		trip.distance !== undefined
			? trip.distance
			: (estimatedDistance ?? (mirror && distance ? distance : null)),
	);
	const copying = $derived(
		mirror &&
			((trip.minutes === undefined && !estimatedBack && !!outward) ||
				(trip.distance === undefined && estimatedDistance === undefined && !!distance)),
	);
	const roadTime = $derived(typedMinutes === undefined && !clock && !!there.minutes);
	const roadBack = $derived(trip.on && trip.minutes === undefined && !!estimatedBack);
	const byRoad = $derived(
		roadTime ||
			roadBack ||
			(typedDistance === undefined && there.source === "road") ||
			(trip.on && !sameBack && trip.distance === undefined && home.source === "road"),
	);
	function distanceHint(leg: typeof there, entered: number | null | undefined, copied: boolean) {
		if (entered !== undefined)
			return entered === null && journey?.estimates ? m.orders_route_unknown() : undefined;
		if (leg === home && sameBack) return;
		if (leg.distance === 0) return m.orders_route_short();
		if (leg.source === "history") return m.orders_route_history();
		if (leg.source === "road") return m.orders_route_estimate();
		if (leg.pending) return m.orders_route_loading();
		if (!copied && journey?.estimates) return m.orders_route_unknown();
	}
	// History can supply kilometres alone. A blank time on a suggested leg isn't a chosen zero.
	const newEntry = $derived(!engineers && !!start && !start.id);
	const suggestedTo = $derived(
		newEntry &&
			(!!clock ||
				!!there.source ||
				(!!route?.from && (choice.origin !== undefined || outward !== null || distance !== null))),
	);
	const suggestedBack = $derived(
		newEntry &&
			trip.on &&
			(!!route?.end || estimatedDistance !== undefined || (mirror && (!!outward || !!distance))),
	);
	const needToMinutes = $derived(suggestedTo && outward === null);
	const needBackMinutes = $derived(suggestedBack && back === null);
	const needTo = $derived(suggestedTo && distance === null);
	const needBack = $derived(suggestedBack && distanceBack === null);
	function minutesHint(missing: boolean, estimated: boolean) {
		if (missing) return m.orders_quick_missing_minutes();
		if (estimated) return m.orders_route_estimate();
	}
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
		typedMinutes = ride.travelToMinutes;
		typedDistance = 0;
		if (trip.minutes === undefined && trip.distance === undefined)
			decision = { on: false, copy: false };
	}

	function initialize() {
		basis = latest;
		sameBack = false;
		previous = undefined;
		typedDistance = undefined;
		decision = undefined;
		choice = {};
		usualDepot = depotKey ? Number(localStorage.getItem(depotKey)) || null : null;
		usual = !!preference && localStorage.getItem(preference) === "yes";
		start = {
			engineerId: order.engineerId,
			...suggestEntry(visit, entries, Temporal.Now.instant(), getTimeZone()),
		};
		typedMinutes = undefined;
	}

	export function add() {
		review = undefined;
		initialize();
		shown.open = true;
	}

	export function beginReview() {
		const now = Temporal.Now.instant();
		if (shown.open || !visit.timeReview || hasEntryOn(currentDay(), entries)) return;
		const interval = reviewInterval(visit, now, getTimeZone());
		if (!interval) return;
		initialize();
		start = interval;
		review = { opening: now.toString(), interval, token: visit.timeReview, labour: latest };
	}
	export function untilNow() {
		const interval = reviewInterval(visit, Temporal.Now.instant(), getTimeZone());
		if (
			!review ||
			!interval ||
			!interval.day.equals(review.interval.day) ||
			visit.timeReview !== review.token
		)
			return false;
		review = { ...review, interval };
		start = interval;
		return true;
	}
	export function clearReview() {
		review = undefined;
	}
	export function editReview(pause: number | null) {
		if (!review) return;
		start = { ...review.interval, breakMinutes: pause ?? 0 };
		review = undefined;
		shown.open = true;
	}
	function setThere(value: number | null) {
		typedDistance = value ?? null;
		there.typed();
	}
	function setBack(value: number | null) {
		decision = { ...trip, distance: value ?? null };
		home.typed();
	}
	export function summary() {
		if (!review) return;
		return {
			...review,
			allocation,
			departed: !!clock,
			unresolved: !journey && !!loadJourney,
			trip,
			outward,
			distance,
			back,
			distanceBack,
			travel,
			ride,
			rideTogether,
			copying,
			byRoad,
			roadTime,
			roadBack,
			matched: route?.source === "phone",
			from: origin === "previous" ? journey?.previous?.name : route?.from?.name,
			to: route?.end?.name,
			next: itinerary?.nextCustomer,
			thereHint: distanceHint(there, typedDistance, false),
			backHint: distanceHint(home, trip.distance, mirror && distance !== null),
			thereManual: typedDistance !== undefined,
			backManual: trip.distance !== undefined,
			manualTo: typedDistance && typedDistance > 0 ? there.manualKey : undefined,
			manualBack: trip.on && trip.distance && trip.distance > 0 ? home.manualKey : undefined,
			declaredReturn: trip.on && (back || distanceBack) ? String(toBase ?? "other") : undefined,
			adjustThere: (value: number | null) => (typedMinutes = value ?? null),
			adjustBack: (value: number | null) => (decision = { ...trip, minutes: value ?? null }),
			setThere,
			setBack,
			toggle: (on: boolean) => (decision = { ...trip, on }),
		};
	}

	function change(entry: TimeEntry) {
		review = undefined;
		basis = latest;
		sameBack = false;
		previous = entry;
		typedDistance = entry.distanceTo || null;
		typedMinutes = entry.travelToMinutes || null;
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
	{#if engineers && entry.outboundAllocation === "review"}
		<p class="max-w-56 text-sm font-medium">{m.orders_trip_review()}</p>
	{/if}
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
			disabled={needTo || needBack || needToMinutes || needBackMinutes}
			submitLabel={proposed?.replacement
				? m.orders_time_replace({
						before: formatMinutes(latest.minutes),
						after: formatMinutes(proposed.minutes),
					})
				: m.common_save()}
			title={start.id ? m.orders_time_edit_title() : m.orders_time_add()}
			hidden={{
				travelPolicy: allocation?.travelPolicy,
				previousSiteId: allocation?.previousSiteId,
				laborBasis: latest.key,
				manualTo: typedDistance && typedDistance > 0 ? there.manualKey : undefined,
				manualBack: trip.on && trip.distance && trip.distance > 0 ? home.manualKey : undefined,
				declaredReturn:
					trip.on && !engineers && !start.id && (back || distanceBack)
						? String(toBase ?? "other")
						: undefined,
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
				<!-- The sheet can animate out after saving has already cleared the route.
				     Keep the last pair together for the lifetime of the exiting controls. -->
				{#each journey && route ? [{ journey, route }] : [] as selection (selection.journey.day.toString())}
					<JourneyFields
						journey={selection.journey}
						route={selection.route}
						{choice}
						{choose}
						{usualDepot}
						{rememberDepot}
						first={!!itinerary?.firstVisit}
						returning={trip.on}
					/>
				{/each}
				{#if ride && typedDistance == null}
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
				{#if start.outboundAllocation === "hours"}
					<p class="text-sm">{m.orders_trip_hours()}</p>
				{:else}
					<!-- Leave room below the focused input for the return switch above the iOS toolbar. -->
					<Field.FieldGroup class="grid grid-cols-2 gap-4 [&_input]:scroll-mb-48">
						<NumberField
							field={fields.travelToMinutes}
							label={m.orders_time_travel_to()}
							value={outward}
							description={minutesHint(needToMinutes, roadTime)}
							onvalue={(value) => (typedMinutes = value ?? null)}
							min={0}
						/>
						<NumberField
							field={fields.distanceTo}
							label={m.orders_time_distance_to()}
							value={distance}
							description={distanceHint(there, typedDistance, false)}
							onvalue={setThere}
							min={0}
						/>
					</Field.FieldGroup>
					{#if allocation?.message}<p class="text-sm font-medium">{allocation.message}</p>{/if}
				{/if}
				{#if engineers && start.outboundAllocation === "review"}
					<CheckboxField
						field={fields.confirmOutbound}
						label={m.orders_trip_confirm()}
						description={m.orders_trip_confirm_hint()}
					/>
				{/if}
				{#if needTo}
					<p class="text-sm">{m.orders_quick_missing()}</p>
					<Button type="button" class="min-h-11" variant="outline" onclick={() => setThere(0)}
						>{m.orders_quick_without()}</Button
					>
				{/if}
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
					{#if start.id && !engineers}
						<SelectField
							field={fields.declaredReturn}
							label={m.orders_route_end()}
							placeholder={m.orders_route_keep_end()}
							value={start.travelBackMinutes || start.distanceBack ? "" : "other"}
							options={[
								...(editingDepots ?? []).map((depot) => ({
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
							value={back}
							description={minutesHint(needBackMinutes, roadBack)}
							onvalue={(value) => (decision = { ...trip, minutes: value ?? null })}
							min={0}
						/>
						<NumberField
							field={fields.distanceBack}
							label={m.orders_time_distance_back()}
							value={distanceBack}
							description={distanceHint(home, trip.distance, mirror && distance !== null)}
							onvalue={setBack}
							min={0}
						/>
					</Field.FieldGroup>
					{#if needBack}
						<p class="text-sm">{m.orders_quick_missing()}</p>
						<Button type="button" class="min-h-11" variant="outline" onclick={() => setBack(0)}
							>{m.orders_quick_without()}</Button
						>
					{/if}
					{#if (outward || distance) && (outward !== back || distance !== distanceBack)}
						<Button
							type="button"
							variant="outline"
							class="min-h-11"
							onclick={() => {
								decision = { on: true, copy: true };
								sameBack = true;
								home.forget();
							}}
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
				{#if byRoad}
					<a
						class="text-xs text-muted-foreground underline underline-offset-2"
						href="https://www.openstreetmap.org/copyright"
						target="_blank"
						rel="noreferrer">{m.orders_route_credit()}</a
					>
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
