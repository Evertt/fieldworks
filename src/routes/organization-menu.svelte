<!--
	@component
	Switches organization in the shells made for a phone: a button with the current one's name and a
	menu (a row of the customer portal's More tab), or with `submenu` an item of another dropdown menu
	(the header menu), its choices under it. Render it only for who has more than one
	(`organizations` of `getCurrentUser()`). The office has its own in the sidebar.
-->
<script lang="ts">
	import ChevronsUpDownIcon from "@lucide/svelte/icons/chevrons-up-down";
	import FactoryIcon from "@lucide/svelte/icons/factory";
	import type { ComponentProps } from "svelte";

	import OrganizationChoices from "./organization-choices.svelte";

	let {
		name,
		submenu = false,
		...choices
	}: {
		/** The current organization's name. */
		name: string;
		submenu?: boolean;
	} & ComponentProps<typeof OrganizationChoices> = $props();
</script>

{#if submenu}
	<DropdownMenu.Sub>
		<DropdownMenu.SubTrigger>
			<FactoryIcon />
			<span class="flex-1">{m.common_switch_organization()}</span>
		</DropdownMenu.SubTrigger>
		<!-- As many as fit under it, clear of the phone's home indicator, the rest by scrolling. -->
		<DropdownMenu.SubContent
			class="max-h-[calc(var(--bits-menu-content-available-height)-var(--safe-area-bottom,0px)-0.5rem)] w-60 overflow-y-auto"
			side="bottom"
			align="end"
			alignOffset={0}
		>
			<OrganizationChoices {...choices} />
		</DropdownMenu.SubContent>
	</DropdownMenu.Sub>
{:else}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="ghost"
					size="sm"
					class="min-w-0 shrink"
					aria-label="{m.common_switch_organization()}: {name}"
				>
					<span class="truncate">{name}</span>
					<ChevronsUpDownIcon data-icon="inline-end" class="text-muted-foreground" />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="w-60">
			<OrganizationChoices {...choices} />
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/if}
