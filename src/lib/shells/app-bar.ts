/**
 * What a phone shell gives the app bar (`app-bar.svelte`) of every page in it: the role's controls
 * (the bell, the search, the menu), which live in `src/routes`, where a module's page can't import
 * them, and how its pages title the browser's tab, if their bar does that. `<PhoneShell>` provides
 * it, each page's `<AppBar>` renders it.
 */
import { createContext, type Snippet } from "svelte";

export interface ShellBar {
	/** At the bar's end, after the page's own buttons. */
	readonly controls: Snippet;
	/** The tab's title for a page's; without it a page has its own `<title>`. */
	readonly tabTitle?: (title: string) => string;
}

const [getShellBar, setShellBar, hasShellBar] = createContext<ShellBar>();

/** Gives every page's app bar the shell's part. */
export const provideShellBar = (bar: ShellBar) => setShellBar(bar);

/** The shell's part of an app bar, if there's a shell (none in a component test). */
export const shellBar = () => (hasShellBar() ? getShellBar() : undefined);
