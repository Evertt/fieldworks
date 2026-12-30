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

	Back goes a step back (`step-history.svelte.ts`). On the planner's pages an order that's left
	unfinished can be resumed (`draft-continuation.svelte.ts`).
-->
<script lang="ts">
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";
	import InfoIcon from "@lucide/svelte/icons/info";
	import { type Snippet, tick, untrack } from "svelte";

	import Callout from "#lib/components/callout.svelte";
	import { footBar } from "#lib/components/foot-bar.ts";
	import NumberField from "#lib/components/form/number-field.svelte";
	import RecordForm from "#lib/components/form/record-form.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import StepBar from "#lib/components/step-bar.svelte";
	import { isDay } from "#lib/dates.ts";
	import { AvailabilityWarning } from "#lib/engineers/components.ts";
	import type { FormPartsFields } from "#lib/extensions/form-parts.ts";
	import { formatNumber } from "#lib/i18n/index.ts";

	import type { createOrder, getOrderFormOptions } from "../order.remote.ts";
	import { getOrderTypes } from "../type-settings/type-settings.remote.ts";
	import { offeredOrderTypes } from "../types.ts";
	import PhotoPicker from "../ui/photo-picker.svelte";
	import { chosenUnitIds } from "./chosen-units.ts";
	import ContactStep from "./contact-step.svelte";
	import { continueDrafts } from "./draft-continuation.svelte.ts";
	import DraftList from "./draft-list.svelte";
	import { engineerOptions } from "./engineer-options.ts";
	import { currentOrderDrafts } from "./order-drafts.ts";
	import { orderFormPreflight } from "./order-schema.ts";
	import {
		orderChanges,
		firstRefusedStep,
		type MissingAnswer,
		missingAnswers,
		type OrderStep,
		orderSteps,
		reachableStep,
	} from "./order-steps.ts";
	import PlanningStep from "./planning-step.svelte";
	import type { OrderPrefill } from "./prefill.ts";
	import { stepHistory } from "./step-history.svelte.ts";
	import UnitsField from "./units-field.svelte";

	let {
		form,
		options,
		prefill,
		cancelHref,
		on,
		parts,
	}: {
		form: Omit<typeof createOrder, "for">;
		options: Awaited<ReturnType<typeof getOrderFormOptions>>;
		prefill?: OrderPrefill;
		cancelHref: string;
		/** Whose pages it's on, which show the order once it's made. */
		on: "planner" | "office";
		/** The modules' parts of the form, given the fields to name their inputs under. */
		parts?: Snippet<[FormPartsFields<"orders.form">]>;
	} = $props();

	const fields = $derived(form.fields);
	const shellDrafts = untrack(() =>
		on === "planner" && options.draftOwner ? currentOrderDrafts() : undefined,
	);
	let shrinking = $state(false);
	const types = $derived(offeredOrderTypes(await getOrderTypes()));
	let opening = $state(false);
	let unconfirmed = $state(false);
	const planner = $derived(on === "planner" && !!options.draftOwner);

	const drafts = continueDrafts(shellDrafts, {
		options: () => options,
		key: () => fields.clientKey,
		prefilled: () => !!prefill,
		progress() {
			if (opening || !customer) return;
			// Only the customer that the page was opened with: nothing was done yet.
			const untouched = [
				fields.customerId,
				fields.siteId,
				fields.contactName,
				fields.contactPhone,
				fields.contactEmail,
			].every((field) => !field.value());
			if (step === 1 && untouched) return;
			return { step, customerId, siteId, unitIds: chosenUnits };
		},
		showStep: (left) => steps.show(Math.min(left, reachable)),
	});

	async function openCreated() {
		const number = form.result?.number;
		if (!number || !planner) return;
		if (!drafts.finish()) return;
		opening = true;
		unconfirmed = false;
		const path = resolve("/(mobile)/(planner)/planner/[number]", { number });
		if (shellDrafts) shellDrafts.created = number;
		// All shallow wizard steps share one navigation. Replacing just its final
		// entry makes Kit treat Back from the detail as a step within the detail:
		// the URL says /new while the old order stays visible. Start a real
		// navigation. The closed key above prevents restoring the submitted form.
		await goto(path);
	}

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

	const { chooseSite, chooseCustomer, planOn, lastOn } = orderChanges(() => fields);

	// --- The steps -----------------------------------------------------------------------------
	const missing = $derived(
		missingAnswers({
			customer: !!customer,
			hasSites: sites.length > 0,
			site: !!site,
			type: !!type,
			description: fields.description.value(),
		}),
	);
	const reachable = $derived(reachableStep(missing));
	const steps = stepHistory({
		reachable: () => reachable,
		busy: () => form.pending > 0 || opening,
	});
	const step = $derived(steps.current);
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

	const missingTexts: Record<MissingAnswer, { title: string; text: string }> = {
		customer: {
			title: m.orders_steps_needs_customer(),
			text: m.orders_steps_needs_customer_text(),
		},
		site: { title: m.orders_steps_needs_site(), text: m.orders_steps_needs_site_text() },
		type: { title: m.orders_steps_needs_type(), text: m.orders_steps_needs_type_text() },
		work: { title: m.orders_steps_needs_work(), text: m.orders_steps_needs_work_text() },
	};
	/** What the shown step still needs before the next one. */
	const needed = $derived(missing[orderSteps[step - 1]]);
	const needs = $derived(needed && missingTexts[needed]);

	// A refusal shows the first step with something to correct, whose field `SubmitButton` then finds.
	let sending = false;
	$effect(() => {
		const now = form.pending > 0;
		if (sending && !now) {
			untrack(() => {
				const refused = firstRefusedStep((form.fields.allIssues() ?? []).map(({ path }) => path));
				if (refused) steps.correct(refused);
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

{#if drafts.choices.length && !customer && step === 1}
	<DraftList
		drafts={drafts.choices}
		{options}
		stepName={(number) => texts[orderSteps[number - 1]].name}
		disabled={drafts.checking}
		onresume={drafts.resume}
		ondiscard={drafts.discard}
	/>
{/if}
<div class="flex flex-1 scroll-mt-24 flex-col" data-touch data-order-step={step} bind:this={top}>
	<RecordForm
		{form}
		snapshot={shellDrafts ? `order:${options.draftOwner}` : "order"}
		continuation={drafts.continuation}
		submitLabel={m.orders_create()}
		done={m.orders_created()}
		onaccepted={openCreated}
		onfailed={() => (unconfirmed = planner)}
		preflight={orderFormPreflight}
		multipart
		steps
		{cancelHref}
	>
		<input {...fields.on.as("hidden", on)} />
		{#if planner}
			<input {...fields.clientKey.as("hidden", fields.clientKey.value() ?? "")} />
			<input {...fields.draftOwner.as("hidden", options.draftOwner)} />
		{/if}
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
			onstep={steps.show}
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
			<PlanningStep {fields} {types} {type} {priority} {day} {lastDay} {planOn} {lastOn} />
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
			<PhotoPicker field={fields.photos} bind:shrinking />
			{#if fields.photos.value()?.length}
				<p class="text-sm text-muted-foreground" role="status">{m.orders_draft_photos()}</p>
			{/if}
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
				{#if unconfirmed && !form.pending}
					<p class="text-sm font-medium" role="status">{m.orders_creation_unknown()}</p>
				{/if}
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
							onclick={() => steps.show(step - 1)}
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
							onclick={() => steps.show(step + 1)}
						>
							{m.orders_steps_next()}
						</Button>
					{/if}
					<!-- Always there, to find a refused field on another step; off, so Enter sends nothing early. -->
					<SubmitButton
						pending={form.pending}
						disabled={!last || opening || shrinking}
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
