<!--
	@component
	A field's choice from a list that's searched: a button that says what's chosen and opens a search
	box over the options (`children`: `Command.Group`s with `ComboboxOption`s, and what to say when
	there are none). It submits `value` in a hidden input, and shows the field's refusal. What's typed
	is `text`; the caller finds the options for it, in the browser or on the server
	(`SearchWhileOpen`). Put it in a `FormField`, whose `id` it takes, or name it with `label`.
-->
<script lang="ts">
	import type { RemoteFormField } from "$app/server";
	import ChevronsUpDownIcon from "@lucide/svelte/icons/chevrons-up-down";
	import type { Snippet } from "svelte";

	import { cn } from "#lib/utils.ts";

	let {
		field,
		value,
		chosen,
		placeholder,
		search,
		searchAction,
		label,
		id,
		busy = false,
		open = $bindable(false),
		text = $bindable(""),
		class: className,
		children,
	}: {
		field: RemoteFormField<string>;
		/** The chosen option's value; empty for none. */
		value: string;
		/** What the chosen option is called; none while nothing is chosen. */
		chosen: string | undefined;
		/** Said on the button while nothing is chosen. */
		placeholder: string;
		/** The search box's placeholder and name. */
		search: string;
		searchAction?: Snippet;
		/** The field's name, where no visible label has it. */
		label?: string;
		id?: string;
		/** Whether it's searching. */
		busy?: boolean;
		open?: boolean;
		text?: string;
		class?: string;
		children: Snippet;
	} = $props();
</script>

<input {...field.as("hidden", value)} />
<Popover.Root bind:open>
	<Popover.Trigger {id}>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="outline"
				role="combobox"
				aria-expanded={open}
				aria-label={label && (chosen ? `${label}: ${chosen}` : label)}
				aria-invalid={field.issues()?.length ? true : undefined}
				class={cn("w-full justify-between font-normal", className)}
			>
				<span class={cn("truncate", !chosen && "text-muted-foreground")}>
					{chosen ?? placeholder}
				</span>
				<ChevronsUpDownIcon class="opacity-50" />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content class="w-(--bits-popover-anchor-width) min-w-72 p-0" align="start">
		<Command.Root shouldFilter={false} label={search}>
			{#if searchAction}
				<div class="flex items-center [&>div]:min-w-0 [&>div]:flex-1">
					<Command.Input bind:value={text} placeholder={search} />
					{@render searchAction()}
				</div>
			{:else}
				<Command.Input bind:value={text} placeholder={search} />
			{/if}
			<Command.List aria-busy={busy || undefined}>
				<Command.Viewport>{@render children()}</Command.Viewport>
			</Command.List>
		</Command.Root>
	</Popover.Content>
</Popover.Root>
