<!--
	@component
	The header menu of the shells made for a phone (the engineer portal, the planner's), behind a "more" button at the header's end: who's signed in,
	switching organization for who has several,
	"Report a problem" (while nothing is recorded), the language, theme and mode, "View as" in the
	SHLTR demo, and signing out. The header keeps beside it only what has a state to see at a glance:
	the bell's dot and, while one is recorded, the recording's.

	Why a "more" button rather than the name or an avatar: the name, with its hard hat, is the link
	to My work, as an app's logo is, and a tap meant to go home shouldn't open a menu; an avatar would
	repeat the name beside it. The same at every width, the desk's phone frame included: the portal
	is one phone-sized column on any screen, and the buttons are where the engineer found them.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import ArrowRightLeftIcon from "@lucide/svelte/icons/arrow-right-left";
	import CircleUserIcon from "@lucide/svelte/icons/circle-user";
	import EllipsisVerticalIcon from "@lucide/svelte/icons/ellipsis-vertical";

	import BugReportMenuItem from "#lib/bug-reports/bug-report-menu-item.svelte";
	import AppearanceSwitchers from "#lib/shells/appearance-switchers.svelte";
	import OrganizationMenu from "#lib/shells/organization-menu.svelte";
	import SignOutButton from "#lib/shells/sign-out-button.svelte";

	import DemoNotification from "./demo-notification.svelte";
	import type { DemoRole } from "./demo-roles.ts";
	import ViewAs from "./view-as.svelte";

	let {
		me,
		viewAs,
		other,
	}: {
		/** Who is signed in, and where (`getCurrentUser()`). */
		me: {
			name: string;
			organization: string;
			organizationId: string;
			organizations: { id: string; name: string }[];
		};
		/** The SHLTR demo's switch (`getViewAs()`), if it's there. */
		viewAs: { current: DemoRole | null } | null;
		/** The way to the other of the two, for a planner who also does jobs themselves. */
		other?: { label: string; href: string };
	} = $props();
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon-sm" aria-label={m.portal_header_menu()}>
				<EllipsisVerticalIcon />
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="w-60">
		<DropdownMenu.Label class="flex flex-col font-normal">
			<span class="truncate font-medium text-popover-foreground">{me.name}</span>
			<span class="truncate text-xs text-muted-foreground">{me.organization}</span>
		</DropdownMenu.Label>
		{#if me.organizations.length > 1}
			<OrganizationMenu
				submenu
				name={me.organization}
				current={me.organizationId}
				organizations={me.organizations}
			/>
		{/if}
		<DropdownMenu.Separator />
		<DropdownMenu.Group>
			<!-- (The mobile app can't send a report yet: docs/agents/mobile.md.) -->
			{#if !__MOBILE_BACKEND__}
				<BugReportMenuItem />
			{/if}
			<!-- Their choices open under them, over this menu: there's no room beside it on a phone. -->
			<AppearanceSwitchers submenu="below" />
		</DropdownMenu.Group>
		{#if other}
			<DropdownMenu.Separator />
			<DropdownMenu.Item>
				{#snippet child({ props })}
					<a {...props} href={other.href}><ArrowRightLeftIcon /> {other.label}</a>
				{/snippet}
			</DropdownMenu.Item>
		{/if}
		{#if viewAs}
			<!-- The SHLTR demo's switch between its roles (with `DEMO_SIGN_IN` only). -->
			<DropdownMenu.Separator />
			<ViewAs current={viewAs.current} inMenu />
			{#if __MOBILE_BACKEND__}<DemoNotification />{/if}
		{/if}
		<DropdownMenu.Separator />
		<DropdownMenu.Item>
			{#snippet child({ props })}
				<a {...props} href={resolve("/account")}><CircleUserIcon /> {m.auth_account()}</a>
			{/snippet}
		</DropdownMenu.Item>
		<SignOutButton menuItem />
	</DropdownMenu.Content>
</DropdownMenu.Root>
