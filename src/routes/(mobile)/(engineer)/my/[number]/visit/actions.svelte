<!-- The next step of a visit, at the foot of the screen in the app. -->
<script lang="ts">
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import PlayIcon from "@lucide/svelte/icons/play";
	import TruckIcon from "@lucide/svelte/icons/truck";
	import { toast } from "svelte-sonner";

	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";
	import type { fieldActions } from "#lib/orders/index.ts";
	import FootAction from "#lib/shells/foot-action.svelte";

	import { setOut, startWork } from "../../engineer.remote.ts";
	import { getTravel } from "../../travel-assistance.svelte.ts";

	let {
		orderId,
		actions,
		completeHref,
		snapshots,
	}: {
		orderId: number;
		actions: ReturnType<typeof fieldActions>;
		completeHref: string;
		/** Whether setting out and starting may each take a travel location. */
		snapshots: boolean;
	} = $props();

	const travel = getTravel();
</script>

<FootAction>
	<!-- The customer sees when the engineer sets out. A scheduled job can also start at once. -->
	{#if actions.depart}
		<form
			{...setOut.enhance(async ({ submit }) => {
				const finish = travel.begin(orderId, "depart", snapshots);
				const accepted = await submitted(submit);
				finish?.(accepted);
				if (accepted) toast.success(m.portal_on_my_way_sent());
			})}
		>
			<input {...setOut.fields.id.as("hidden", String(orderId))} />
			<SubmitButton
				size="lg"
				class="h-12 w-full text-base"
				icon={TruckIcon}
				pending={setOut.pending}
				data-set-out
			>
				{m.portal_on_my_way()}
			</SubmitButton>
			<Field.FieldError errors={setOut.fields.allIssues()} class="mt-2" />
		</form>
	{/if}

	<!-- Under way: completing it is at the end of a long page. -->
	{#if actions.work}
		<Button
			href={completeHref}
			size="lg"
			class="h-auto min-h-12 w-full text-base whitespace-normal"
		>
			<CircleCheckIcon data-icon="inline-start" />
			{m.portal_to_complete()}
		</Button>
	{/if}

	{#if actions.start}
		<form
			{...startWork.enhance(async ({ submit }) => {
				const finish = travel.begin(orderId, "start", snapshots);
				const accepted = await submitted(submit);
				finish?.(accepted);
				if (accepted) toast.success(m.portal_job_started());
			})}
		>
			<input {...startWork.fields.id.as("hidden", String(orderId))} />
			<SubmitButton
				size="lg"
				variant={actions.depart ? "outline" : "default"}
				class="h-12 w-full text-base"
				icon={PlayIcon}
				pending={startWork.pending}
			>
				{m.portal_start_job()}
			</SubmitButton>
			<Field.FieldError errors={startWork.fields.allIssues()} class="mt-2" />
		</form>
	{/if}
</FootAction>
