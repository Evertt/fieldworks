<!--
	@component
	The order form, for creating (`createOrder`) and editing (`updateOrder`, with `order`) an order.
	`parts` renders what the tenant's modules add to it (the `orders.form` slot, which the page
	renders) with the form's fields for them; the browser checks those parts before submitting.
-->
<script lang="ts">
	import type { Snippet } from "svelte";

	import FormSection from "#lib/components/form/form-section.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import RecordForm from "#lib/components/form/record-form.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { getTimeZone, isDay } from "#lib/dates.ts";
	import { AvailabilityWarning } from "#lib/engineers/components.ts";
	import type { FormPartsFields } from "#lib/extensions/form-parts.ts";
	import { labelOptions } from "#lib/i18n/index.ts";
	import { manualOrderStatuses, orderPriorities } from "#lib/models.ts";

	import type { createOrder, getOrder, getOrderFormOptions, updateOrder } from "../order.remote.ts";
	import { getOrderTypes } from "../type-settings/type-settings.remote.ts";
	import { offeredOrderTypes } from "../types.ts";
	import { chosenUnitIds } from "./chosen-units.ts";
	import { engineerOptions } from "./engineer-options.ts";
	import { orderFormPreflight } from "./order-schema.ts";
	import type { OrderPrefill } from "./prefill.ts";
	import UnitsField from "./units-field.svelte";

	type Options = Awaited<ReturnType<typeof getOrderFormOptions>>;
	type Order = Awaited<ReturnType<typeof getOrder>>["order"];

	let {
		form,
		options,
		order,
		prefill,
		hoursFromTime = false,
		cancelHref,
		parts,
	}: {
		form: typeof createOrder | typeof updateOrder;
		options: Options;
		order?: Order;
		/** What a new one was opened from. */
		prefill?: OrderPrefill;
		/** Whether time is registered on it, which its hours then follow. */
		hoursFromTime?: boolean;
		cancelHref: string;
		/** The modules' parts of the form, given the fields to name their inputs under. */
		parts?: Snippet<[FormPartsFields<"orders.form">]>;
	} = $props();

	const fields = $derived(form.fields);
	// The types the tenant didn't hide, and the order's own if it did.
	const types = $derived(offeredOrderTypes(await getOrderTypes(), order?.type));
	// A new order is maintenance unless the tenant hid that.
	const defaultType = $derived(types.includes("maintenance") ? "maintenance" : types[0]);
	// When the order is scheduled for, on the user's clock.
	const scheduled = $derived(order?.scheduledFor?.toZonedDateTimeISO(getTimeZone()));
	const until = $derived(order?.scheduledUntil?.toZonedDateTimeISO(getTimeZone()));

	/** Its last day as filled in: until midnight doesn't take the day that starts then. */
	const lastDay = $derived.by(() => {
		const day = fields.scheduledUntil.value() ?? until?.toPlainDate().toString();
		const time = fields.untilTime.value() ?? until?.toPlainTime().toString();
		if (!isDay(day) || !time) return day;
		const end = Temporal.PlainDate.from(day);
		return (time.startsWith("00:00") ? end.subtract({ days: 1 }) : end).toString();
	});

	// The units are the chosen customer's (also when the snapshot brings one back).
	let customerId = $derived(
		fields.customerId.value() ?? (order ? String(order.customerId) : (prefill?.customerId ?? "")),
	);
	const customerUnits = $derived(
		options.equipments.filter((unit) => String(unit.customerId) === customerId),
	);
	const initialUnits = $derived(order?.units.map((unit) => unit.id) ?? prefill?.unitIds ?? []);
	// The specialties that service the chosen units' categories, first unit first: their engineers
	// come first. The units as `UnitsField` shows them: with all cleared, none.
	const chosenUnits = $derived(
		chosenUnitIds(fields.equipmentIds.value() as string[] | undefined, initialUnits),
	);
	const fitting = $derived(
		chosenUnits.map((id) => customerUnits.find((unit) => unit.id === id)?.specialty ?? null),
	);
	const engineers = $derived(
		engineerOptions(
			options.engineers.filter((engineer) => engineer.active || engineer.id === order?.engineerId),
			fitting,
		),
	);
</script>

<!-- The modules' parts are checked before submitting, so their fields show what's wrong at once. -->
<RecordForm
	{form}
	record={order}
	snapshot="order"
	submitLabel={order ? m.orders_save() : m.orders_create()}
	done={order ? m.orders_saved() : m.orders_created()}
	preflight={orderFormPreflight}
	{cancelHref}
