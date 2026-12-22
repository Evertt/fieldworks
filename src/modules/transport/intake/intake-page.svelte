<!--
	@component
	The AI order intake (Figuur 2): an order email on the left, read by Claude on an explicit click
	("Lees uit met AI"); the draft on the right, every field the email didn't give marked missing
	for the planner to fill in; "Rit aanmaken" makes the trip once the planner has checked it. Below,
	the AI modules still to come, set apart from what works.
-->
<script lang="ts">
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";
	import FileTextIcon from "@lucide/svelte/icons/file-text";
	import SparklesIcon from "@lucide/svelte/icons/sparkles";
	import TruckIcon from "@lucide/svelte/icons/truck";
	import { toast } from "svelte-sonner";

	import { ran } from "#lib/components/form/submitted.ts";
	import { exampleEmail, type OrderDraft } from "#modules/transport/intake.ts";
	import { transportLabels } from "#modules/transport/labels.ts";
	import { palletConditions } from "#modules/transport/model.ts";
	import {
		createTripFromDraft,
		getIntakeCustomers,
		readEmail,
	} from "#modules/transport/transport.remote.ts";
	import TransportHeader from "#modules/transport/ui/transport-header.svelte";

	const customers = $derived(await getIntakeCustomers());

	let email = $state(exampleEmail);
	let reading = $state(false);
	let creating = $state(false);
	let source = $state<"claude" | "rules" | null>(null);
	let draft = $state<OrderDraft | null>(null);
	let customerId = $state<string>("");
	/** The fields the email didn't give, as read: they stay marked once filled in. */
	let missing = $state<Set<string>>(new Set());

	async function read() {
		reading = true;
		try {
			await ran(async () => {
				const result = await readEmail(email);
				draft = { ...result.draft };
				source = result.source;
				customerId = result.customerId ? String(result.customerId) : "";
				missing = new Set(
					Object.entries(result.draft)
						.filter(([key, value]) => value === null && key !== "notes" && key !== "condition")
						.map(([key]) => key),
				);
				if (!result.customerId) missing.add("customer");
			});
		} finally {
			reading = false;
		}
	}

	const complete = $derived(
		!!draft &&
			!!customerId &&
			!!draft.pallets &&
			!!draft.pickupName &&
			!!draft.pickupDate &&
			!!draft.pickupTime &&
			!!draft.deliveryName &&
			!!draft.deliveryDate &&
			!!draft.deliveryTime,
	);

	async function create() {
		if (!draft || !complete) return;
		creating = true;
		let made: { number: string; day: string } | undefined;
		const ok = await ran(async () => {
			made = await createTripFromDraft({
				customerId: Number(customerId),
				reference: draft!.reference,
				pallets: Number(draft!.pallets),
				condition: draft!.condition ?? "dry",
				pickupName: draft!.pickupName!,
				pickupAddress: draft!.pickupAddress,
				pickupDate: draft!.pickupDate!,
				pickupTime: draft!.pickupTime!,
				deliveryName: draft!.deliveryName!,
				deliveryAddress: draft!.deliveryAddress,
				deliveryDate: draft!.deliveryDate!,
				deliveryTime: draft!.deliveryTime!,
				notes: draft!.notes,
				source: source ? "email" : "manual",
			});
		});
		creating = false;
		if (ok && made) {
			toast.success(m.transport_intake_created({ number: made.number }));
			await goto(
				`${resolve("/(app)/(modules)/transport/planning")}?day=${made.day}&trip=${encodeURIComponent(made.number)}`,
			);
		}
	}

	const textFields = [
		["reference", m.transport_intake_reference],
		["pickupName", m.transport_intake_pickup_name],
		["pickupAddress", m.transport_intake_pickup_address],
		["deliveryName", m.transport_intake_delivery_name],
		["deliveryAddress", m.transport_intake_delivery_address],
	] as const;

	const comingModules = [
		[m.transport_intake_next_documents, m.transport_intake_next_documents_text],
		[m.transport_intake_next_invoices, m.transport_intake_next_invoices_text],
		[m.transport_intake_next_planning, m.transport_intake_next_planning_text],
		[m.transport_intake_next_co2, m.transport_intake_next_co2_text],
	] as const;
</script>

