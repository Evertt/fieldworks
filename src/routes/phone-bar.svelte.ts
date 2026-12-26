/**
 * What the header of a phone shell (`phone-shell.svelte`) shows in the mobile app on a page under a
 * tab's: the way back and what the page is of (an order's number), as a phone's own apps do. The page's
 * `<PhoneHeading>` gives it; on a tab's own page, and on the web, the header has its own.
 */
import { createContext } from "svelte";

export interface BarTitle {
	back: { href: string; label: string };
	title: string;
}

class PhoneBar {
	shown = $state.raw<BarTitle>();
	/** Whose title it is: an effect's teardown reads a state as it was before. */
	owner: BarTitle | undefined;
}

const [getBar, setBar, hasBar] = createContext<PhoneBar>();

/** For the shell: the bar its pages title. */
export const providePhoneBar = () => setBar(new PhoneBar());

/** For a page in the app: titles the shell's bar while it's there. */
export function titlePhoneBar(title: () => BarTitle | undefined) {
	if (!__MOBILE_BACKEND__ || !hasBar()) return;
	const bar = getBar();
	$effect(() => {
		const mine = title();
		if (!mine) return;
		bar.shown = bar.owner = mine;
		return () => {
			// The next page may have titled it by now.
			if (bar.owner === mine) bar.shown = bar.owner = undefined;
		};
	});
}
