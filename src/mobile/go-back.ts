/**
 * Going back to a page from code (once a job is completed, say), as a back arrow does: to the entry
 * the page here was opened from, not to another one of it. `app-navigation.svelte` knows the entries;
 * without it, or if the page here was opened otherwise, `href` takes this page's place.
 */
import { goto } from "$app/navigation";

type GoBack = (url: URL) => boolean;
let goBack: GoBack | undefined;

/** For the app's navigation: how it goes back to a URL, if it can. Returns what takes it away again. */
export function provideGoBack(how: GoBack) {
	goBack = how;
	return () => {
		goBack = undefined;
	};
}

export function goBackTo(href: string) {
	const url = new URL(href, location.href);
	if (!goBack?.(url)) void goto(url, { replace: true });
}
