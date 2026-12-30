<!--
	@component
	A follow-up from this visit: for the job, its only unit, or the unit and point that a checklist or
	a suggestion opens it with (`open()`).
-->
<script lang="ts">
	import type { FollowUpDraft } from "#lib/shells/engineer/extensions.ts";

	import type { getMyOrder } from "../../engineer.remote.ts";
	import FollowUp from "../../follow-up.svelte";

	let { data }: { data: Awaited<ReturnType<typeof getMyOrder>> } = $props();

	const order = $derived(data.order);
	const customer = $derived(order.customer);
	let opened = $state(false);
	let draft = $state.raw<FollowUpDraft>();
	export function open(from?: FollowUpDraft) {
		draft = from;
		opened = true;
	}

	const affected = $derived(
		draft?.unitId
			? order.units.find((unit) => unit.id === draft?.unitId)
			: order.units.length === 1
				? order.units[0]
				: undefined,
	);
</script>

<FollowUp
	bind:open={
		() => opened,
		(value) => {
			opened = value;
			if (!value) draft = undefined;
		}
	}
	customerId={order.customerId}
	siteId={affected?.site.id}
	kind={draft?.unitId || affected ? "unit" : "order"}
	id={draft?.unitId ?? affected?.id ?? order.id}
	sourceOrderId={draft?.unitId || affected ? order.id : undefined}
	pointId={draft?.pointId}
	request={draft?.request}
	description={draft?.description ?? m.orders_follow_from({ number: order.number })}
	context={[
		customer.name,
		affected?.site.name ?? (data.sites.length === 1 ? data.sites[0].name : undefined),
		affected?.serialNumber,
	]
		.filter(Boolean)
		.join(" · ")}
/>