{#snippet missingBadge(field: string)}
	{#if missing.has(field)}
		<Badge variant="warning" data-missing={field}>{m.transport_intake_missing()}</Badge>
	{/if}
{/snippet}

<div class="flex flex-col gap-6">
	<TransportHeader
		current="intake"
		title={m.transport_intake_title()}
		description={m.transport_intake_description()}
	/>

	<div class="grid gap-4 lg:grid-cols-2">
		<Card.Root>
			<Card.Header>
				<Card.Title>{m.transport_intake_source_title()}</Card.Title>
				<Card.Description>{m.transport_intake_source_text()}</Card.Description>
			</Card.Header>
			<Card.Content class="flex flex-col gap-3">
				<Label for="order-email" class="sr-only">{m.transport_intake_source_title()}</Label>
				<Textarea
					id="order-email"
					bind:value={email}
					rows={14}
					class="font-mono text-sm"
					data-order-email
				/>
				<div class="flex flex-wrap items-center gap-3">
					<Button variant="outline" disabled>
						<FileTextIcon data-icon="inline-start" />
						{m.transport_intake_pdf()}
					</Button>
					<Button onclick={read} disabled={reading || !email.trim()} data-read-email>
						{#if reading}
							<Spinner data-icon="inline-start" />
						{:else}
							<SparklesIcon data-icon="inline-start" />
						{/if}
						{m.transport_intake_read()}
					</Button>
				</div>
				<p class="text-xs text-muted-foreground">{m.transport_intake_mailbox_later()}</p>
			</Card.Content>
		</Card.Root>

		<Card.Root data-draft>
			<Card.Header>
				<Card.Title>{m.transport_intake_draft_title()}</Card.Title>
				<Card.Description>{m.transport_intake_draft_text()}</Card.Description>
				{#if source}
					<Card.Action>
						<Badge variant={source === "claude" ? "info" : "neutral"} data-source={source}>
							{source === "claude"
								? m.transport_intake_read_by_claude()
								: m.transport_intake_read_by_rules()}
						</Badge>
					</Card.Action>
				{/if}
			</Card.Header>
			<Card.Content>
				{#if !draft}
					<Empty.Root class="border">
						<Empty.Header>
							<Empty.Title>{m.transport_intake_empty()}</Empty.Title>
							<Empty.Description>{m.transport_intake_empty_text()}</Empty.Description>
						</Empty.Header>
					</Empty.Root>
				{:else}
					<div class="grid gap-3 sm:grid-cols-2">
						<div class="flex flex-col gap-1.5 sm:col-span-2">
							<div class="flex items-center gap-2">
								<Label for="draft-customer">{m.transport_intake_customer()}</Label>
								{@render missingBadge("customer")}
							</div>
							<NativeSelect.Root id="draft-customer" bind:value={customerId} class="w-full">
								<option value="">{m.transport_intake_choose_customer()}</option>
								{#each customers as each (each.id)}
									<option value={String(each.id)}>{each.name}</option>
								{/each}
							</NativeSelect.Root>
							{#if draft.customer && !customers.some((each) => each.name === draft?.customer)}
								<span class="text-xs text-muted-foreground">
									{m.transport_intake_email_says({ customer: draft.customer })}
								</span>
							{/if}
						</div>
						<div class="flex flex-col gap-1.5">
							<div class="flex items-center gap-2">
								<Label for="draft-pallets">{m.transport_intake_pallets()}</Label>
								{@render missingBadge("pallets")}
							</div>
							<Input
								id="draft-pallets"
								type="number"
								min="1"
								max="33"
								value={draft.pallets ?? ""}
								oninput={(event) => {
									const value = event.currentTarget.valueAsNumber;
									draft!.pallets = Number.isFinite(value) ? value : null;
								}}
							/>
						</div>
						<div class="flex flex-col gap-1.5">
							<Label for="draft-condition">{m.transport_intake_condition()}</Label>
							<NativeSelect.Root
								id="draft-condition"
								class="w-full"
								value={draft.condition ?? "dry"}
								onchange={(event: Event & { currentTarget: HTMLSelectElement }) =>
									(draft!.condition = event.currentTarget.value as OrderDraft["condition"])}
							>
								{#each palletConditions as condition (condition)}
									<option value={condition}>
										{transportLabels.label("palletCondition", condition)}
									</option>
								{/each}
							</NativeSelect.Root>
						</div>
						{#each textFields as [field, label] (field)}
							<div class="flex flex-col gap-1.5">
								<div class="flex items-center gap-2">
									<Label for="draft-{field}">{label()}</Label>
									{@render missingBadge(field)}
								</div>
								<Input
									id="draft-{field}"
									value={draft[field] ?? ""}
									oninput={(event) => (draft![field] = event.currentTarget.value || null)}
								/>
							</div>
						{/each}
						{#each [["pickupDate", "pickupTime", m.transport_intake_pickup_at], ["deliveryDate", "deliveryTime", m.transport_intake_delivery_at]] as const as [dayField, timeField, label] (dayField)}
							<div class="flex flex-col gap-1.5">
								<div class="flex items-center gap-2">
									<Label for="draft-{dayField}">{label()}</Label>
									{@render missingBadge(dayField)}
									{@render missingBadge(timeField)}
								</div>
								<div class="flex gap-2">
									<Input
										id="draft-{dayField}"
										type="date"
										value={draft[dayField] ?? ""}
										oninput={(event) => (draft![dayField] = event.currentTarget.value || null)}
									/>
									<Input
										aria-label={label()}
										type="time"
										value={draft[timeField] ?? ""}
										oninput={(event) => (draft![timeField] = event.currentTarget.value || null)}
										data-field={timeField}
									/>
								</div>
							</div>
						{/each}
						{#if draft.notes}
							<p class="text-sm text-muted-foreground sm:col-span-2">{draft.notes}</p>
						{/if}
					</div>
					<div class="mt-4 flex flex-wrap items-center justify-between gap-3">
						<p class="text-xs text-muted-foreground">{m.transport_intake_never_filled()}</p>
						<Button onclick={create} disabled={!complete || creating} data-create-trip>
							<TruckIcon data-icon="inline-start" />
							{m.transport_intake_create()}
						</Button>
					</div>
				{/if}
			</Card.Content>
		</Card.Root>
	</div>

	<Card.Root>
		<Card.Header>
			<Card.Title>{m.transport_intake_next_title()}</Card.Title>
		</Card.Header>
		<Card.Content class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
			{#each comingModules as [title, text] (title)}
				<div class="flex flex-col gap-1.5 rounded-md border p-3">
					<div class="flex items-start justify-between gap-2">
						<span class="text-sm font-medium">{title()}</span>
						<Badge variant="neutral">{m.transport_in_development()}</Badge>
					</div>
					<span class="text-xs text-muted-foreground">{text()}</span>
				</div>
			{/each}
		</Card.Content>
	</Card.Root>
</div>
