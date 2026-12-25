/**
 * On a bar that stays at the foot of the screen, over the tab bar if there is one (a form's buttons):
 * tells the page its height (`--foot-bar-height`), so that notifications show above it and a field
 * that takes the focus scrolls clear of it (`--foot-height` in `routes/layout.css`).
 */
import type { Attachment } from "svelte/attachments";

export const footBar: Attachment<HTMLElement> = (bar) => {
	const root = document.documentElement.style;
	const observer = new ResizeObserver(() =>
		root.setProperty("--foot-bar-height", `${bar.offsetHeight}px`),
	);
	observer.observe(bar);
	return () => {
		observer.disconnect();
		root.removeProperty("--foot-bar-height");
	};
};
