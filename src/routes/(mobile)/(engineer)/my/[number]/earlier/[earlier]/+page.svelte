<!--
	An earlier order for the customer the engineer works for now, theirs or a colleague's: what was
	asked, on which units, who did it, what they wrote and what they used. Only to read.
-->
<script lang="ts">
	import { resolve } from "$app/paths";

	import DetailItem from "#lib/components/detail-item.svelte";
	import { formatDate } from "#lib/i18n/index.ts";
	import {
		JobCard,
		NotesList,
		OrderBadges,
		WorkOrderPart,
		WorkPerformed,
	} from "#lib/orders/components.ts";
	import AppBar from "#lib/shells/app-bar.svelte";

	import { getEarlierOrder } from "../../../earlier.remote.ts";
	import { getMyOrder } from "../../../engineer.remote.ts";
	import { followOrder } from "../../follow-order.ts";
	import type { PageProps } from "./$types";

	let { params }: PageProps = $props();

	const [mine, { order, workers, notes, parts, workPerformed }] = $derived(
		await Promise.all([
			getMyOrder(params.number),
			getEarlierOrder({ number: params.number, earlier: params.earlier }),
		]),
	);

	// Of another customer once the office changes that, or no longer theirs to read.
	followOrder(
		() => mine.order,
		() => void getEarlierOrder({ number: params.number, earlier: params.earlier }).refresh(),
	);
</script>

<svelte:head>
	<title>{order.number} · {m.portal_earlier()}</title>
</svelte:head>

<AppBar
	back={{
		href: resolve("/(mobile)/(engineer)/my/[number]/earlier", { number: params.number }),
		label: m.portal_earlier(),
	}}
	subtitle={m.portal_earlier()}
	title={order.number}
/>
<OrderBadges {order} />

<Card.Root>
	<Card.Content>
		<dl class="grid grid-cols-2 gap-4">
			<DetailItem label={m.portal_earlier_done_on()} value={formatDate(order.doneAt)} />
			<DetailItem label={m.portal_earlier_done_by()} value={workers.join(", ")} />
		</dl>
	</Card.Content>
</Card.Root>

<JobCard
	{order}
	href={(unit) =>
		resolve("/(mobile)/(engineer)/my/equipment/[serial]", { serial: unit.serialNumber })}
/>

{#if workPerformed}
	<Card.Root><Card.Content><WorkPerformed text={workPerformed} /></Card.Content></Card.Root>
{/if}

<Card.Root>
	<Card.Header>
		<Card.Title>{m.portal_notes()}</Card.Title>
	</Card.Header>
	<Card.Content>
		<NotesList {notes} empty={m.portal_earlier_no_notes()} />
	</Card.Content>
</Card.Root>

{#each parts as part, i (i)}
	<WorkOrderPart {part} />
{/each}
