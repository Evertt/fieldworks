<!--
	@component
	The current organization at the top of the sidebar, with a menu to switch to another one.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import CheckIcon from "@lucide/svelte/icons/check";
	import ChevronsUpDownIcon from "@lucide/svelte/icons/chevrons-up-down";
	import FactoryIcon from "@lucide/svelte/icons/factory";
	import SettingsIcon from "@lucide/svelte/icons/settings";

	import { getCurrentTenant, switchOrganization } from "#lib/auth/session.remote.ts";
	import { useSidebar } from "#ui/sidebar";

	import BrandMark from "../brand-mark.svelte";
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
				<DropdownMenu.Group>
					<DropdownMenu.Label>{m.common_organizations()}</DropdownMenu.Label>
					{#each tenant.organizations as organization (organization.id)}
						{@const current = organization.id === tenant.organizationId}
						{@const choose = switchOrganization.for(organization.id)}
						<!-- A plain form submission, not enhanced: everything on the page belongs to the
						     previous organization, so the redirect should load the app afresh. -->
						<form method={choose.method} action={choose.action}>
							<input {...choose.fields.organizationId.as("hidden", organization.id)} />
							<DropdownMenu.Item disabled={current}>
								{#snippet child({ props })}
									<button {...props} type="submit" class={[props.class, "w-full"]}>
										<FactoryIcon />
										<span class="truncate">{organization.name}</span>
										{#if current}
											<CheckIcon class="ml-auto" />
										{/if}
									</button>
								{/snippet}
							</DropdownMenu.Item>
						</form>
					{/each}
				</DropdownMenu.Group>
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
