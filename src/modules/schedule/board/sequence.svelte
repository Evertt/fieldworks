<script lang="ts">
	import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
	import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";

	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { formatLongDay, formatNumber, formatTime } from "#lib/i18n/index.ts";

	import { arrangeVisits } from "../schedule.remote.ts";
	import type { ScheduleOrder } from "./board.ts";
	let {
		orders,
		engineerId,
		name,
		day,
	}: { orders: ScheduleOrder[]; engineerId: number; name: string; day: Temporal.PlainDate } =
		$props();
	const form = $derived(arrangeVisits.for(engineerId + "-" + day.toString()));
	let open = $state(false);
	let initial = $state<ScheduleOrder[]>([]);
	let sorted = $state<ScheduleOrder[] | null>(null);
	const list = $derived(sorted ?? []);
	function move(i: number, by: number) {
		const next = [...list];
		next.splice(i + by, 0, ...next.splice(i, 1));
		sorted = next;
	}
</script>

<FormDialog
	bind:open={
		() => open,
		(value) => {
			if (value) {
				initial = orders;
				sorted = orders;
			}
			open = value;
		}
	}
	{form}
	title={m.schedule_arrange() + " · " + name}
	description={formatLongDay(day) + " · " + m.schedule_keep_times()}
	hidden={{ engineerId: String(engineerId), day: day.toString() }}
	done={m.schedule_arranged()}
	reset
	class="max-h-[90dvh] overflow-y-auto"
>
	{#snippet trigger(props)}<Button {...props} variant="outline" size="sm" class="w-full min-w-0"
			>{m.schedule_arrange()}</Button
		>{/snippet}
	{#each list as job, i (job.id)}
		<input {...form.fields.stops[i].before.as("hidden", String(initial[i].id))} />
		<input {...form.fields.stops[i].after.as("hidden", String(job.id))} />
		<div class="flex items-center gap-2 border-b py-2 text-sm">
			<Badge>{formatNumber(i + 1)}</Badge>
			<div class="min-w-0 flex-1">
				<p class="font-medium">{job.customer.name}</p>
				<p class="text-muted-foreground">
					{job.number} · {job.scheduledFor && formatTime(job.scheduledFor)}
				</p>
			</div>
			<Button
				type="button"
				size="icon"
				variant="outline"
				aria-label={m.schedule_earlier({ number: job.number })}
				disabled={!i}
				onclick={() => move(i, -1)}><ArrowUpIcon /></Button
			>
			<Button
				type="button"
				size="icon"
				variant="outline"
				aria-label={m.schedule_later({ number: job.number })}
				disabled={i === list.length - 1}
				onclick={() => move(i, 1)}><ArrowDownIcon /></Button
			>
		</div>
	{/each}
</FormDialog>
