<!--
	@component
	Has the mobile app go from page to page as a phone's own apps do (docs/agents/mobile.md,
	"Going back"). Only the app has it (`src/routes/+layout.svelte`): a browser does this itself.

	- A swipe from the left edge goes back on iOS, where there's a page to go back to in the tab. The
	  webview's own gesture, so the page before follows the finger; it's off on a tab's own page and
	  under an open dialog. Android's back gesture is the system's.
	- A back arrow (`data-back`) goes back to the entry it names rather than adding another one, so
	  swiping back afterwards doesn't return to the page just left.
	- The tab one is in leads back to its own page, and on that page to its top.
	- A page slides in over the one it was opened from, and off it on the way back.
	- A tapped notification opens its page.
-->
<script lang="ts">
	import { afterNavigate, beforeNavigate, onNavigate } from "$app/navigation";
	import { onBackButtonPress } from "@tauri-apps/api/app";
	import { invoke, type PluginListener } from "@tauri-apps/api/core";
	import { onMount } from "svelte";

	import { playOnceDrawn } from "./frames.ts";
	import { goBackTo, provideGoBack } from "./go-back.ts";
	import { openNotifications } from "./notifications.ts";
	import { entryAt, opened, pageOf, type StackEntry, stepsBack, stepsBackTo } from "./stack.ts";
	import { answerFromKept } from "./transport.ts";

	const key = "app-stack";
	const isIos = /iPhone|iPad|Macintosh/.test(navigator.userAgent);

	/** What a scanned code or an update loads afresh keeps its history, and so its stack. */
	let stack: StackEntry[] = JSON.parse(sessionStorage.getItem(key) ?? "[]") as StackEntry[];

	/** Where the webview's history is, by SvelteKit's count. */
	const index = () =>
		(history.state as { "sveltekit:metadata"?: { historyIndex: number } } | null)?.[
			"sveltekit:metadata"
		]?.historyIndex ?? 0;

	const tabs = () => [...document.querySelectorAll<HTMLAnchorElement>("a[data-tab]")];
	const isRoot = (path: string) =>
		path === "/login" || tabs().some((tab) => new URL(tab.href).pathname === path);

	/** Going back by a tap, rather than by the webview's swipe, which has moved the pages itself. */
	let tapped = false;
	function back(steps: number) {
		tapped = true;
		history.go(-steps);
	}

	/** Back to a page this one was opened from, if it was. */
	function backTo(url: URL) {
		const steps = stepsBackTo(stack, index(), pageOf(url));
		if (steps) back(steps);
		return !!steps;
	}

	let canSwipe: boolean | undefined;
	function allowSwipe() {
		if (!isIos) return;
		const overlay = document.querySelector(
			'dialog[open], :is([role="dialog"], [role="alertdialog"], [role="menu"])[data-state="open"]',
		);
		const can = !overlay && (entryAt(stack, index())?.depth ?? 0) > 0;
		if (can === canSwipe) return;
		canSwipe = can;
		void invoke("allow_swipe_back", { allowed: can });
	}

	/** What's open over the page without a history entry of its own: a menu, a list's filters. */
	const openOver = () =>
		[
			...document.querySelectorAll<HTMLElement>(
				'dialog[open][data-back-closes], :is([data-slot="popover-content"], [role="menu"], [role="listbox"], [data-back-closes])[data-state="open"]',
			),
		].at(-1);

	/** While something is, Android's back closes that; else the webview's history has it. */
	let takingBack: Promise<PluginListener> | undefined;
	function takeBack() {
		if (isIos || !!openOver() === !!takingBack) return;
		if (takingBack) {
			void takingBack.then((listener) => listener.unregister());
			takingBack = undefined;
			return;
		}
		takingBack = onBackButtonPress(() => {
			const open = openOver();
			if (open instanceof HTMLDialogElement)
				open.dispatchEvent(new Event("cancel", { cancelable: true }));
			else if (open)
				open.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
			else history.back();
		});
	}

	/** Notes the page shown; one `returned` to is in the stack already. */
	function arrive(path: string, returned: boolean) {
		const at = index();
		const isKnown = stack.some((entry) => entry.index === at && entry.path === path);
		if (!returned || !isKnown) {
			stack = opened(stack, { index: at, path, isRoot: isRoot(path), replaces: at === leaving });
			sessionStorage.setItem(key, JSON.stringify(stack));
		}
		allowSwipe();
	}

	/** The entry the page before had: one that takes its place has it too. */
	let leaving: number | undefined;
	let finishKept: (() => void) | undefined;
	beforeNavigate(({ type, from, to, cancel, complete }) => {
		// Who has signed in doesn't go back to where they did.
		if (type === "popstate" && to?.url.pathname === "/login" && from?.url.pathname !== "/login") {
			cancel();
			return;
		}
		leaving = index();
		// The page before is there at once, as it was, and then brought up to date.
		if (type === "popstate") {
			const finish = (finishKept ??= answerFromKept());
			// A form guarding an unfinished edit may cancel Back. No afterNavigate follows.
			void complete.catch(() => {
				if (finishKept !== finish) return;
				finishKept = undefined;
				finish();
			});
		}
	});

	function fadeIn() {
		if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		// Not its bar, which is as it was.
		for (const part of document.querySelectorAll(
			"main > :not([data-app-bar], [data-phone-header])",
		))
			part.animate([{ opacity: 0, translate: "0 0.5rem" }, {}], {
				duration: 220,
				easing: "ease-out",
			});
	}

	onNavigate(async (navigation) => {
		const { type, from, to } = navigation;
		const swiped = type === "popstate" && isIos && !tapped;
		tapped = false;
		const root = document.documentElement;
		delete root.dataset.move;
		if (swiped || !to || (from && pageOf(from.url) === pageOf(to.url))) return;
		const delta = type === "popstate" ? navigation.delta : 0;
		const isBack = delta < 0;
		// From tab to tab nothing moves: the page fades in.
		if (!isBack && isRoot(to.url.pathname)) {
			void navigation.complete.then(fadeIn, () => {});
			return;
		}
		if (isBack && !entryAt(stack, index() - delta)?.depth) return;
		root.dataset.move = isBack ? "back" : "forward";
		if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches)
			return;

		// Only now: named for it, a bar no longer blurs what's behind it.
		root.dataset.moving = "";
		await new Promise<void>((go) => {
			const transition = document.startViewTransition(async () => {
				// The bars are whole again on the next page (`app-bars.svelte`).
				delete root.dataset.bars;
				delete root.dataset.compactHeader;
				go();
				// The screen stands still meanwhile. A page that takes longer has its skeleton move in
				// (`navigation-skeleton.svelte`), and is itself there as soon as it can.
				await Promise.race([
					navigation.complete.catch(() => {}),
					new Promise((resolve) => setTimeout(resolve, isBack ? 300 : 200)),
				]);
			});
			transition.ready.then(
				() =>
					playOnceDrawn(
						document
							.getAnimations()
							.filter(({ effect }) =>
								(effect as KeyframeEffect | null)?.pseudoElement?.startsWith("::view-transition"),
							),
					),
				() => {},
			);
			void transition.finished
				.catch(() => {})
				.finally(() => {
					delete root.dataset.moving;
				});
		});
	});

	afterNavigate(({ type, to }) => {
		finishKept?.();
		finishKept = undefined;
		arrive(pageOf(to?.url ?? new URL(location.href)), type === "popstate" || type === "enter");
	});

	function tap(event: MouseEvent) {
		if (event.defaultPrevented || !(event.target instanceof Element)) return;
		const link = event.target.closest<HTMLAnchorElement>("a[data-back], a[data-tab]");
		if (!link) return;
		const url = new URL(link.href);
		const path = pageOf(url);
		const isTab = link.hasAttribute("data-tab");
		if (isTab && path === pageOf(new URL(location.href))) {
			event.preventDefault();
			scrollTo({ top: 0, behavior: "smooth" });
			return;
		}
		if (isTab && link.getAttribute("aria-current") !== "page") return;
		event.preventDefault();
		// The header's leads to the page before, as a swipe does, whichever that was.
		const steps = link.dataset.back === "before" ? stepsBack(stack, index()) : undefined;
		if (steps) back(steps);
		else goBackTo(url.href);
	}

	onMount(() => {
		document.documentElement.dataset.app = isIos ? "ios" : "android";
		// The page the app starts with has arrived before this is there to hear it.
		arrive(pageOf(new URL(location.href)), true);
		void openNotifications();
		// Before SvelteKit's own, which leaves alone what's been answered.
		document.addEventListener("click", tap, true);
		const forgetBack = provideGoBack(backTo);
		const overlays = new MutationObserver(() => {
			allowSwipe();
			takeBack();
		});
		overlays.observe(document.body, { childList: true, subtree: true });
		return () => {
			document.removeEventListener("click", tap, true);
			forgetBack();
			overlays.disconnect();
		};
	});
</script>
