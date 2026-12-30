<!--
	@component
	What a finger does in the mobile app besides tapping (docs/agents/mobile.md): pulling a page down
	from its top refreshes it, and pulling a dialog down, which comes up from the foot of the screen
	(`touch.css`), closes it. It also keeps that dialog above the keyboard (`--keyboard`). Only the
	app has it (`src/routes/+layout.svelte`).
-->
<script lang="ts">
	import { refreshAll } from "$app/navigation";
	import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
	import { onMount } from "svelte";
	import { fade } from "svelte/transition";

	import { motion } from "#lib/motion.ts";

	/** On an iPhone the page itself gives way (`src-tauri/src/bounce.rs`), a part of how far the finger goes. */
	const bounces = () => document.documentElement.dataset.app === "ios";

	/** How far the finger goes for it to count, in px. */
	const enough = 90;
	const enoughBounce = 70;
	/** How far the page is past its top, and whether the finger that moved it there pulls it. */
	let bounced = 0;
	let isPull = false;

	let pulled = $state(0);
	let refreshing = $state(false);

	/** The dialog, or else the page, that a finger put down on `target` pulls; what draws or pans itself isn't. */
	function pullable(target: EventTarget | null) {
		if (!(target instanceof Element)) return undefined;
		if (
			target.closest(
				'canvas, input, textarea, select, .maplibregl-map, [role="menu"], [role="listbox"]',
			)
		)
			return undefined;
		const dialog = target.closest<HTMLElement>('[data-slot="dialog-content"]');
		for (let at = target.parentElement; at && at !== dialog; at = at.parentElement) {
			if (at.scrollTop > 0 && at !== document.scrollingElement) return undefined;
		}
		if (dialog) return dialog.scrollTop > 0 ? undefined : dialog;
		const isCovered = document.querySelector(
			':is([role="dialog"], [role="alertdialog"])[data-state="open"], [data-qr-scanner]',
		);
		return isCovered || scrollY > 0 || refreshing ? undefined : "page";
	}

	/** Once the screen shows how things are now. */
	const drawn = () =>
		new Promise<void>((go) => requestAnimationFrame(() => requestAnimationFrame(() => go())));

	async function refresh() {
		refreshing = true;
		// The page is on its way back: it stops where the spinner is before a long list's work begins.
		await drawn();
		// Long enough to see that it did something.
		await Promise.allSettled([refreshAll(), new Promise((go) => setTimeout(go, 600))]);
		await drawn();
		refreshing = false;
	}

	function followFingers() {
		let what: ReturnType<typeof pullable>;
		let from = { x: 0, y: 0 };
		let by = 0;

		function start({ touches, target }: TouchEvent) {
			// Another finger: not a pull after all.
			if (what) letGo();
			what = touches.length === 1 ? pullable(target) : undefined;
			isPull = what === "page";
			from = { x: touches[0].clientX, y: touches[0].clientY };
			by = 0;
		}
		function move({ touches }: TouchEvent) {
			if (!what) return;
			const x = touches[0].clientX - from.x;
			const y = touches[0].clientY - from.y;
			// Sideways, or up first: it scrolls, or swipes back.
			if (by === 0 && (y < 0 || Math.abs(x) > y)) {
				if (Math.abs(x) + Math.abs(y) > 8) {
					what = undefined;
					isPull = false;
				}
				return;
			}
			by = Math.max(0, y);
			if (what === "page") {
				if (!bounces()) pulled = by;
			} else {
				what.style.transition = "none";
				what.style.transform = `translateY(${by}px)`;
			}
		}
		/** Puts back what was pulled, without doing what the pull was for. */
		function letGo() {
			if (what instanceof HTMLElement) {
				what.style.transition = "";
				what.style.transform = "";
			}
			what = undefined;
			by = 0;
			pulled = 0;
		}
		function end() {
			const dialog = what === "page" ? undefined : what;
			if (what === "page" && (bounces() ? bounced >= enoughBounce : by >= enough)) void refresh();
			if (dialog && by >= enough) {
				const field = document.activeElement;
				const isTyping = field instanceof HTMLElement && field.matches("input, textarea");
				if (isTyping && dialog.contains(field)) {
					// While one types it only puts the keyboard away.
					field.blur();
				} else {
					// It leaves from where the finger let go.
					dialog.style.setProperty("--pulled", `${by}px`);
					dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
				}
			}
			letGo();
		}
		const listeners = { touchstart: start, touchmove: move, touchend: end, touchcancel: letGo };
		for (const [type, listener] of Object.entries(listeners)) {
			document.addEventListener(type, listener as EventListener, { passive: true });
		}
		return () => {
			for (const [type, listener] of Object.entries(listeners)) {
				document.removeEventListener(type, listener as EventListener);
			}
		};
	}

	/**
	 * iOS lays the keyboard over the page, where what's fixed to its foot would be under it. Android
	 * makes the page shorter instead, which `data-keyboard` says, so the tabs make room (`touch.css`).
	 */
	function followKeyboard() {
		const view = visualViewport;
		if (!view) return;
		let full = { width: innerWidth, height: innerHeight };
		const { style } = document.documentElement;
		// Only what changed: this also comes while one scrolls, when the page had better stay as it is.
		const set = (name: string, px: number) => {
			const value = `${Math.round(px)}px`;
			if (style.getPropertyValue(name) !== value) style.setProperty(name, value);
		};
		const measure = () => {
			if (innerWidth !== full.width || innerHeight > full.height)
				full = { width: innerWidth, height: innerHeight };
			// More than the bars of the system take.
			// WKWebView keeps the layout tall. A shorter visual viewport at the same
			// scale means the keyboard covers the tabs. Don't treat pinch zoom as typing.
			document.documentElement.toggleAttribute(
				"data-keyboard",
				full.height - innerHeight > 150 || (view.scale === 1 && innerHeight - view.height > 150),
			);
			const covered = Math.max(0, innerHeight - view.height - view.offsetTop);
			set("--keyboard", covered);
			// WebKit can pan the layout behind the status bar while editing an inline field.
			set("--view-top", Math.max(0, view.offsetTop));
			set("--view-height", view.height);
		};
		// WebKit can pan again after resizing. Once the sheet has moved, center the
		// field so the floating Previous/Next toolbar can't cover its last line.
		const ios = document.documentElement.dataset.app === "ios";
		let frame: number;
		const update = () => {
			measure();
			const field = document.activeElement;
			if (!field?.closest('[data-slot="dialog-content"]')) return;
			if (!ios) return field.scrollIntoView({ block: "nearest" });
			cancelAnimationFrame(frame);
			if (
				!document.documentElement.hasAttribute("data-keyboard") ||
				!field.matches("input, textarea")
			)
				return;
			frame = requestAnimationFrame(() => field.scrollIntoView({ block: "center" }));
		};
		const pan = ios ? update : measure;
		view.addEventListener("resize", update);
		view.addEventListener("scroll", pan);
		// Switching fields can leave the keyboard exactly the same size.
		if (ios) document.addEventListener("focusin", update);
		return () => {
			cancelAnimationFrame(frame);
			view.removeEventListener("resize", update);
			view.removeEventListener("scroll", pan);
			document.removeEventListener("focusin", update);
		};
	}

	/** How far the page is past its top. */
	function followBounce() {
		const scroll = () => {
			if (!bounces()) return;
			bounced = Math.max(0, -scrollY);
			if (!refreshing && isPull) pulled = (bounced / enoughBounce) * enough;
		};
		addEventListener("scroll", scroll, { passive: true });
		return () => removeEventListener("scroll", scroll);
	}

	onMount(followFingers);
	onMount(followBounce);
	onMount(followKeyboard);

	const shown = $derived(refreshing ? 1 : Math.min(1, pulled / enough));

	// The page makes room for the arrow under its header (`touch.css`), and closes it again.
	$effect(() => {
		const { dataset, style } = document.documentElement;
		if (!shown && dataset.pulled === undefined) return;
		dataset.pulled = pulled ? "along" : "";
		// One that bounces has made the room itself, until it's let go.
		style.setProperty("--pull", `${bounces() && !refreshing ? 0 : shown * 56}px`);
		if (shown) return;
		const closed = setTimeout(() => {
			delete dataset.pulled;
		}, 300);
		return () => clearTimeout(closed);
	});
</script>

{#if shown > 0}
	<div
		class="pointer-events-none fixed inset-x-0 top-(--pull-top) z-40 flex justify-center"
		role={refreshing ? "status" : undefined}
		data-pull={refreshing ? "refreshing" : "pulling"}
		out:fade={motion({})}
	>
		<span
			class="flex size-10 items-center justify-center rounded-full border bg-card text-primary shadow-md"
			style:opacity={shown}
			style:transform="scale({0.6 + shown * 0.4})"
		>
			{#if refreshing}
				<Spinner class="size-5" aria-label={m.common_refreshing()} />
			{:else}
				<ArrowDownIcon
					class={["size-5 transition-transform", shown === 1 && "rotate-180"]}
					aria-hidden="true"
				/>
			{/if}
		</span>
	</div>
{/if}
