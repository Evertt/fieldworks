<!--
	@component
	The engineer portal's shell (`../phone-shell.svelte`), made for a phone in the field: with the bell in
	its header, and its tabs (their work, the modules' pages, the QR scanner) at its foot.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import HardHatIcon from "@lucide/svelte/icons/hard-hat";

	import { getCurrentUser, getTenantModules } from "#lib/auth/session.remote.ts";
	import BugReportButton from "#lib/bug-reports/bug-report-button.svelte";
	import { provideChangeFeed } from "#lib/components/activity/change-feed.svelte.ts";

	import { getViewAs } from "../demo.remote.ts";
	import PhoneShell from "../phone-shell.svelte";
	import { useTenantOrderTypes } from "../tenant-order-types.ts";
	import type { LayoutProps } from "./$types";
	import { watchFieldChanges } from "./my/portal.remote.ts";
	import { provideTravel } from "./my/travel-assistance.svelte.ts";
	import NoteOutbox from "./note-outbox.svelte";
	import NotificationBell from "./notification-bell.svelte";
	import TabBar from "./tab-bar.svelte";

	let { children }: LayoutProps = $props();

	// One feed of the changes to the engineer's orders and units for the tab, which their cards follow.
	provideChangeFeed(watchFieldChanges);
	const account = getCurrentUser();
	provideTravel(() => account.current?.noteOwner);

	const orderTypes = useTenantOrderTypes();

	// The engineer by their name as the tenant knows them (their record's).
	const [me, , viewAs, tenantModules] = $derived(
		await Promise.all([account, orderTypes, getViewAs(), getTenantModules()]),
	);
</script>

<PhoneShell
	group="/(field)"
	caption={m.portal_frame_caption()}
	home={resolve("/(field)/my")}
	icon={HardHatIcon}
	{me}
	{viewAs}
	other={me.plans
		? { label: m.portal_planner_title(), href: resolve("/(planner)/planner") }
		: undefined}
	{children}
>
	{#snippet actions()}
		<!-- Only while it records or waits to be sent (the menu starts it), and only its dot, no
			time beside it: a phone's header has no room for it. -->
		<BugReportButton compact whileActive />
		<NotificationBell />
	{/snippet}
	{#snippet foot()}
		<TabBar {tenantModules} />
	{/snippet}
	{#snippet banner()}
		{#if __MOBILE_BACKEND__ && me.noteOwner}{#key me.noteOwner}<NoteOutbox
					owner={me.noteOwner}
				/>{/key}{/if}
	{/snippet}
</PhoneShell>
