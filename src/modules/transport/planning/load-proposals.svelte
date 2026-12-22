<!--
	@component
	The AI load planning ("AI stelt voor, de planner beslist"): "Maak laadvoorstellen" asks for a
	driver and vehicle per trip without one. Fixed code makes each proposal and the hard rules check
	it (capacity, overlap, certificate); each shows the checks it passed and the drivers the rules
	passed over, and the planner approves each one on its own (checked again on the server, logged).
-->
<script lang="ts">
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import CircleXIcon from "@lucide/svelte/icons/circle-x";
	import SparklesIcon from "@lucide/svelte/icons/sparkles";
	import { toast } from "svelte-sonner";

	import { ran } from "#lib/components/form/submitted.ts";
	import { formatTime } from "#lib/i18n/format.ts";
	import {
		approveTripProposal,
		getPlanning,
		getProposals,
	} from "#modules/transport/transport.remote.ts";

	let { day, hasOpen }: { day: string; hasOpen: boolean } = $props();

	let asked = $state(false);
	let approving = $state<number | null>(null);
	const proposals = $derived(asked ? await getProposals(day) : null);

	async function approve(proposal: {
		tripId: number;
		driverId: number;
		vehicleId: number;
		number: string;
	}) {
		approving = proposal.tripId;
		const ok = await ran(
			approveTripProposal({
				tripId: proposal.tripId,
				driverId: proposal.driverId,
				vehicleId: proposal.vehicleId,
			}),
		);
		approving = null;
		if (ok) {
			toast.success(m.transport_proposal_approved({ trip: proposal.number }));
			await Promise.all([getProposals(day).refresh(), getPlanning(day).refresh()]);
		}
	}
</script>

<Card.Root data-load-planning>
	<Card.Header>
		<Card.Title class="flex items-center gap-2">
			<SparklesIcon class="size-4 text-primary" />
			{m.transport_proposals_title()}
		</Card.Title>
		<Card.Description>{m.transport_proposals_text()}</Card.Description>
		<Card.Action>
			<Button
				onclick={async () => {
					if (asked) await getProposals(day).refresh();
					asked = true;
				}}
				disabled={!hasOpen && !asked}
				data-make-proposals
			>
				<SparklesIcon data-icon="inline-start" />
				{m.transport_proposals_make()}
			</Button>
		</Card.Action>
	</Card.Header>
	{#if proposals}
		<Card.Content class="flex flex-col gap-3">
			{#if !proposals.proposals.length && !proposals.unplannable.length}
				<p class="text-sm text-muted-foreground">{m.transport_proposals_none()}</p>
			{/if}
			{#each proposals.proposals as proposal (proposal.tripId)}
				<div
					class="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-start sm:justify-between"
					data-proposal={proposal.number}
				>
					<div class="flex flex-col gap-1.5 text-sm">
						<span class="font-medium">
							<span class="font-mono">{proposal.number}</span> · {proposal.customer} ·
							{formatTime(proposal.startsAt)}–{formatTime(proposal.endsAt)}
						</span>
						<span>
							{m.transport_proposal_assign({ driver: proposal.driver, vehicle: proposal.vehicle })}
						</span>
						<ul class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-success">
							{#each proposal.checks as check (check)}
								<li class="flex items-center gap-1"><CircleCheckIcon class="size-3.5" />{check}</li>
							{/each}
						</ul>
						{#each proposal.passedOver as passed (passed.driver)}
							<span class="flex items-center gap-1 text-xs text-muted-foreground">
								<CircleXIcon class="size-3.5 text-destructive" />
								{m.transport_proposal_passed_over({ driver: passed.driver, reason: passed.text })}
							</span>
						{/each}
					</div>
					<Button
						variant="secondary"
						onclick={() => approve(proposal)}
						disabled={approving !== null}
						data-approve={proposal.number}
					>
						{m.transport_proposal_approve()}
					</Button>
				</div>
			{/each}
			{#each proposals.unplannable as open (open.tripId)}
				<div class="flex flex-col gap-1 rounded-md border border-destructive/30 p-3 text-sm">
					<span class="font-medium">{m.transport_proposal_unplannable({ trip: open.number })}</span>
					{#each open.reasons as reason (reason.driver)}
						<span class="text-xs text-muted-foreground">{reason.driver}: {reason.text}</span>
					{/each}
				</div>
			{/each}
			<p class="text-xs text-muted-foreground">{m.transport_proposals_footnote()}</p>
		</Card.Content>
	{/if}
</Card.Root>
