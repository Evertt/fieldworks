<script lang="ts">
	import ClockIcon from "@lucide/svelte/icons/clock";
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import { watch } from "runed";
	import { toast } from "svelte-sonner";

	import NumberField from "#lib/components/form/number-field.svelte";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { formatKilometres, formatMinutes } from "#lib/i18n/index.ts";
	import type { TimeCard } from "#lib/orders/components.ts";
	import { previewLabour } from "#lib/orders/index.ts";

	import { assistedTime } from "./assisted-time.svelte.ts";
	let {
		card,
		active,
		orderId,
		existing,
		canReview,
	}: {
		card: ReturnType<typeof TimeCard>;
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
	const review = $derived(card.summary());
	const assisted = assistedTime({
		orderId: () => orderId,
		review: () => review?.token,
		canSave: () => !needsInput,
		saved: () => {
			card.clearReview();
			toast.success(m.orders_time_saved());
		},
		discard: () => card.clearReview(),
	});
	const fields = $derived(assisted.form.fields);
	const locked = $derived(assisted.pending || assisted.uncertain());
	function begin() {
		pause = null;
		openOut = false;
		openBack = false;
		added = false;
		noOut = false;
		if (canReview) card.beginReview();
	}
	watch(
		() => active,
		(on) => {
			if (assisted.outstanding) return;
			if (on && !existing && !review) begin();
		},
	);
	function manual() {
		if (review) card.editReview(pause);
		else card.add();
	}
	function open() {
		if (!existing && canReview) {
			begin();
			if (card.summary()) return;
		}
		card.add();
	}
	const present = $derived(
		!noOut &&
			!!review &&
			(added ||
				review.unresolved ||
				review.outward !== null ||
				review.distance !== null ||
				!!review.from ||
				review.departed),
	);
	const work = $derived((review?.interval.duration ?? 0) - (pause ?? 0));
	const needsInput = $derived(
		!review ||
			work <= 0 ||
			(present && (review.distance === null || review.outward === null)) ||
			(review.trip.on && (review.distanceBack === null || review.back === null)),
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
		{#if !r.trip.on}
			<input {...fields.travelBackMinutes.as("number")} value={0} hidden />
			<input {...fields.distanceBack.as("number")} value={0} hidden />
		{/if}
		{#if present && r.allocation}
			<input {...fields.travelPolicy.as("hidden", r.allocation.travelPolicy)} />
			{#if r.allocation.previousSiteId}
				<input {...fields.previousSiteId.as("hidden", r.allocation.previousSiteId)} />
			{/if}
		{/if}
		{#if r.declaredReturn}<input {...fields.declaredReturn.as("hidden", r.declaredReturn)} />{/if}
		{#if r.manualTo && present}<input {...fields.manualTo.as("hidden", r.manualTo)} />{/if}
		{#if r.manualBack}<input {...fields.manualBack.as("hidden", r.manualBack)} />{/if}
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
						if (!card.untilNow()) manual();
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
			{#if r.ride && r.distance === null}
				<Button
					type="button"
					class="h-auto min-h-11 whitespace-normal"
					variant="outline"
					onclick={() => {
						r.rideTogether();
						noOut = false;
					}}
					>{m.orders_time_ride({
						worker: r.ride.worker,
						time: formatMinutes(r.ride.travelToMinutes),
					})}</Button
				>
			{/if}
			{#snippet leg(back: boolean)}
				{const minutes = $derived(back ? r.back : r.outward)}
				{const distance = $derived(back ? r.distanceBack : r.distance)}
				{const reason = $derived(back ? r.backHint : r.thereHint)}
				{const entered = $derived(back ? r.backManual : r.thereManual)}
				{const adjust = $derived(back ? r.setBack : r.setThere)}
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
								? r.to
									? m.orders_route_back_to({ name: r.to })
									: m.orders_time_return()
								: r.from
									? m.orders_quick_from({ name: r.from })
									: m.orders_quick_to()}
							{#if !expanded}
								· {formatMinutes(minutes ?? 0)} · {formatKilometres(distance ?? 0)}
								{#if !back && r.matched}<span class="block text-muted-foreground"
										>{m.portal_snapshots_match()}</span
									>{/if}
								{#if reason || (back ? r.roadBack : r.roadTime)}<span
										class="block text-muted-foreground">{reason ?? m.orders_route_estimate()}</span
									>
								{:else if entered && distance === 0}<span class="block text-muted-foreground"
										>{m.orders_quick_skipped()}</span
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
								(back ? r.adjustBack : r.adjustThere)(v);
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
								adjust(v);
							}}
							min={0}
						/>
					</div>
					{#if distance === null}
						<Button type="button" variant="outline" class="min-h-11" onclick={() => adjust(0)}
							>{m.orders_quick_without()}</Button
						>
					{/if}
				</div>
			{/snippet}
			{#if present}
				{@render leg(false)}
				{#if r.allocation?.message}<p class="font-medium">{r.allocation.message}</p>{/if}
				{#if !r.outward && !r.distance}<Button
						type="button"
						variant="ghost"
						class="min-h-11"
						onclick={() => {
							noOut = true;
							r.adjustThere(0);
							r.setThere(0);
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
					>{r.trip.on
						? m.orders_time_return()
						: r.next
							? m.orders_time_next({ customer: r.next })
							: m.orders_time_no_return()}</label
				>
				<Switch id="{id}-return" checked={r.trip.on} onCheckedChange={r.toggle} />
			</div>
			{#if r.trip.on}
				{@render leg(true)}
				{#if r.copying}<p class="text-muted-foreground">{m.orders_time_copied()}</p>{/if}
			{/if}
			{#if r.travel}<p class="font-medium tabular-nums">
					{m.orders_time_trip_total({ travel: r.travel })}
				</p>{/if}
			{#if r.byRoad}<a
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
