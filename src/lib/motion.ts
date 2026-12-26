/**
 * How what comes, goes and moves in a page does so (Svelte's transitions and `animate:flip`); menus,
 * dialogs and the mobile app's own are in CSS (`routes/layout.css`, `#lib/themes/native.css`). Short, so it shows
 * where something comes from and never keeps one waiting, and still for who asked for less motion.
 */
import type { Attachment } from "svelte/attachments";
import { cubicOut } from "svelte/easing";
import { prefersReducedMotion } from "svelte/motion";

/** Lets an element go to the height that what it shows now takes, rather than jump there. */
export const growing: Attachment<HTMLElement> = (element) => {
	let height: number | undefined;
	// Hears of it before it's drawn.
	const observer = new ResizeObserver(() => {
		const before = height;
		height = element.offsetHeight;
		if (!before || before === height || prefersReducedMotion.current) return;
		// Not of its own steps, which the browser would report as an error (a loop).
		observer.disconnect();
		const again = () => element.isConnected && observer.observe(element);
		element
			.animate([{ height: `${before}px` }, { height: `${height}px` }], {
				duration: 280,
				easing: "cubic-bezier(0.32, 0.72, 0, 1)",
			})
			.finished.then(again, again);
	});
	observer.observe(element);
	return () => observer.disconnect();
};

/** A transition's settings, with the app's duration and easing. */
export const motion = <Settings extends object>(settings: Settings) => ({
	duration: prefersReducedMotion.current ? 0 : 200,
	easing: cubicOut,
	...settings,
});
