/**
 * What the header of the mobile app's shells (`routes/phone-header.svelte`) shows on a page under a
 * tab's: the way back and what the page is of, as a phone's own apps do. The page's heading gives it
 * (`<PhoneHeading>`, `<PageHeader>`, `<ToolbarBand>`, `<PageBanner>`); on a tab's own page, and on the
 * web, the header has its own.
 */
import { createContext } from "svelte";
import type { Attachment } from "svelte/attachments";

export interface BarTitle {
	/** Where back leads if nothing was before this page (a scanned code); else the shell's. */
	back?: { href: string; label: string };
	title: string;
	/** Whether the page itself has it too, large (`barHeading`): the bar only once that's out of view. */
	repeats?: boolean;
}

class PhoneBar {
	shown = $state.raw<BarTitle>();
	/** Whether the page's own heading is in view. */
	headingInView = $state(false);
	/** Whose title it is: an effect's teardown reads a state as it was before. */
	owner: BarTitle | undefined;
}

const [getBar, setBar, hasBar] = createContext<PhoneBar>();

/** For the shell: the bar its pages title. */
export const providePhoneBar = () => setBar(new PhoneBar());

const inApp = () => __MOBILE_BACKEND__ && hasBar();

/** For a page in the app: titles the shell's bar while it's there. */
export function titlePhoneBar(title: () => BarTitle | undefined) {
	if (!inApp()) return;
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

/** On the page's heading, where the bar repeats it: the bar has it once this has scrolled away. */
export function barHeading(): Attachment | undefined {
	if (!inApp()) return undefined;
	const bar = getBar();
	return (heading) => {
		// Until it's measured: a page opens at its top.
		bar.headingInView = true;
		const observer = new IntersectionObserver(
			([entry]) => (bar.headingInView = entry.isIntersecting),
			// Under the header, which is as high as its buttons and the status bar.
			{ rootMargin: "-96px 0px 0px" },
		);
		observer.observe(heading);
		return () => {
			observer.disconnect();
			bar.headingInView = false;
		};
	};
}
