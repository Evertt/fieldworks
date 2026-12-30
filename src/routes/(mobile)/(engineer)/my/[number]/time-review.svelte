<script lang="ts">
	import ClockIcon from "@lucide/svelte/icons/clock";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import { watch } from "runed";
	import { toast } from "svelte-sonner";

	import NumberField from "#lib/components/form/number-field.svelte";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { formatKilometres, formatMinutes } from "#lib/i18n/index.ts";
	import { previewLabour, type TimeEntryDraft } from "#lib/orders/index.ts";

	import { assistedTime } from "./assisted-time.svelte.ts";
	let {
		entry,
		active,
		orderId,
		existing,
		canReview,
	}: {
		/** The time card's, so its dialog can take the review over. */
		entry: TimeEntryDraft;
		active: boolean;
		orderId: number;
		existing: boolean;
		canReview: boolean;
	} = $props();
	const id = $props.id();
	let pause = $state<number | null>(null);
	let openOut = $state(false);
	let openBack = $state(false);
	let added = $state(false);
	let noOut = $state(false);
	const review = $derived(entry.review);
	const travel = $derived(entry.travel);
	const { outbound, back: home, trip } = $derived(travel);
	const assisted = assistedTime({
		orderId: () => orderId,
		review: () => review?.token,
		canSave: () => !needsInput,
		saved: () => {
			entry.clearReview();
			toast.success(m.orders_time_saved());
		},
		discard: () => entry.clearReview(),
	});
	const fields = $derived(assisted.form.fields);
	const locked = $derived(assisted.pending || assisted.uncertain());
	function begin() {
		pause = null;
		openOut = false;
		openBack = false;
		added = false;
		noOut = false;
		if (canReview) entry.beginReview();
	}
	watch(
		() => active,
		(on) => {
			if (assisted.outstanding) return;
			if (on && !existing && !review) begin();
		},
	);
	function manual() {
		if (review) entry.editReview(pause);
		else entry.add();
	}
	function open() {
		if (!existing && canReview) {
			begin();
			if (entry.review) return;
		}
		entry.add();
	}
	const present = $derived(
		!noOut &&
			!!review &&
			(added ||
				travel.unresolved ||
				outbound.minutes !== null ||
				outbound.distance !== null ||
				!!outbound.name ||
				travel.departed),
	);
	const work = $derived((review?.interval.duration ?? 0) - (pause ?? 0));
	const needsInput = $derived(
		!review ||
			work <= 0 ||
			(present && (outbound.distance === null || outbound.minutes === null)) ||
			(trip.on && (home.distance === null || home.minutes === null)),
	);
</script>

