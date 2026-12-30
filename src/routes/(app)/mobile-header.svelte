<!--
	@component
	The header of the office's pages in the mobile app: the planner's (`../phone-header.svelte`), with
	the way back to where one came from, or else to the More tab, which leads to them.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import CalendarIcon from "@lucide/svelte/icons/calendar-days";

	import { getCurrentUser } from "#lib/auth/session.remote.ts";
	import { providePhoneBar } from "#lib/components/phone-bar.svelte.ts";

	import { getViewAs } from "../demo.remote.ts";
	import NotificationBell from "../office/notification-bell.svelte";
	import Search from "../office/planner-search.svelte";
	import PhoneHeader from "../phone-header.svelte";

	let { bar }: { bar: ReturnType<typeof providePhoneBar> } = $props();

	const [me, viewAs] = $derived(await Promise.all([getCurrentUser(), getViewAs()]));
</script>

<PhoneHeader
	home={resolve("/(mobile)/(planner)/planner")}
	icon={CalendarIcon}
	above={{ href: resolve("/(mobile)/(planner)/planner/more"), label: m.common_back() }}
	{me}
	{viewAs}
	other={me.engineer
		? { label: m.portal_title(), href: resolve("/(mobile)/(engineer)/my") }
		: undefined}
	{bar}
>
	{#snippet actions()}
		<Search />
		<NotificationBell />
	{/snippet}
</PhoneHeader>
