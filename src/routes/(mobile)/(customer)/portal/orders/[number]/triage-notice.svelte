<!--
	@component
	What the dispatch assistant made of the contact's report awaiting acceptance: received, the
	urgency it rates it at and by when someone responds, and, when it's dangerous, that they'll be
	phoned. Only those three (`getPortalTriage`); the planner still decides. Nothing for an order the
	assistant has no word on. Load it in an `ErrorBoundary` with a `pending` snippet: the model may
	take a few seconds, and the page shouldn't wait for it.
-->
<script lang="ts">
	import PhoneIcon from "@lucide/svelte/icons/phone";
	import SparklesIcon from "@lucide/svelte/icons/sparkles";

	import Callout from "#lib/components/callout.svelte";
	import { formatDateTime } from "#lib/i18n/index.ts";

	import { getPortalTriage } from "../../customer.remote.ts";
	import { portalPriority } from "../../urgency.ts";

	let { number }: { number: string } = $props();

	const triage = $derived(await getPortalTriage(number));
</script>

{#if triage}
	<Callout
		tone={triage.callNow ? "warning" : "brand"}
		icon={SparklesIcon}
		title={m.client_triage_title()}
		role="status"
		data-portal-triage={triage.priority}
	>
		<p class="text-muted-foreground">
			{m.client_triage_estimate({
				priority: portalPriority(triage.priority).toLocaleLowerCase(),
				time: formatDateTime(triage.respondBefore),
			})}
		</p>
		{#if triage.callNow}
			<p class="mt-2 flex items-center gap-1.5 font-medium" data-portal-triage-call>
				<PhoneIcon class="size-4 shrink-0" aria-hidden="true" />
				{m.client_triage_call_now()}
			</p>
		{/if}
	</Callout>
{/if}
