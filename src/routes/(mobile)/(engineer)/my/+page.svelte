<script lang="ts">
	import { resolve } from "$app/paths";
	import CalendarCheckIcon from "@lucide/svelte/icons/calendar-check";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import { currentDay } from "#lib/dates.ts";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { formatDate, formatNumber, formatTime } from "#lib/i18n/index.ts";
	import { WorkCard } from "#lib/orders/components.ts";
	import { dayOfJob } from "#lib/orders/index.ts";
	import AppBar from "#lib/shells/app-bar.svelte";
	import { home } from "#lib/shells/engineer/extensions.ts";

	import { getMyWork } from "./engineer.remote.ts";
	import { groupByDay, plannedTime } from "./work.ts";

	const work = $derived(await getMyWork());
	const days = $derived(groupByDay(work.open));

	// Live: the office assigning, rescheduling or cancelling an order shows without a reload, also
	// one taken off the engineer (the feed tells them once).
	refreshOnActivity(() => getMyWork().refresh(), { types: ["order", "customer"] });
</script>

<svelte:head>
	<title>{m.portal_title()}</title>
</svelte:head>

<AppBar title={m.portal_title()} />

<ExtensionSlot point={home} props={{}} />

{#each days as group (group.day?.toString() ?? group.label)}
	<!-- Only today: a job of several days is under the later ones as well. -->
	{const next = $derived(
		group.day?.equals(currentDay())
			? group.orders.find((order) => order.id === work.next?.id)
			: undefined,
	)}
	<section class="flex flex-col gap-3" aria-label={group.label}>
		<h2 class="text-sm font-medium text-muted-foreground">
			{group.label}
			<span class="tabular-nums">· {formatNumber(group.orders.length)}</span>
		</h2>
		{#if work.next?.url && next}
			<Button
				href={work.next.url}
				target="_blank"
				rel="noopener"
				variant="outline"
				size="lg"
				class="h-auto min-h-12 whitespace-normal"
			>
				<span class="text-center text-balance wrap-anywhere">
					{m.portal_navigate_next({ name: next.customer.name })}
				</span>
			</Button>
		{/if}
		{#each group.orders as order, i (order.id)}
			<WorkCard
				{order}
				href={resolve("/(mobile)/(engineer)/my/[number]", { number: order.number })}
				when={order.scheduledFor &&
					// (In the app the time stands in a narrow column.)
					(!__MOBILE_BACKEND__ && group.day && group.orders.length > 1
						? m.portal_stop({ position: formatNumber(i + 1) }) + " · "
						: "") +
						(group.day
							? [formatTime(order.scheduledFor), dayOfJob(order, group.day)]
									.filter(Boolean)
									.join(" · ")
							: plannedTime(order.scheduledFor))}
			/>
		{/each}
	</section>
{:else}
	<Empty.Root class="border">
		<Empty.Header>
			<Empty.Media variant="icon"><CalendarCheckIcon /></Empty.Media>
			<Empty.Title>{m.portal_nothing_planned()}</Empty.Title>
			<Empty.Description>{m.portal_nothing_planned_description()}</Empty.Description>
		</Empty.Header>
	</Empty.Root>
{/each}

{#if work.recent.length}
	<section class="flex flex-col gap-3" aria-label={m.portal_recent()}>
		<h2 class="text-sm font-medium text-muted-foreground">{m.portal_recent()}</h2>
		{#each work.recent as order (order.id)}
			<WorkCard
				{order}
				href={resolve("/(mobile)/(engineer)/my/[number]", { number: order.number })}
				when={order.completedAt && formatDate(order.completedAt)}
			/>
		{/each}
	</section>
{/if}
