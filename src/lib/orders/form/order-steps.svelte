<!--
	@component
	A new order on a phone, in four steps (`order-steps.ts`): the contact, the order (what kind of
	work, and when), the work itself (what's wrong, and on which units) and what may go with it. Each
	step asks only what can be answered by then, says what it still needs, and can be gone back to
	in the bar. It's the same form as the office's (`order-form.svelte`, `createOrder`), all of it in
	the page with one step shown, so nothing typed is lost between them. An order is edited on one
	page: its fields are filled in already.

	What follows from an answer is filled in: the customer's only site, the site's address and
	contact, the usual time on a day, the last day (the first, until it's changed), and whether the
	order is new or planned (it has a day). `prefill` is what it was opened from.

	Each step has a history entry (SvelteKit's shallow routing, as a dialog has), so the browser's back
	button or a swipe goes a step back, and leaves the form from the first.
-->
<script lang="ts">
	import { goto } from "$app/navigation";
	import { page } from "$app/state";
	import InfoIcon from "@lucide/svelte/icons/info";
	import { type Snippet, tick, untrack } from "svelte";

	import Callout from "#lib/components/callout.svelte";
	import FilterChips from "#lib/components/filter-chips.svelte";
	import { footBar } from "#lib/components/foot-bar.ts";
	import FormField from "#lib/components/form/form-field.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import RecordForm from "#lib/components/form/record-form.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import StepBar from "#lib/components/step-bar.svelte";
	import { currentDay, isDay } from "#lib/dates.ts";
	import { AvailabilityWarning } from "#lib/engineers/components.ts";
	import type { FormPartsFields } from "#lib/extensions/form-parts.ts";
	import { formatNumber, labelOptions } from "#lib/i18n/index.ts";
	import { orderPriorities } from "#lib/models.ts";
	import { isOneOf } from "#lib/one-of.ts";

	import type { createOrder, getOrderFormOptions } from "../order.remote.ts";
	import { getOrderTypes } from "../type-settings/type-settings.remote.ts";
	import { offeredOrderTypes } from "../types.ts";
	import PhotoPicker from "../ui/photo-picker.svelte";
	import { chosenUnitIds } from "./chosen-units.ts";
	import ContactStep from "./contact-step.svelte";
	import { engineerOptions } from "./engineer-options.ts";
	import { orderFormPreflight } from "./order-schema.ts";
	import {
		firstRefusedStep,
		moveInTrail,
		type OrderStep,
		orderSteps,
		reachableStep,
	} from "./order-steps.ts";
	import type { OrderPrefill } from "./prefill.ts";
	import UnitsField from "./units-field.svelte";

	let {
		form,
		options,
		prefill,
		cancelHref,
		on,
		parts,
	}: {
		form: typeof createOrder;
		options: Awaited<ReturnType<typeof getOrderFormOptions>>;
		prefill?: OrderPrefill;
		cancelHref: string;
		/** Whose pages it's on, which show the order once it's made. */
		on: "planner" | "office";
		/** The modules' parts of the form, given the fields to name their inputs under. */
		parts?: Snippet<[FormPartsFields<"orders.form">]>;
	} = $props();

	const fields = $derived(form.fields);
	const types = $derived(offeredOrderTypes(await getOrderTypes()));

	// --- What's answered, and what follows from it ---------------------------------------------
	const customerId = $derived(fields.customerId.value() ?? prefill?.customerId ?? "");
	const customer = $derived(options.customers.find((each) => String(each.id) === customerId));
	const sites = $derived(options.sites.filter((each) => String(each.customerId) === customerId));
	const siteId = $derived(
		(fields.siteId.value() ?? prefill?.siteId) || (sites.length === 1 ? String(sites[0].id) : ""),
	);
	const site = $derived(sites.find((each) => String(each.id) === siteId));

	const type = $derived(fields.type.value() ?? (types.length === 1 ? types[0] : undefined));
	const priority = $derived(fields.priority.value() ?? "normal");
	const day = $derived(fields.scheduledFor.value() ?? "");
	const untilTime = $derived(fields.untilTime.value() ?? "");
	/** Its last day: the first, until another is chosen. */
	const lastDay = $derived(fields.scheduledUntil.value() || day);

	/** The units to choose from: those of the site, which is where the work is. */
	const units = $derived(
		options.equipments.filter((unit) =>
			site ? unit.site.id === site.id : String(unit.customerId) === customerId,
		),
	);
	const initialUnits = $derived(prefill?.unitIds ?? []);
	const chosenUnits = $derived(
		chosenUnitIds(fields.equipmentIds.value() as string[] | undefined, initialUnits),
	);
	const engineers = $derived(
		engineerOptions(
			options.engineers.filter((engineer) => engineer.active),
			chosenUnits.map((id) => units.find((unit) => unit.id === id)?.specialty ?? null),
		),
	);

	function chooseSite(id: string) {
		fields.siteId.set(id);
		// Another site has its own units and contact.
		fields.equipmentIds.set([]);
		fields.contactName.set("");
		fields.contactPhone.set("");
		fields.contactEmail.set("");
	}

	function chooseCustomer(id: string) {
		fields.customerId.set(id);
		chooseSite("");
	}

	const today = currentDay();
	const days = [
		{ value: "", label: m.orders_steps_later() },
		{ value: today.toString(), label: m.orders_steps_today() },
		{ value: today.add({ days: 1 }).toString(), label: m.orders_steps_tomorrow() },
	];

	function planOn(next: string) {
		fields.scheduledFor.set(next);
		if (!next) {
			fields.scheduledTime.set("");
			fields.untilTime.set("");
		} else if (!fields.scheduledTime.value()) {
			fields.scheduledTime.set("08:00");
		}
		// A last day before the first follows it again.
		const last = fields.scheduledUntil.value();
		if (last && (!next || last < next)) fields.scheduledUntil.set("");
	}

	function lastOn(next: string) {
		fields.scheduledUntil.set(next);
		if (next && next !== day && !untilTime) fields.untilTime.set("17:00");
	}

	// --- The steps -----------------------------------------------------------------------------
	const complete = $derived<Record<OrderStep, boolean>>({
		contact: !!customer && (!!site || !sites.length),
		order: !!type,
		work: !!fields.description.value()?.trim(),
		extra: true,
	});
	const reachable = $derived(reachableStep(complete));
	/** The steps this visit has a history entry of; the first is the page's own. */
	let trail = $derived(page.state.steps ?? [1]);
	const step = $derived(Math.min(trail.at(-1) ?? 1, reachable));
	const last = $derived(step === orderSteps.length);

	const texts: Record<OrderStep, { name: string; title: string; intro: string }> = {
		contact: {
			name: m.orders_steps_contact(),
			title: m.orders_steps_contact_title(),
			intro: m.orders_steps_contact_intro(),
		},
		order: {
			name: m.orders_steps_order(),
			title: m.orders_steps_order_title(),
			intro: m.orders_steps_order_intro(),
		},
		work: {
			name: m.orders_steps_work(),
			title: m.orders_steps_work_title(),
			intro: m.orders_steps_work_intro(),
		},
		extra: {
			name: m.orders_steps_extra(),
			title: m.orders_steps_extra_title(),
			intro: m.orders_steps_extra_intro(),
		},
	};
	const shown = $derived(texts[orderSteps[step - 1]]);

	/** What the shown step still needs before the next one. */
	const needs = $derived.by(() => {
		if (complete[orderSteps[step - 1]]) return null;
		if (step === 1) {
			return customer
				? { title: m.orders_steps_needs_site(), text: m.orders_steps_needs_site_text() }
				: { title: m.orders_steps_needs_customer(), text: m.orders_steps_needs_customer_text() };
		}
		return step === 2
			? { title: m.orders_steps_needs_type(), text: m.orders_steps_needs_type_text() }
			: { title: m.orders_steps_needs_work(), text: m.orders_steps_needs_work_text() };
	});

	function show(to: number) {
		if (to === step) return;
		const move = moveInTrail(trail, to);
		if ("back" in move) {
			history.go(-move.back);
			return;
		}
		trail = move.trail;
		void goto("", { shallow: true, replace: move.replace, state: { steps: move.trail } });
	}

	// A refusal shows the first step with something to correct, whose field `SubmitButton` then finds.
	let sending = false;
	$effect(() => {
		const now = form.pending > 0;
		if (sending && !now) {
			untrack(() => {
				const refused = firstRefusedStep((form.fields.allIssues() ?? []).map(({ path }) => path));
				if (!refused || refused === step) return;
				const steps = [...trail.filter((each) => each < refused), refused];
				trail = steps;
				void goto("", { shallow: true, replace: true, state: { steps } });
			});
		}
		sending = now;
	});

	// Another step starts at its top, and a screen reader hears which it is.
	let top = $state<HTMLElement>();
	let heading = $state<HTMLElement>();
	let before = untrack(() => step);
	$effect(() => {
		if (step === before) return;
		before = step;
		if (untrack(() => form.fields.allIssues()?.length)) return;
		void tick().then(() => {
			top?.scrollIntoView({ block: "start" });
			heading?.focus({ preventScroll: true });
		});
	});
</script>

<div class="flex flex-1 scroll-mt-24 flex-col" data-touch data-order-step={step} bind:this={top}>
	<RecordForm
		{form}
		snapshot="order"
		submitLabel={m.orders_create()}
		done={m.orders_created()}
		preflight={orderFormPreflight}
		multipart
		steps
		{cancelHref}
	>
		<input {...fields.on.as("hidden", on)} />
		<input {...fields.customerId.as("hidden", customerId)} />
		<input {...fields.siteId.as("hidden", siteId)} />
		<input {...fields.status.as("hidden", day ? "scheduled" : "quote")} />
		<input {...fields.priority.as("hidden", priority)} />
		{#if type}<input {...fields.type.as("hidden", type)} />{/if}
		{#if untilTime && lastDay}
			<input {...fields.scheduledUntil.as("hidden", lastDay)} />
		{/if}

		<StepBar
			label={m.orders_steps_label()}
			steps={orderSteps.map((each) => texts[each].name)}
			current={step}
			{reachable}
			onstep={show}
		/>
		<div class="flex flex-col gap-1">
			<h2 class="text-xl font-semibold outline-none" tabindex="-1" bind:this={heading}>
				<span class="sr-only">
					{m.orders_steps_of({
						step: formatNumber(step),
						total: formatNumber(orderSteps.length),
					})}
				</span>
				{shown.title}
			</h2>
			<p class="text-sm text-muted-foreground">{shown.intro}</p>
		</div>

		<div class={["flex flex-col gap-6", step !== 1 && "hidden"]}>
			<ContactStep
				{fields}
				customers={options.customers}
				{sites}
				{customer}
				{site}
				oncustomer={chooseCustomer}
				onsite={chooseSite}
			/>
		</div>

		<div class={["flex flex-col gap-6", step !== 2 && "hidden"]}>
			<Field.Field data-invalid={fields.type.issues()?.length ? true : undefined}>
				<p class="section-label" aria-hidden="true">{m.orders_field_type()}</p>
				<FilterChips
					label={m.orders_field_type()}
					tiles
					options={labelOptions("orderType", types)}
					value={type ?? null}
					onchange={(chosen) => {
						if (isOneOf(types, chosen)) fields.type.set(chosen);
					}}
				/>
				<Field.FieldError errors={fields.type.issues()} />
			</Field.Field>
			<Field.Field>
				<p class="section-label" aria-hidden="true">{m.orders_field_priority()}</p>
				<FilterChips
					label={m.orders_field_priority()}
					options={labelOptions("orderPriority", orderPriorities)}
					value={priority}
					onchange={(chosen) => {
						if (isOneOf(orderPriorities, chosen)) fields.priority.set(chosen);
					}}
				/>
			</Field.Field>
			<Field.Field>
				<p class="section-label" aria-hidden="true">{m.orders_steps_when()}</p>
				<FilterChips
					label={m.orders_steps_when()}
					options={days}
					value={day}
					onchange={(chosen) => planOn(chosen ?? day)}
				/>
			</Field.Field>
			<div class="grid grid-cols-[3fr_2fr] gap-3">
				<TextField
					field={fields.scheduledFor}
					type="date"
					label={m.orders_field_scheduled_for()}
					value={day}
					onvalue={planOn}
				/>
				<div class={[!day && "hidden"]}>
					<TextField field={fields.scheduledTime} type="time" label={m.orders_field_time()} />
				</div>
			</div>
			<div class={["flex flex-col gap-2", !day && "hidden"]}>
				<div class="grid grid-cols-[3fr_2fr] gap-3">
					<FormField label={m.orders_until()} issues={fields.scheduledUntil.issues()}>
						{#snippet children({ id })}
							<Input {id} type="date" min={day} bind:value={() => lastDay, lastOn} />
						{/snippet}
					</FormField>
					<TextField field={fields.untilTime} type="time" label={m.orders_end_time()} />
				</div>
				<p class="text-sm text-muted-foreground">{m.orders_steps_until_hint()}</p>
			</div>
			<TextField field={fields.customerReference} label={m.orders_customer_reference()} />
		</div>

		<div class={["flex flex-col gap-6", step !== 3 && "hidden"]}>
			<TextField field={fields.description} label={m.orders_field_description()} multiline />
			<UnitsField
				field={fields.equipmentIds}
				{units}
				initial={initialUnits}
				disabled={!customerId}
			/>
		</div>

		<div class={["flex flex-col gap-6", !last && "hidden"]}>
			<SelectField
				field={fields.engineerId}
				label={m.orders_field_engineer()}
				placeholder={m.common_unassigned()}
				options={engineers}
			/>
			<AvailabilityWarning
				engineerId={fields.engineerId.value() ?? ""}
				{day}
				until={isDay(lastDay) ? lastDay : undefined}
			/>
			<PhotoPicker field={fields.photos} />
			<TextField field={fields.planningRemarks} label={m.orders_planning_remarks()} multiline />
			<TextField field={fields.customerRemarks} label={m.orders_customer_remarks()} multiline />
			<TextField field={fields.purchaseNumber} label={m.orders_purchase_number()} />
			<NumberField
				field={fields.laborHours}
				label={m.orders_field_labor()}
				value={0}
				min={0}
				step={0.25}
			/>
			{@render parts?.(fields.modules)}
		</div>

		{#if needs}
			<Callout icon={InfoIcon} title={needs.title} data-step-needs>
				<p class="text-muted-foreground">{needs.text}</p>
			</Callout>
		{/if}

		{#snippet actions({ problems })}
			<!-- At the foot, over the tab bar, in reach while the step scrolls. -->
			<div
				class={[
					"sticky bottom-(--tab-bar-height) z-10 -mx-4 mt-auto flex flex-col gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur",
					// Over the shell's space under a page, so a short step has it at the foot too.
					on === "planner" ? "-mb-8" : "-mb-4",
				]}
				{@attach footBar}
			>
				{#if problems}
					<p class="text-sm font-medium text-destructive" role="status">
						{m.common_form_problems({ count: problems })}
					</p>
				{/if}
				<div class="flex gap-3">
					{#if step === 1}
						<!-- `data-back`: the app goes back to the page before, so a swipe doesn't reopen the form. -->
						<Button variant="outline" size="lg" class="h-12" href={cancelHref} data-back>
							{m.common_cancel()}
						</Button>
					{:else}
						<Button
							type="button"
							variant="outline"
							size="lg"
							class="h-12"
							onclick={() => show(step - 1)}
						>
							{m.orders_steps_back()}
						</Button>
					{/if}
					{#if !last}
						<Button
							type="button"
							size="lg"
							class="h-12 flex-1"
							disabled={!!needs}
							onclick={() => show(step + 1)}
						>
							{m.orders_steps_next()}
						</Button>
					{/if}
					<!-- Always there, to find a refused field on another step; off, so Enter sends nothing early. -->
					<SubmitButton
						pending={form.pending}
						disabled={!last}
						size="lg"
						class={["h-12 flex-1", !last && "hidden"]}
					>
						{m.orders_create()}
					</SubmitButton>
				</div>
			</div>
		{/snippet}
	</RecordForm>
</div>