>
	<FormSection title={m.orders_form_work()} description={m.orders_form_work_description()}>
		<SelectField
			field={fields.customerId}
			label={m.orders_field_customer()}
			placeholder={m.orders_choose_customer()}
			value={customerId}
			options={options.customers.map((c) => ({
				value: String(c.id),
				label: `${c.name} (${c.code})`,
			}))}
			onchange={(value: string) => {
				customerId = value;
				// Another customer's units can't be on it.
				fields.equipmentIds.set([]);
				fields.siteId.set("");
			}}
		/>
		<SelectField
			field={fields.type}
			label={m.orders_field_type()}
			value={order?.type ?? defaultType}
			options={labelOptions("orderType", types)}
		/>
		<SelectField
			field={fields.priority}
			label={m.orders_field_priority()}
			value={order?.priority ?? "normal"}
			options={labelOptions("orderPriority", orderPriorities)}
		/>
		<TextField
			field={fields.description}
			label={m.orders_field_description()}
			value={order?.description}
			multiline
			class="md:col-span-2"
		/>
		<TextField
			field={fields.customerReference}
			label={m.orders_customer_reference()}
			value={order?.customerReference}
		/>
		<TextField
			field={fields.purchaseNumber}
			label={m.orders_purchase_number()}
			value={order?.purchaseNumber}
		/>
		<UnitsField
			field={fields.equipmentIds}
			units={customerUnits}
			initial={initialUnits}
			disabled={!customerId}
		/>
	</FormSection>

	<FormSection title={m.orders_job_contact()} description={m.orders_contact_hint()}>
		<SelectField
			field={fields.siteId}
			label={m.orders_site()}
			placeholder={customerUnits.find((u) => u.id === chosenUnits[0])?.site.name ??
				m.orders_site_auto()}
			value={order?.siteId ? String(order.siteId) : ""}
			options={options.sites
				.filter((s) => String(s.customerId) === customerId)
				.map((s) => ({ value: String(s.id), label: s.name + " · " + s.city }))}
		/>
		<TextField
			field={fields.contactName}
			label={m.customers_field_contact_name()}
			value={order?.contactName}
		/>
		<TextField
			field={fields.contactPhone}
			type="tel"
			label={m.customers_field_phone()}
			value={order?.contactPhone}
		/>
		<TextField
			field={fields.contactEmail}
			type="email"
			label={m.customers_field_email()}
			value={order?.contactEmail}
		/>
	</FormSection>
	<FormSection title={m.orders_form_planning()} description={m.orders_form_planning_description()}>
		<SelectField
			field={fields.status}
			label={m.orders_field_status()}
			value={order?.status ?? "quote"}
			options={labelOptions("orderStatus", manualOrderStatuses)}
		/>
		<SelectField
			field={fields.engineerId}
			label={m.orders_field_engineer()}
			placeholder={m.common_unassigned()}
			value={order?.engineerId ? String(order.engineerId) : ""}
			options={engineers}
		/>
		<div class="grid grid-cols-2 gap-4">
			<TextField
				field={fields.scheduledFor}
				label={m.orders_field_scheduled_for()}
				type="date"
				value={scheduled?.toPlainDate().toString() ?? ""}
			/>
			<TextField
				field={fields.scheduledTime}
				label={m.orders_field_time()}
				type="time"
				value={scheduled?.toPlainTime().toString({ smallestUnit: "minute" }) ?? ""}
			/>
		</div>
		<AvailabilityWarning
			engineerId={fields.engineerId.value() ?? String(order?.engineerId ?? "")}
			day={fields.scheduledFor.value() ?? scheduled?.toPlainDate().toString()}
			until={lastDay}
		/>
		<div class="grid grid-cols-2 gap-4">
			<TextField
				field={fields.scheduledUntil}
				type="date"
				label={m.orders_until()}
				value={until?.toPlainDate().toString() ?? ""}
			/>
			<TextField
				field={fields.untilTime}
				type="time"
				label={m.orders_end_time()}
				value={until?.toPlainTime().toString({ smallestUnit: "minute" }) ?? ""}
			/>
		</div>
		<TextField
			field={fields.planningRemarks}
			label={m.orders_planning_remarks()}
			value={order?.planningRemarks}
			multiline
		/>
		<TextField
			field={fields.customerRemarks}
			label={m.orders_customer_remarks()}
			value={order?.customerRemarks}
			multiline
		/>
		<NumberField
			field={fields.laborHours}
			label={m.orders_field_labor()}
			value={order?.laborHours ?? 0}
			readonly={hoursFromTime}
			description={hoursFromTime ? m.orders_time_hours_follow() : undefined}
			min={0}
			step={0.25}
		/>
	</FormSection>

	{@render parts?.(fields.modules)}
</RecordForm>
