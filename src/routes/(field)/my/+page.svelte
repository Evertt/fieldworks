<script lang="ts">
	import { resolve } from "$app/paths";
	import CalendarCheckIcon from "@lucide/svelte/icons/calendar-check";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import FilePenIcon from "@lucide/svelte/icons/file-pen";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import { currentDay } from "#lib/dates.ts";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { formatDate, formatNumber, formatTime } from "#lib/i18n/index.ts";
	import { dayOfJob } from "#lib/orders/index.ts";
	import { home } from "#lib/portal/extensions.ts";

	import WorkCard from "../../work-card.svelte";
	import { getMyWork } from "./portal.remote.ts";
	import { groupByDay, plannedTime } from "./work.ts";

	const work = $derived(await getMyWork());
	const days = $derived(groupByDay(work.open));
	const recent = $derived(
		work.recent.filter((order) => !work.corrections?.some((job) => job.id === order.id)),
	);

	// Live: the office assigning, rescheduling or cancelling an order shows without a reload, also
	// one taken off the engineer (the feed tells them once).
	refreshOnActivity(() => getMyWork().refresh(), { types: ["order", "customer"] });
</script>

<svelte:head>
	<title>{m.portal_title()}</title>
</svelte:head>

<h1 class="text-2xl font-semibold tracking-tight">{m.portal_title()}</h1>

<ExtensionSlot point={home} props={{}} />
{#if work.corrections?.length}
	<section class="rounded-xl border bg-card px-4" data-open-corrections>
		<h2 class="flex items-center gap-2 pt-4 text-sm font-medium text-primary">
			<FilePenIcon class="size-5 shrink-0" />{m.portal_correction_wait()}
		</h2>
		<ul class="divide-y">
			{#each work.corrections as job (job.id)}
				<li>
					<a
						class="flex min-h-14 items-center justify-between gap-3 py-3 active:bg-muted"
						href={resolve("/(field)/my/[number]", { number: job.number })}
					>
						<span class="flex min-w-0 flex-col wrap-anywhere"
							><span class="font-medium">{job.customer}</span><span
								class="text-sm text-muted-foreground">{job.number}</span
							></span
						>
						<ChevronRightIcon class="size-5 shrink-0 text-muted-foreground" />
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#each days as group (group.day?.toString() ?? group.label)}
	<!-- Only today: a job of several days is under the later ones as well. -->
	{@const next = group.day?.equals(currentDay())
		? group.orders.find((order) => order.id === work.next?.id)
		: undefined}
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
				href={resolve("/(field)/my/[number]", { number: order.number })}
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

{#if recent.length}
	<section class="flex flex-col gap-3" aria-label={m.portal_recent()}>
		<h2 class="text-sm font-medium text-muted-foreground">{m.portal_recent()}</h2>
		{#each recent as order (order.id)}
			<WorkCard
				{order}
				href={resolve("/(field)/my/[number]", { number: order.number })}
				when={order.completedAt && formatDate(order.completedAt)}
			/>
		{/each}
	</section>
{/if}
