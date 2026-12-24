<!--
	@component
	The engineer portal's shell (`../phone-shell.svelte`), made for a phone in the field: with the QR
	scanner and the bell in its header.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import HardHatIcon from "@lucide/svelte/icons/hard-hat";
	import ScanLineIcon from "@lucide/svelte/icons/scan-line";

	import { getCurrentUser } from "#lib/auth/session.remote.ts";
	import BugReportButton from "#lib/bug-reports/bug-report-button.svelte";
	import { provideChangeFeed } from "#lib/components/activity/change-feed.svelte.ts";

	import { getViewAs } from "../demo.remote.ts";
	import PhoneShell from "../phone-shell.svelte";
	import { useTenantOrderTypes } from "../tenant-order-types.ts";
	import type { LayoutProps } from "./$types";
	import { watchFieldChanges } from "./my/portal.remote.ts";
	import NoteOutbox from "./note-outbox.svelte";
	import NotificationBell from "./notification-bell.svelte";

	let { children }: LayoutProps = $props();

	// One feed of the changes to the engineer's orders and units for the tab, which their cards follow.
	provideChangeFeed(watchFieldChanges);

	const orderTypes = useTenantOrderTypes();

	// The engineer by their name as the tenant knows them (their record's).
	const [me, , viewAs] = $derived(await Promise.all([getCurrentUser(), orderTypes, getViewAs()]));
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
		<!-- A unit's or location's QR code, read with the camera (`qr-scanner.svelte`). -->
		<Button
			variant="ghost"
			size="icon"
			href={resolve("/(field)/my/scan")}
			aria-label={m.common_scan_title()}
			data-scan-button
		>
			<ScanLineIcon class="size-5" />
		</Button>
		<NotificationBell />
	{/snippet}
	{#snippet banner()}
		{#if __MOBILE_BACKEND__ && me.noteOwner}{#key me.noteOwner}<NoteOutbox
					owner={me.noteOwner}
				/>{/key}{/if}
	{/snippet}
</PhoneShell>
