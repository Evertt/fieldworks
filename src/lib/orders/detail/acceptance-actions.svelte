<!--
	@component
	The planner's choice on a report that awaits acceptance, for the top of the order's page: accept it
	(as a quote, or planned at once with an engineer, a day and a time) or reject it with a reason,
	which the customer reads. `propose()` opens the acceptance dialog filled in with the assistant's
	proposal (`<AcceptanceCard>`).
-->
<script lang="ts" module>
	/** When and by whom the assistant proposes to have it done. */
	export interface ProposedVisit {
		engineerId: number;
		day: string;
		time: string;
	}
</script>

<script lang="ts">
	import CheckIcon from "@lucide/svelte/icons/check";
	import XIcon from "@lucide/svelte/icons/x";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { AvailabilityWarning } from "#lib/engineers/components.ts";

	import {
		acceptReportedOrder,
		getAcceptanceOptions,
		rejectReportedOrder,
	} from "./acceptance.remote.ts";

	let { order }: { order: { id: number; number: string } } = $props();

	let accepting = $state(false);
	let rejecting = $state(false);

	// Whom it can be planned for when it's accepted.
	const options = $derived(await getAcceptanceOptions());

	const accept = $derived(acceptReportedOrder.for(String(order.id)));
	const reject = $derived(rejectReportedOrder.for(String(order.id)));

	/** Opens the acceptance dialog, filled in with `visit`. */
	export function propose({ engineerId, day, time }: ProposedVisit) {
		accept.fields.engineerId.set(String(engineerId));
		accept.fields.day.set(day);
		accept.fields.time.set(time);
		accepting = true;
	}
</script>

<Button variant="outline" onclick={() => (rejecting = true)}>
	<XIcon data-icon="inline-start" />
	{m.orders_reject()}
</Button>
<Button onclick={() => (accepting = true)}>
	<CheckIcon data-icon="inline-start" />
	{m.orders_accept()}
</Button>

<FormDialog
	form={accept}
	title={m.orders_accept_title({ number: order.number })}
	description={m.orders_accept_description()}
	submitLabel={m.orders_accept()}
	submitIcon={CheckIcon}
	hidden={{ id: String(order.id) }}
	done={m.orders_accepted({ number: order.number })}
	bind:open={accepting}
>
	<div class="flex flex-col gap-4">
		<SelectField
			field={accept.fields.engineerId}
			label={m.orders_accept_engineer()}
			placeholder={m.orders_accept_no_engineer()}
			options={options.engineers.map((each) => ({
				value: String(each.id),
				label: each.name,
			}))}
		/>
		<div class="grid gap-4 sm:grid-cols-2">
			<TextField field={accept.fields.day} label={m.orders_accept_day()} type="date" />
			<TextField field={accept.fields.time} label={m.orders_accept_time()} type="time" />
		</div>
		<AvailabilityWarning
			engineerId={accept.fields.engineerId.value()}
			day={accept.fields.day.value()}
		/>
	</div>
</FormDialog>

<FormDialog
	form={reject}
	title={m.orders_reject_title({ number: order.number })}
	description={m.orders_reject_description()}
	submitLabel={m.orders_reject()}
	submitIcon={XIcon}
	destructive
	hidden={{ id: String(order.id) }}
	done={m.orders_rejected({ number: order.number })}
	bind:open={rejecting}
>
	<TextField field={reject.fields.reason} label={m.orders_reject_reason()} multiline />
</FormDialog>