{#if review && (!existing || assisted.outstanding)}
	{const r = $derived(review)}
	{const total = $derived(
		previewLabour(r.labour, undefined, {
			workMinutes: work,
			extraMinutes: 0,
			correctionMinutes: 0,
		}),
	)}
	<form
		class="rounded-xl border p-3 text-sm"
		{@attach assisted.register}
		{...assisted.form.enhance(({ submit }) => assisted.save(submit))}
	>
		<input {...fields.orderId.as("hidden", String(orderId))} />
		<input {...fields.day.as("hidden", r.interval.day.toString())} />
		<input {...fields.laborBasis.as("hidden", r.labour.key)} />
		<input {...fields.workStart.as("hidden", r.interval.workStart)} />
		<input {...fields.workEnd.as("hidden", r.interval.workEnd)} />
		{#if !present}
			<input {...fields.travelToMinutes.as("number")} value={0} hidden />
			<input {...fields.distanceTo.as("number")} value={0} hidden />
		{/if}
		{#if !trip.on}
			<input {...fields.travelBackMinutes.as("number")} value={0} hidden />
			<input {...fields.distanceBack.as("number")} value={0} hidden />
		{/if}
		{#if present && travel.allocation}
			<input {...fields.travelPolicy.as("hidden", travel.allocation.travelPolicy)} />
			{#if travel.allocation.previousSiteId}
				<input {...fields.previousSiteId.as("hidden", travel.allocation.previousSiteId)} />
			{/if}
		{/if}
		{#if travel.declaredReturn}
			<input {...fields.declaredReturn.as("hidden", travel.declaredReturn)} />
		{/if}
		{#if outbound.manualKey && present}
			<input {...fields.manualTo.as("hidden", outbound.manualKey)} />
		{/if}
		{#if home.manualKey}<input {...fields.manualBack.as("hidden", home.manualKey)} />{/if}
		<fieldset disabled={locked} class="min-w-0 space-y-3">
			<div class="flex items-center justify-between gap-2">
				<div class="font-semibold tabular-nums">
					{r.interval.workStart}–{r.interval.workEnd}
					{#if work > 0}
						· {m.orders_quick_work({ time: formatMinutes(work) })}{/if}
				</div>
				<Button
					type="button"
					variant="ghost"
					class="min-h-11 px-2 text-primary"
					onclick={() => {
						if (!entry.untilNow()) manual();
					}}>{m.orders_quick_until()}</Button
				>
			</div>
			<div class="grid grid-cols-2 items-center gap-3">
				<NumberField
					field={fields.breakMinutes}
					value={pause}
					onvalue={(v) => (pause = v)}
					min={0}
					label={m.orders_time_break()}
				/>
				<p class="text-muted-foreground">
					{work <= 0
						? m.orders_time_break_too_long()
						: pause
							? m.orders_time_with_break({ minutes: formatMinutes(pause) })
							: m.orders_quick_no_break()}
				</p>
			</div>
			{#if travel.ride && outbound.distance === null}
				<Button
					type="button"
					class="h-auto min-h-11 whitespace-normal"
					variant="outline"
					onclick={() => {
						travel.rideTogether();
						noOut = false;
					}}>{travel.ride}</Button
				>
			{/if}
			{#snippet leg(back: boolean)}
				{const side = $derived(back ? home : outbound)}
				{const { minutes, distance, distanceHint: reason } = $derived(side)}
				{const expanded = $derived(
					(back ? openBack : openOut) || minutes === null || distance === null,
				)}
				<div class="space-y-2">
					<Button
						type="button"
						variant="ghost"
						class="h-auto min-h-11 w-full justify-between px-0 text-left whitespace-normal"
						aria-expanded={expanded}
						onclick={() => {
							if (back) openBack = !openBack;
							else openOut = !openOut;
						}}
					>
						<span
							>{back
								? side.name
									? m.orders_route_back_to({ name: side.name })
									: m.orders_time_return()
								: side.name
									? m.orders_quick_from({ name: side.name })
									: m.orders_quick_to()}
							{#if !expanded}
								· {formatMinutes(minutes ?? 0)} · {formatKilometres(distance ?? 0)}
								{#if !back && travel.route?.source === "phone"}<span
										class="block text-muted-foreground">{m.portal_snapshots_match()}</span
									>{/if}
								{#if reason || side.estimated}<span class="block text-muted-foreground"
										>{reason ?? m.orders_route_estimate()}</span
									>
								{:else if side.distanceTyped && distance === 0}<span
										class="block text-muted-foreground">{m.orders_quick_skipped()}</span
									>{/if}
							{/if}</span
						><PencilIcon class="shrink-0 text-primary" />
					</Button>
					<div class={expanded ? "grid grid-cols-2 gap-3" : "hidden"}>
						<NumberField
							field={back ? fields.travelBackMinutes : fields.travelToMinutes}
							label={back ? m.orders_time_travel_back() : m.orders_time_travel_to()}
							value={minutes}
							onvalue={(v) => {
								if (back) openBack = true;
								else openOut = true;
								side.setMinutes(v);
							}}
							min={0}
						/>
						<NumberField
							field={back ? fields.distanceBack : fields.distanceTo}
							label={back ? m.orders_time_distance_back() : m.orders_time_distance_to()}
							value={distance}
							description={reason}
							onvalue={(v) => {
								if (back) openBack = true;
								else openOut = true;
								side.setDistance(v);
							}}
							min={0}
						/>
					</div>
					{#if distance === null}
						<Button
							type="button"
							variant="outline"
							class="min-h-11"
							onclick={() => side.setDistance(0)}>{m.orders_quick_without()}</Button
						>
					{/if}
				</div>
			{/snippet}
			{#if present}
				{@render leg(false)}
				{#if travel.allocation?.message}<p class="font-medium">{travel.allocation.message}</p>{/if}
				{#if !outbound.minutes && !outbound.distance}<Button
						type="button"
						variant="ghost"
						class="min-h-11"
						onclick={() => {
							noOut = true;
							outbound.setMinutes(0);
							outbound.setDistance(0);
						}}>{m.orders_quick_no_trip()}</Button
					>{/if}
			{:else}
				<Button
					type="button"
					variant="ghost"
					class="min-h-11 px-0 text-primary"
					onclick={() => {
						added = true;
						noOut = false;
						openOut = true;
					}}>{m.orders_quick_add()}</Button
				>
			{/if}
			<div class="flex min-h-11 items-center justify-between gap-3">
				<label for="{id}-return"
					>{trip.on
						? m.orders_time_return()
						: travel.itinerary?.nextCustomer
							? m.orders_time_next({ customer: travel.itinerary.nextCustomer })
							: m.orders_time_no_return()}</label
				>
				<Switch id="{id}-return" checked={trip.on} onCheckedChange={travel.setReturn} />
			</div>
			{#if trip.on}
				{@render leg(true)}
				{#if travel.copying}<p class="text-muted-foreground">{m.orders_time_copied()}</p>{/if}
			{/if}
			{#if travel.line}<p class="font-medium tabular-nums">
					{m.orders_time_trip_total({ travel: travel.line })}
				</p>{/if}
			{#if travel.byRoad}<a
					class="text-xs text-muted-foreground underline"
					href="https://www.openstreetmap.org/copyright"
					target="_blank"
					rel="noreferrer">{m.orders_route_credit()}</a
				>{/if}
			{#if total.replacement && work > 0}<p>
					{m.orders_time_reconcile()}
					<strong
						>{m.orders_time_change({
							before: formatMinutes(r.labour.minutes),
							after: formatMinutes(total.minutes),
						})}</strong
					>
				</p>{/if}
			<Field.FieldError errors={assisted.form.fields.allIssues()} />
		</fieldset>
		<div class="mt-4 flex gap-2">
			{#if assisted.uncertain()}
				<Button type="button" disabled={assisted.checking} onclick={assisted.checkSaved}
					>{m.common_check_saved()}</Button
				>
			{:else}
				<SubmitButton class="min-h-12 flex-1" disabled={needsInput} pending={assisted.pending}
					>{m.orders_quick_save()}</SubmitButton
				>
				<Button type="button" variant="outline" disabled={locked} class="min-h-12" onclick={manual}
					>{m.common_edit()}</Button
				>
			{/if}
		</div>
	</form>
{:else}
	<Button type="button" variant="outline" class="min-h-11" onclick={open}
		><ClockIcon />{existing ? m.orders_quick_more() : m.orders_route_review()}</Button
	>
{/if}
