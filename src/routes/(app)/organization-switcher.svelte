<!--
	@component
	The current organization at the top of the sidebar, with a menu to switch to another one.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import ChevronsUpDownIcon from "@lucide/svelte/icons/chevrons-up-down";
	import FactoryIcon from "@lucide/svelte/icons/factory";
	import SettingsIcon from "@lucide/svelte/icons/settings";

	import { getCurrentTenant } from "#lib/auth/session.remote.ts";
	import BrandMark from "#lib/shells/brand-mark.svelte";
	import OrganizationChoices from "#lib/shells/organization-choices.svelte";
	import { useSidebar } from "#ui/sidebar";

	import { tenantBrand } from "./tenant-brands.ts";

	const sidebar = useSidebar();
	const tenant = $derived(await getCurrentTenant());
	// A partner's mark and tagline for a white-label tenant, else the standard ones.
	const brand = $derived(tenantBrand(tenant.slug));
</script>

{#snippet identity()}
	{#if brand}
		<brand.mark class="size-8" />
	{:else}
		<BrandMark icon={FactoryIcon} sidebar />
	{/if}
	<div class="grid flex-1 text-left text-sm leading-tight">
		<span class="truncate font-medium">{tenant.name}</span>
		<!-- A partner's tagline is longer: a little smaller, to fit beside the chevron. -->
		<span
			class={["truncate text-sidebar-foreground/70", brand ? "text-[0.6875rem]" : "text-xs"]}
			data-tenant-tagline>{brand ? brand.tagline() : m.common_organization_tagline()}</span
		>
	</div>
{/snippet}

<Sidebar.Menu>
	<Sidebar.MenuItem>
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Sidebar.MenuButton size="lg" {...props}>
						{@render identity()}
						<ChevronsUpDownIcon class="ml-auto" />
					</Sidebar.MenuButton>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content
				class="w-(--bits-dropdown-menu-anchor-width) min-w-56"
				side={sidebar.isMobile ? "bottom" : "right"}
				align="start"
				sideOffset={4}
			>
				<OrganizationChoices current={tenant.organizationId} organizations={tenant.organizations} />
				<DropdownMenu.Separator />
				<DropdownMenu.Group>
					<DropdownMenu.Item>
						{#snippet child({ props })}
							<a {...props} href={resolve("/(app)/settings")}>
								<SettingsIcon />
								{m.common_organization_settings()}
							</a>
						{/snippet}
					</DropdownMenu.Item>
				</DropdownMenu.Group>
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</Sidebar.MenuItem>
</Sidebar.Menu>
