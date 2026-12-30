<!--
	@component
	The controls at the end of the header of what's made for a phone, the same in each: the recording
	of a problem while there is one, the shell's own (`children`: the search, the bell), and the menu
	(`header-menu.svelte`). For the phone shells' app bars (`<PhoneShell controls>`) and the office's
	header in the mobile app (`(app)/mobile-header.svelte`).
-->
<script lang="ts">
	import type { ComponentProps, Snippet } from "svelte";

	import BugReportButton from "#lib/bug-reports/bug-report-button.svelte";

	import HeaderMenu from "./header-menu.svelte";

	let {
		me,
		children,
		...menu
	}: {
		/** The search, the bell, and what else has a state to see at a glance. */
		children: Snippet;
	} & ComponentProps<typeof HeaderMenu> = $props();
</script>

<!-- (The mobile app can't send a report yet: docs/agents/mobile.md. A customer's contact may not.) -->
{#if !__MOBILE_BACKEND__ && !me.customer}
	<BugReportButton compact whileActive />
{/if}
{@render children()}
<!-- In the desktop phone frame its menus open in the phone's screen (`BitsConfig`). -->
<HeaderMenu {me} {...menu} />
