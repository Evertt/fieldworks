/**
 * How what comes, goes and moves in a page does so (Svelte's transitions and `animate:flip`); menus,
 * dialogs and the mobile app's own are in CSS (`routes/layout.css`, `#lib/themes/native.css`). Short, so it shows
 * where something comes from and never keeps one waiting, and still for who asked for less motion.
 */
import { cubicOut } from "svelte/easing";
import { prefersReducedMotion } from "svelte/motion";

/** A transition's settings, with the app's duration and easing. */
export const motion = <Settings extends object>(settings: Settings) => ({
	duration: prefersReducedMotion.current ? 0 : 200,
	easing: cubicOut,
	...settings,
});
