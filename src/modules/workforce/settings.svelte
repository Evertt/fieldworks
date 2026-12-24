<script lang="ts">
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import NumberField from "#lib/components/form/number-field.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import { currentDay } from "#lib/dates.ts";
	import { formatMinutes } from "#lib/i18n/index.ts";

	import { getSettings, keepContract, keepOption } from "./workforce.remote.ts";
	let year = $state(currentDay().year);
	const data = $derived(await getSettings(year));
	type Option = Awaited<ReturnType<typeof getSettings>>["options"][number];
	refreshOnActivity(() => getSettings(year).refresh(), {
		types: ["engineer", "workforce_option", "workforce_contract"],
	});
</script>

{#snippet editor(leave: boolean, item?: Option)}
	{@const kind = leave ? "leave" : "project"}
	{@const form = keepOption.for(String(item?.id ?? kind))}
	{@const title = item
		? m.workforce_edit()
		: leave
			? m.workforce_new_type()
			: m.workforce_new_project()}
	<FormDialog
		{title}
		{form}
		hidden={{ id: item ? String(item.id) : "", kind }}
		done={m.workforce_saved()}
		reset
	>
		{#snippet trigger(props)}<Button {...props} variant={item ? "outline" : "default"}
				>{title}</Button
			>{/snippet}
		<Field.FieldGroup>
			<TextField field={form.fields.name} label={m.workforce_name()} value={item?.name} />
			{#if leave}
				<CheckboxField
					field={form.fields.paid}
					label={m.workforce_paid()}
					checked={item?.paid ?? true}
				/>
				<CheckboxField
					field={form.fields.approval}
					label={m.workforce_approval()}
					checked={item?.approval ?? true}
				/>
			{/if}
			{#if item}<CheckboxField
					field={form.fields.archived}
					label={m.workforce_archive()}
					checked={!item.active}
				/>{/if}
		</Field.FieldGroup>
	</FormDialog>
{/snippet}
<div class="grid items-start gap-5 lg:grid-cols-2">
	{#each [false, true] as leave}
		<Card.Root
			><Card.Header
				><Card.Title>{leave ? m.workforce_types() : m.workforce_projects()}</Card.Title
				></Card.Header
			>
			<Card.Content class="grid gap-3">
				{#each data.options.filter((o) => o.leave === leave) as item (item.id)}
					<div class="flex items-center justify-between gap-2">
						<div class:line-through={!item.active}>
							{item.name}
							{#if leave}<p class="text-sm text-muted-foreground">
									{item.paid ? m.workforce_paid() : m.workforce_unpaid()}{#if item.approval}
										· {m.workforce_approval()}{/if}
								</p>{/if}
						</div>
						{@render editor(leave, item)}
					</div>
				{/each}
				{@render editor(leave)}
			</Card.Content></Card.Root
		>
	{/each}
</div>
<Card.Root>
	<Card.Header><Card.Title>{m.workforce_contract()}</Card.Title></Card.Header>
	<Card.Content>
		<div class="flex items-center gap-3">
			<Button variant="outline" disabled={year <= 2000} onclick={() => year--}>{year - 1}</Button
			><strong>{year}</strong><Button
				variant="outline"
				disabled={year >= 2100}
				onclick={() => year++}>{year + 1}</Button
			>
		</div>
		{#each data.workers as worker (worker.id + "-" + year)}
			{@const form = keepContract.for(worker.id + "-" + year)}
			<div class="flex flex-wrap items-center gap-3 border-b py-3">
				<strong class="mr-auto">{worker.name}</strong>
				<p class="text-sm">
					{m.workforce_weekly()} · {formatMinutes(worker.weekly)} · {m.workforce_allowance()} · {formatMinutes(
						worker.allowance,
					)}
				</p>
				<FormDialog
					{form}
					title={worker.name + " · " + year}
					hidden={{ engineerId: String(worker.id), year: String(year) }}
					done={m.workforce_saved()}
				>
					{#snippet trigger(props)}<Button {...props} variant="outline">{m.workforce_edit()}</Button
						>{/snippet}
					<Field.FieldGroup>
						<NumberField
							field={form.fields.weekly}
							label={m.workforce_weekly()}
							value={worker.weekly / 60}
							min={1}
							max={168}
						/>
						<NumberField
							field={form.fields.allowance}
							label={m.workforce_allowance()}
							value={worker.allowance / 60}
							min={0}
						/>
					</Field.FieldGroup>
				</FormDialog>
			</div>
		{/each}
	</Card.Content>
</Card.Root>
