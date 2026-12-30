<!-- Completion points to exactly what still needs work. The module owns the focus target. -->
<script lang="ts">
	import { goto } from "$app/navigation";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
	import { tick } from "svelte";

	import type {
		provideVisitProgress,
		VisitSection,
	} from "#lib/shells/engineer/visit-progress.svelte.ts";

	let {
		progress,
		href,
	}: {
		progress: ReturnType<typeof provideVisitProgress>;
		href?: string;
	} = $props();
	const done = $derived(progress.items.filter((item) => item.state === "ready"));

	async function open(item: VisitSection, focus = item.focus) {
		if (item.state !== "failed" && href) await goto(href);
		await tick();
		const target = focus();
		target?.scrollIntoView({ block: target.matches("input,textarea") ? "start" : "center" });
		target?.focus({ preventScroll: true });
	}
</script>

<section class="flex flex-col gap-3" data-visit-progress>
	{#if progress.outstanding.some((item) => item.state === "required")}
		<p class="text-sm text-muted-foreground">{m.portal_checks_guide()}</p>
	{/if}
	<ul class="divide-y">
		{#each progress.outstanding as item (item.id)}
			<li data-visit-section={item.id}>
				<button
					type="button"
					class="flex min-h-14 w-full items-center gap-3 py-3 text-left active:bg-muted"
					disabled={item.state === "saving"}
					onclick={() => open(item)}
				>
					<span class="flex min-w-0 flex-1 flex-col gap-1 wrap-anywhere">
						<span class="font-medium">{item.title}</span>
						<span class="text-sm text-muted-foreground">{item.detail}</span>
						{#if item.warning}
							<span
								class="mt-1 flex items-start gap-2 self-start rounded-lg bg-warning/10 px-2.5 py-2 text-sm font-medium text-foreground"
								data-visit-warning
							>
								<TriangleAlertIcon class="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
								{item.warning}
							</span>
						{/if}
					</span>
					{#if item.state === "failed"}
						<span class="text-sm font-medium text-primary">{m.common_try_again()}</span>
					{:else if item.state !== "saving"}
						<ChevronRightIcon class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
					{/if}
				</button>
				{#each item.shortcuts ?? [] as shortcut (shortcut.id)}
					<Button
						type="button"
						variant="link"
						class="h-auto min-h-11 w-full justify-start px-0 text-left wrap-anywhere whitespace-normal"
						onclick={() => open(item, shortcut.focus)}
					>
						{shortcut.label}
					</Button>
				{/each}
			</li>
		{/each}
	</ul>
	{#if done.length}
		<h3 class="font-medium">{m.portal_checks_done()}</h3>
		<ul class="flex flex-col gap-2 text-sm text-muted-foreground">
			{#each done as item (item.id)}
				<li class="wrap-anywhere">{item.title} · {item.detail}</li>
			{/each}
		</ul>
	{/if}
</section>
