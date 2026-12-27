<!--
	@component
	What the current tenant's modules add to a core page at the slot `point` (see `defineSlot()` in
	`#lib/extensions/define.ts`), with `props` passed on (and, at a form slot, `defineFormSlot()`,
	each module's part of the form's `fields`, the form's `modules` field, as `fields`): the contributions in
	`#lib/extensions/contributions.gen.ts` to that point, of the modules the tenant has, in registry
	order. Wrapped in a `div` with `class` (by default `contents`, so the components lay out as the
	page's own), or nothing if no module adds anything.

	Each contribution is rendered in a boundary of its own (`ErrorBoundary`, which logs and reports
	the error, and resets a part that failed for an unknown reason once by itself), so when it fails
	(its remote query throws, its chunk doesn't load) the page and the other contributions still
	render, and it shows a small card saying so, with a retry (or, with `notice="inline"`, a line of
	text, for a slot whose parts are badges or facts rather than cards). Trying again loads the contribution
	again, in a new boundary: resetting the boundary alone wouldn't load a chunk that failed. The
	parts are server-rendered and awaited like the rest of the page, without a loading state.

	The components are loaded together, up front: loading each in a component of its own (an async
	`$derived` per part) froze the browser after an order was deleted from its page (Svelte 5.57).
	A component that doesn't load is thrown inside its boundary, so it fails like one that throws.

	The error reaches the boundary through SvelteKit's `transformError`, which runs it through
	`handleError` (so the server logs it, and `failed` gets an `App.Error`). SvelteKit also takes it
	as the page's error: a page whose part failed on the server is answered with that status (500),
	and `page.error` is set, though the page renders as usual. Hydrating a part that failed on the
	server needs Svelte 5.63.
-->
<script lang="ts" generics="Props extends Record<string, unknown>">
	import { browser } from "$app/env";
	import type { RemoteFormField } from "$app/server";
	import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";

	import { getTenantModules } from "#lib/auth/session.remote.ts";
	import CrashSwitch from "#lib/errors/crash-switch.svelte";
	import { crashSwitches } from "#lib/errors/crash-switch.ts";
	import ErrorBoundary from "#lib/errors/error-boundary.svelte";
	import { slotContributions } from "#lib/extensions/contributions.gen.ts";
	import { type FormSlotPoint, loadContributions, type SlotPoint } from "#lib/extensions/define.ts";
	import { failedFormPart, formPartKey } from "#lib/extensions/form-part-key.ts";
	import { type ModuleId, modules } from "#lib/modules/manifests.ts";

	let {
		point,
		props,
		fields,
		shown,
		onfailure,
		class: className = "contents",
		notice = "card",
	}: (
		| { point: SlotPoint<Props>; fields?: undefined; shown?: undefined }
		| {
				point: FormSlotPoint<Props>;
				/** The form's `modules` field, whose `<key>` (`formPartKey()`) is each module's part. */
				fields: object;
				/**
				 * The form's field for the keys of the parts it shows, for a form that edits a record:
				 * its save refuses one that showed other parts than the tenant has (`refuseOtherParts()`),
				 * also one with a part that failed to load.
				 */
				shown?: Pick<RemoteFormField<string[]>, "as">;
		  }
	) & {
		props: Props;
		/** Let an enclosing review account for a missing contribution until it recovers. */
		onfailure?: (id: string, label: string, retry: () => void) => () => void;
		class?: string;
		/** How a part that failed says so: a card, or a line of text where the parts are small. */
		notice?: "card" | "inline";
	} = $props();

	/** What a contribution gets besides `props`: at a form slot, its module's part's fields. */
	const partOf = (module: ModuleId) =>
		fields ? { fields: (fields as Record<string, unknown>)[formPartKey(module)] } : {};

	/** How often each contribution was tried again: each time loads it again, in a new boundary. */
	const attempts = $state<Record<string, number>>({});

	/** The contributions, loaded with how often each was tried (read before the `await`, so a try reloads). */
	const load = async (tried: Record<string, number>) =>
		(await loadContributions(slotContributions, point, getTenantModules())).map(
			({ value, ...part }) => ({
				...part,
				attempt: tried[part.id] ?? 0,
				Slot: value,
			}),
		);
	const parts = $derived(await load({ ...attempts }));

	const labelOf = (id: ModuleId) => modules.find((module) => module.id === id)?.label ?? id;

	/** Fails the boundary it's rendered in with `error`. */
	const fail = (error: unknown): never => {
		throw error;
	};
</script>

{#if parts.length}
	<div class={className}>
		{#each parts as { id, module, attempt, Slot, error } (id)}
			{#key attempt}
				<ErrorBoundary name={`part:${id}`}>
					{#if crashSwitches}
						<!-- A test switch (e2e and dev only): this part crashes when a test asks. -->
						<CrashSwitch where={`part:${id}`} />
					{/if}
					{#if Slot}
						<Slot {...props} {...partOf(module)} />
						{#if shown}
							<input {...shown.as("checkbox", formPartKey(module), true)} hidden />
						{/if}
					{:else if browser}
						<!-- In the browser, fails the boundary once mounted, not while rendering: a chunk that
							loaded on the server and not in the browser would fail it mid-hydration, after
							which Svelte (5.57) hydrated the next parts into the wrong place and showed them
							twice. -->
						<span hidden {@attach () => fail(error)}></span>
					{:else}
						<!-- On the server, while rendering, so the page's HTML has the part's notice. -->
						{fail(error)}
					{/if}

					{#snippet failed()}
						{#if onfailure}
							<span
								hidden
								{@attach () => onfailure(id, labelOf(module), () => (attempts[id] = attempt + 1))}
							></span>
						{/if}
						{#if shown}
							<input {...shown.as("checkbox", failedFormPart, true)} hidden />
						{/if}
						{#if notice === "inline"}
							<span
								class="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
								data-extension-failed={id}
							>
								<TriangleAlertIcon class="size-3.5 shrink-0" aria-hidden="true" />
								{m.common_error_module_part({ module: labelOf(module) })}
								<Button
									variant="link"
									size="sm"
									class="h-auto p-0 text-xs"
									onclick={() => (attempts[id] = attempt + 1)}
								>
									{m.common_try_again()}
								</Button>
							</span>
						{:else}
							<Card.Root size="sm" data-extension-failed={id}>
								<Card.Content class="flex-row items-center gap-3 text-muted-foreground">
									<TriangleAlertIcon class="size-4 shrink-0" aria-hidden="true" />
									<p class="flex-1">{m.common_error_module_part({ module: labelOf(module) })}</p>
									<Button variant="outline" size="sm" onclick={() => (attempts[id] = attempt + 1)}>
										{m.common_try_again()}
									</Button>
								</Card.Content>
							</Card.Root>
						{/if}
					{/snippet}
				</ErrorBoundary>
			{/key}
		{/each}
	</div>
{/if}
