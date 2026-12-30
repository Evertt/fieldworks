<!--
	@component
	The header of the office's pages in the mobile app, which are under the planner's More tab: the
	way back to where one came from, or else to More, the page's name (`phone-bar.svelte.ts`) once its
	own heading is out of view, then the search, the bell and the menu. Not the phone shells'
	`<AppBar>`: an office page has its heading itself, as on a desk.
-->
<script lang="ts">
	import { resolve } from "$app/paths";

	import { getCurrentUser } from "#lib/auth/session.remote.ts";
	import { providePhoneBar } from "#lib/components/phone-bar.svelte.ts";
	import BarBack from "#lib/shells/bar-back.svelte";

	import { getViewAs } from "../demo.remote.ts";
	import NotificationBell from "../office/notification-bell.svelte";
	import Search from "../office/planner-search.svelte";
	import PhoneControls from "../phone-controls.svelte";

	let {
		bar,
	}: {
		/** The shell's (`providePhoneBar()`), which its pages title. */
		bar: ReturnType<typeof providePhoneBar>;
	} = $props();

	const [me, viewAs] = $derived(await Promise.all([getCurrentUser(), getViewAs()]));

	const back = $derived(bar.shown?.back?.href ?? resolve("/(mobile)/(planner)/planner/more"));
	const hidden = $derived(!!bar.shown?.repeats && bar.headingInView);
</script>

<header
	class="sticky top-0 z-10 shrink-0 border-b bg-background/95 pt-(--safe-area-top) backdrop-blur print:hidden"
	data-phone-header
>
	<div class="flex min-h-14 items-center gap-1 pr-2 pl-4">
		<BarBack href={back} label={m.common_back()} />
		<span
			class="min-w-0 flex-1 truncate font-semibold tabular-nums"
			data-bar-title={hidden ? "hidden" : ""}
			aria-hidden={hidden || undefined}
		>
			{bar.shown?.title}
		</span>
		<div class="flex shrink-0 items-center" data-bar-actions>
			<PhoneControls
				{me}
				{viewAs}
				other={me.engineer
					? { label: m.portal_title(), href: resolve("/(mobile)/(engineer)/my") }
					: undefined}
			>
				<Search />
				<NotificationBell />
			</PhoneControls>
		</div>
	</div>
</header>
