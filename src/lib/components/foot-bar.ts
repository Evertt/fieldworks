/**
 * On a bar that stays at the foot of the screen, over the tab bar if there is one (a page's main
 * button, a form's buttons): tells the page its height (`--foot-bar-height`), so that notifications
 * show above it and a field that takes the focus scrolls clear of it (`--foot-height` in
 * `routes/layout.css`).
 *
 * It also marks the bar (`data-foot-bar`) while it shows something, with its own height and how far it
 * is from the screen's sides: in the app on an iPhone its buttons join the tab bar in one line once
 * that shrinks (`#lib/themes/native.css`), whatever page they're from.
 */
import type { Attachment } from "svelte/attachments";

export const footBar: Attachment<HTMLElement> = (bar) => {
	const root = document.documentElement.style;
	/** The page's: a page in parts has a bar in each, of which one shows. */
	const tellPage = () => {
		const shown = document.querySelectorAll<HTMLElement>("[data-foot-bar]");
		const height = Math.max(0, ...Array.from(shown, (each) => each.offsetHeight));
		root.setProperty("--foot-bar-height", `${height}px`);
	};
	const observer = new ResizeObserver(() => {
		const { height, left, right } = bar.getBoundingClientRect();
		bar.toggleAttribute("data-foot-bar", height > 0);
		if (height > 0) {
			bar.style.setProperty("--own-height", `${height}px`);
			bar.style.setProperty("--from-left", `${left}px`);
			bar.style.setProperty("--from-right", `${document.documentElement.clientWidth - right}px`);
		}
		tellPage();
	});
	observer.observe(bar);
	return () => {
		observer.disconnect();
		bar.removeAttribute("data-foot-bar");
		if (document.querySelector("[data-foot-bar]")) tellPage();
		else root.removeProperty("--foot-bar-height");
	};
};
