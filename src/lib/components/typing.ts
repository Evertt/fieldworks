/** For a page's keyboard shortcuts: whether the key was for a field, which keeps its own. */

/** The inputs one doesn't type in, e.g. a selected row's checkbox. */
const untyped = new Set([
	"button",
	"checkbox",
	"color",
	"file",
	"image",
	"radio",
	"range",
	"reset",
	"submit",
]);

/** Whether `target` is a field the user types in. */
export function typing(target: EventTarget | null) {
	if (!(target instanceof HTMLElement)) return false;
	if (target instanceof HTMLInputElement) return !untyped.has(target.type);
	return target.isContentEditable || target.closest("textarea, select") !== null;
}
