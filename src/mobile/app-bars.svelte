<!--
	@component
	Takes the mobile app's bars away while one scrolls down, to leave the page more room
	(docs/agents/mobile.md): on Android wholly, on an iPhone down to the page's name and the icon of
	the tab shown. A page with a way back keeps its header and actions. Scrolling up, a tap on what's left of them, or another page brings them back. How they look then is in
	`native.css`, by `data-bars="small"` on the root. Only the app has it (`src/routes/+layout.svelte`).

	They keep their place in the page meanwhile, so nothing in it jumps.
-->
<script lang="ts">
	import { afterNavigate } from "$app/navigation";
	import { onMount } from "svelte";

	import { type Bars, scrolledTo } from "./bars.ts";

	const bars = "[data-tab-bar], [data-phone-header], [data-app-bar]";

	let now: Bars = { small: false, turn: 0 };
	/** Whether a finger scrolls: the page also scrolls by itself, to where it was before. */
	let touched = false;

	function set(next: Bars) {
		if (next.small !== now.small) {
			const root = document.documentElement;
			if (next.small) root.dataset.bars = "small";
			else delete root.dataset.bars;
			root.toggleAttribute(
				"data-compact-header",
				next.small &&
					!document.querySelector("[data-app-bar-back], [data-phone-header] [data-back]"),
			);
		}
		now = next;
	}
	const restore = () => set({ small: false, turn: scrollY });

	afterNavigate(() => {
		touched = false;
		restore();
	});

	onMount(() => {
		const touch = () => {
			if (!touched) now.turn = scrollY;
			touched = true;
		};
		const scroll = () => {
			if (touched) set(scrolledTo(now, scrollY, document.body.scrollHeight - innerHeight));
		};
		const inBars = ({ target }: Event) =>
			target instanceof Element &&
			target.closest(
				document.documentElement.hasAttribute("data-compact-header") ? bars : "[data-tab-bar]",
			);
		// A tap on a small bar is for the bar, not for the tab that's left of it.
		const tap = (event: MouseEvent) => {
			if (!now.small || !inBars(event)) return;
			// The scanner beside the tabs stays what it was.
			if ((event.target as Element).closest("[data-apart]")) return;
			event.preventDefault();
			event.stopPropagation();
			restore();
		};
		const focus = (event: FocusEvent) => {
			if (now.small && inBars(event)) restore();
		};
		addEventListener("touchstart", touch, { passive: true });
		addEventListener("scroll", scroll, { passive: true });
		// On the window: before the app's navigation, which listens on the document.
		addEventListener("click", tap, true);
		addEventListener("focusin", focus);
		return () => {
			removeEventListener("touchstart", touch);
			removeEventListener("scroll", scroll);
			removeEventListener("click", tap, true);
			removeEventListener("focusin", focus);
			delete document.documentElement.dataset.bars;
			delete document.documentElement.dataset.compactHeader;
		};
	});
</script>
