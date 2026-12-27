<!-- Already translated, scoped public facts. No links to internal records. -->
<script lang="ts">
	import { resolve } from "$app/paths";

	import { formatNumber } from "#lib/i18n/index.ts";

	import type { VisitCopy, VisitDocument } from "../visit-document.ts";

	let {
		document: record,
		copy,
		showPhotos = false,
	}: { document: VisitDocument; copy?: VisitCopy; showPhotos?: boolean } = $props();
</script>

<article
	lang={record.language}
	class="flex flex-col gap-5 text-left text-sm wrap-anywhere"
	data-visit-document
>
	<header class="flex flex-col gap-1">
		<p class="text-sm font-medium text-muted-foreground">{record.organization} · {record.number}</p>
		<h2 class="text-2xl leading-tight font-bold tracking-tight">{record.title}</h2>
	</header>
	{#each record.amendment ? [record.amendment, ...record.sections] : record.sections as section (section)}
		<section
			class={section === record.amendment
				? "flex flex-col gap-2 rounded-xl bg-primary/10 p-4"
				: "flex flex-col gap-1.5 border-t pt-4"}
		>
			<h3 class="text-base leading-snug font-semibold">{section.heading}</h3>
			{#if section.detail}<p
					class={section === record.amendment ? "whitespace-pre-line" : "text-muted-foreground"}
				>
					{section.detail}
				</p>{/if}
			{#each section.lines as line (line)}
				<div class="flex break-inside-avoid flex-col gap-1 py-1">
					<div class="flex flex-wrap justify-between gap-x-3 gap-y-1">
						<span
							class={[
								"min-w-0 flex-1 basis-32 whitespace-pre-line",
								section === record.amendment && "font-semibold",
							]}>{line.text}</span
						>
						{#if line.value}<span class="font-medium tabular-nums">{line.value}</span>{/if}
					</div>
					{#if line.remark}<p
							class={section === record.amendment
								? "leading-relaxed whitespace-pre-line text-foreground"
								: "whitespace-pre-line text-muted-foreground"}
						>
							{line.remark}
						</p>{/if}
				</div>
			{/each}
			{#if section.closing}<p class="whitespace-pre-line">{section.closing}</p>{/if}
		</section>
	{/each}
	{#if showPhotos && record.photos.length}
		<div class="grid grid-cols-2 gap-3">
			{#each record.photos as photo, index (photo)}
				<figure>
					<img
						src={resolve("/photos/[id]", { id: String(photo) })}
						alt={m.orders_photo_alt({ number: formatNumber(index + 1) })}
						class="aspect-square w-full rounded-lg bg-muted object-contain"
					/>
					<figcaption class="mt-1 text-xs">
						{m.orders_photo_alt({ number: formatNumber(index + 1) })}
					</figcaption>
				</figure>
			{/each}
		</div>
	{/if}
	{#if copy}
		<section class="flex break-inside-avoid flex-col gap-2 border-t pt-4" data-signed-copy>
			<h3 class="text-base font-semibold">{record.signatures}</h3>
			{#if copy.signature}<p>{record.scope}</p>{/if}
			<p class="text-sm text-muted-foreground">{copy.accepted}</p>
			{#each [{ who: record.client, name: copy.signerName, ink: copy.signature }, { who: record.engineer, name: copy.engineerName, ink: copy.engineerSignature }] as signer (signer.who)}
				{#if signer.ink || signer.who === record.client}<p class="mt-2 font-semibold">
						{signer.who}
					</p>
					{#if signer.ink}<img
							src={signer.ink}
							alt={signer.who}
							class="h-24 max-w-full rounded-lg bg-white object-contain"
						/>{/if}
					<p>{signer.name ?? copy.unsignedReason}</p>{/if}
			{/each}
		</section>
	{/if}
</article>
