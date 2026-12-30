<script lang="ts">
	import { browser } from "$app/env";
	import { afterNavigate, beforeNavigate } from "$app/navigation";
	import { navigating, page, updated } from "$app/state";
	import { IsIdle } from "runed";
	import { onMount } from "svelte";
	import { toast } from "svelte-sonner";

	import ProgressBar from "#lib/components/progress-bar.svelte";
	import { keepPush } from "#lib/notifications/push.ts";
	import AppToaster from "#lib/shells/app-toaster.svelte";
	import { dismissSplash } from "#lib/splash.ts";
	import { parseTheme } from "#lib/themes/index.ts";
	import ThemeProvider from "#lib/themes/theme-provider.svelte";
	import { getMode, getTheme } from "#lib/themes/theme.remote.ts";
	import { keepTimeZone } from "#lib/time-zone.ts";

	import AppBars from "../mobile/app-bars.svelte";
	import AppMotion from "../mobile/app-motion.svelte";
	import AppNavigation from "../mobile/app-navigation.svelte";
	import AppTouch from "../mobile/app-touch.svelte";
	import type { LayoutProps } from "./$types";

	import "./layout.css";
	import { takeNewVersion, tookNewVersion } from "./new-version.ts";

	let { children }: LayoutProps = $props();

	// Marks the page as interactive (hydrated), which the end-to-end tests wait for, and after which
	// components are rendered in the browser (e.g. the data tables read their column widths at once).
	// It also fades out the splash screen of a full page load (`app.html`).
	onMount(() => {
		document.documentElement.dataset.hydrated = "";
		dismissSplash();
		keepTimeZone();
		renewPush();
		if (tookNewVersion()) toast.info(m.common_new_version_loaded());
	});

	// Not where nobody is signed in: the mobile app leads whoever asks for anything then to `/login`.
	const renewPush = () => {
		if (!["/login", "/password"].includes(page.url.pathname)) void keepPush();
	};
	// Signing in loads no page afresh, and the session before took the push messages with it.
	afterNavigate(({ from }) => {
		if (from?.url.pathname === "/login") renewPush();
	});

	// Once SvelteKit has noticed a new deployment (`updated`), the next navigation loads the page
	// afresh, so the tab runs the new version (SvelteKit's own pattern, see `version` in its config),
	// and says so once loaded. The browser also checks for a new service worker then.
	beforeNavigate(({ willUnload, to }) => {
		if (updated.current && !willUnload && to?.url) takeNewVersion(to.url.href);
	});

	// A tab nobody has touched for an hour takes a new deployment without waiting for a navigation:
	// a reload interrupts nothing then. (SvelteKit also checks for one hourly, and when the tab is
	// shown or focused.)
	// `IsIdle` listens on `window`, which hears no scrolling inside the page: wheel, keys and touches
	// count too.
	const idle = browser
		? new IsIdle({
				timeout: 60 * 60 * 1000,
				events: ["pointerdown", "pointermove", "keydown", "wheel", "scroll", "touchstart"],
				trackLastActive: false,
			})
		: undefined;
	$effect(() => {
		if (updated.current && idle?.current) takeNewVersion();
	});
</script>

<svelte:head>
	<link rel="icon" href="/icon-192.png" />
</svelte:head>

<ThemeProvider name={parseTheme(await getTheme())} mode={await getMode()}>
	<!-- While a navigation waits for the next page's data (SvelteKit keeps `navigating` set until its
		remote queries have answered). -->
	<ProgressBar
		active={!!navigating.to}
		label={m.common_navigation_loading()}
		class="navigation-progress fixed inset-x-0 top-0 z-100"
	/>
	{#if __MOBILE_BACKEND__}<AppNavigation /><AppTouch /><AppBars /><AppMotion />{/if}
	{@render children()}
	<!-- The planner and both portals show their own toaster in `phone-frame.svelte`. -->
	{#if !page.route.id?.startsWith("/(mobile)/")}
		<AppToaster />
	{/if}
</ThemeProvider>

<style>
	/* A table's own loading bar is enough (a filter, sort or page of a list, see `data-table.svelte`). */
	:global(body:has([data-slot="data-table"][aria-busy="true"]) .navigation-progress) {
		display: none;
	}
</style>
