<!--
	@component
	The second step of a new order on a phone: what kind of work it is, how urgent, and when it's
	planned. Without a day it's planned later; with one, its times and last day are asked too.
-->
<script lang="ts">
	import FilterChips from "#lib/components/filter-chips.svelte";
	import FormField from "#lib/components/form/form-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { currentDay } from "#lib/dates.ts";
	import { labelOptions } from "#lib/i18n/index.ts";
	import { orderPriorities, type OrderPriority, type OrderType } from "#lib/models.ts";
	import { isOneOf } from "#lib/one-of.ts";

	import type { createOrder } from "../order.remote.ts";

	let {
		fields,
		types,
		type,
		priority,
		day,
		lastDay,
		planOn,
		lastOn,
	}: {
		fields: Pick<
			(typeof createOrder)["fields"],
			| "type"
			| "priority"
			| "scheduledFor"
			| "scheduledTime"
			| "scheduledUntil"
			| "untilTime"
			| "customerReference"
		>;
		/** The types of work the tenant offers. */
		types: readonly OrderType[];
		type: OrderType | undefined;
		priority: OrderPriority;
		/** The day it's planned on, or none (""). */
		day: string;
		/** Its last day: the first, until another is chosen. */
		lastDay: string;
		/** Plans it on a day, or later (""). */
		planOn: (day: string) => void;
		lastOn: (day: string) => void;
	} = $props();

	const today = currentDay();
	const days = [
		{ value: "", label: m.orders_steps_later() },
		{ value: today.toString(), label: m.orders_steps_today() },
		{ value: today.add({ days: 1 }).toString(), label: m.orders_steps_tomorrow() },
	];
</script>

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
