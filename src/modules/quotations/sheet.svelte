<script lang="ts">
	import { tick, type Snippet } from "svelte";

	import { Letterhead } from "#lib/company/components.ts";
	import PrintSheet from "#lib/components/print-sheet.svelte";
	import {
		formatDate,
		formatDateTime,
		formatCents,
		formatNumber,
		formatPercent,
	} from "#lib/i18n/index.ts";

	import { amounts, totals } from "./model.ts";
	import type { getMyQuotations } from "./quotations.remote.ts";
	let {
		offer,
		children,
	}: { offer: Awaited<ReturnType<typeof getMyQuotations>>[number]; children?: Snippet } = $props();
	const labels = {
		draft: m.quotations_draft,
		sent: m.quotations_sent,
		accepted: m.quotations_accepted,
		rejected: m.quotations_rejected,
		replaced: m.quotations_replaced,
	};
	const kinds = {
		material: m.quotations_material,
		text: m.quotations_text,
		labour: m.quotations_labour,
	};
	const sum = $derived(totals(offer.lines, offer.discount, offer.selected));
	const percent = (n: number) => formatPercent(n, { basis: "percent" });
	let printing = $state(false);
	async function print() {
		printing = true;
		await tick();
		window.print();
		printing = false;
	}
</script>

<article
	id={"offer-" + offer.id}
	data-offer={offer.number}
	class={["min-w-0 scroll-mt-24", !printing && "print:hidden"]}
>
	<PrintSheet class="flex flex-col gap-5 p-4 sm:p-6">
		<header class="flex flex-wrap items-start justify-between gap-3">
			<div>
				<p class="text-sm text-muted-foreground">{offer.company} · {m.quotations_offer()}</p>
				<Letterhead />
				<h2 class="text-xl font-semibold">
					{offer.number} · {m.quotations_revision({ n: formatNumber(offer.version) })}
				</h2>
			</div>
			<Badge variant={offer.state === "accepted" ? "success" : "secondary"}
				>{offer.expired && offer.state === "sent"
					? m.quotations_expired()
					: labels[offer.state]()}</Badge
			>
		</header>
		<div>
			<p class="font-medium">{offer.recipient}</p>
			<p class="text-sm text-muted-foreground">
				{m.quotations_expires()} · {formatDate(offer.expires)}
			</p>
			<h3 class="mt-4 text-lg font-semibold wrap-anywhere">{offer.title}</h3>
		</div>
		<div class="divide-y border-y">
			{#each offer.lines as line, i (i)}
				{@const included = !line.optional || offer.selected.includes(i)}
				<div class="flex break-inside-avoid justify-between gap-3 py-3">
					<div class="min-w-0">
						<p class="text-xs text-muted-foreground">
							{kinds[line.kind]()}
							{#if line.optional}· {included
									? m.quotations_included()
									: offer.state === "accepted"
										? m.quotations_exclude()
										: m.quotations_optional()}{/if}
						</p>
						<p class="font-medium wrap-anywhere">{line.description}</p>
						<p class="text-sm text-muted-foreground">
							{formatNumber(line.quantity)} × {formatCents(line.unitPrice)} · {percent(line.vat)}
							{m.quotations_tax()}
						</p>
					</div>
					<span class={["tabular-nums", !included && "text-muted-foreground"]}
						>{formatCents(amounts(line, offer.discount).net)}</span
					>
				</div>
			{/each}
		</div>
		<dl
			class="ms-auto grid w-full max-w-sm break-inside-avoid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm tabular-nums"
		>
			{#if offer.discount}<dt>{m.quotations_adjust()}</dt>
				<dd class="text-right">{percent(offer.discount)}</dd>{/if}
			<dt>{m.quotations_net()}</dt>
			<dd class="text-right">{formatCents(sum.net)}</dd>
			<dt>{m.quotations_tax()}</dt>
			<dd class="text-right">{formatCents(sum.vat)}</dd>
			<dt class="font-semibold">{m.quotations_total()}</dt>
			<dd class="text-right font-semibold">{formatCents(sum.total)}</dd>
		</dl>
		{#if offer.signature && offer.signer && offer.decidedAt}
			<div class="break-inside-avoid">
				<p>{offer.signer} · {formatDateTime(offer.decidedAt)}</p>
				<img
					src={offer.signature}
					alt={m.portal_signature()}
					class="max-h-24 max-w-full rounded-md border bg-white"
				/>
			</div>
		{/if}
		<div class="flex flex-wrap gap-2 print:hidden">
			{@render children?.()}
			{#if children && !__MOBILE_BACKEND__}<Button variant="outline" onclick={print}
					>{m.quotations_print()}</Button
				>{/if}
		</div>
	</PrintSheet>
</article>
