<!--
	@component
	The last step of a new order on a phone: what may go with it. Who does it, photos, remarks, the
	hours, and the modules' parts.
-->
<script lang="ts">
	import type { Snippet } from "svelte";

	import NumberField from "#lib/components/form/number-field.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { isDay } from "#lib/dates.ts";
	import { AvailabilityWarning } from "#lib/engineers/components.ts";
	import type { FormPartsFields } from "#lib/extensions/form-parts.ts";

	import type { createOrder } from "../order.remote.ts";
	import PhotoPicker from "../ui/photo-picker.svelte";
	import type { orderAnswers } from "./order-answers.ts";

	let {
		fields,
		engineers,
		day,
		lastDay,
		shrinking = $bindable(),
		parts,
	}: {
		fields: (typeof createOrder)["fields"];
		engineers: ReturnType<typeof orderAnswers>["engineers"];
		/** The day it's planned on, or none (""), and its last. */
		day: string;
		lastDay: string;
		/** Whether the photos are still being made smaller. */
		shrinking: boolean;
		parts?: Snippet<[FormPartsFields<"orders.form">]>;
	} = $props();
</script>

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
