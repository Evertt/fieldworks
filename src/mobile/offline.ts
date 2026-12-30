/**
 * Reading without a connection: the server's latest answer to each query, kept on the phone and
 * given again when the server can't be reached, with a bar that says since when. Changes aren't
 * kept to send later: they fail, as they do on the web.
 *
 * An answer is kept with whose it is (the server's `APP_SCOPE_HEADER`) and what else shaped it (the
 * language, the time zone, the app's version), and is only given back to the same: two
 * organizations may each have an order 123. What's kept goes when that changes, at signing out, or
 * when it's a week old.
 */
import { version } from "$app/env";
import { refreshAll } from "$app/navigation";

import { batchPayloads } from "#lib/batch-query.ts";
import { brand } from "#lib/brand.ts";
import { serverReachable } from "#lib/errors/classify.ts";
import { formatDateTime } from "#lib/i18n/format.ts";
import { APP_SCOPE_HEADER } from "#lib/mobile-app.ts";
import { isNeverKept } from "#lib/never-kept.ts";
import { m } from "#lib/paraglide/messages.js";
import { cookieName as LOCALE_COOKIE } from "#lib/paraglide/runtime.js";
import { TIME_ZONE_COOKIE } from "#lib/time-zone.ts";

import { scriptCookies } from "./cookies.ts";
import { startupNotice } from "./update.ts";

/** An answer as it came, with whose it is and when it came. */
interface Kept {
	text: string;
	scope: string;
	at: number;
}

const scopeKey = "offline-scope";

/** The oldest answer still shown: someone whose access ended isn't told without a connection. */
const longestKept = 7 * 24 * 60 * 60 * 1000;

const settled = <T>(request: IDBRequest<T>) =>
	new Promise<T>((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});

let opened: Promise<IDBDatabase> | undefined;

async function answers(mode: IDBTransactionMode) {
	opened ??= (() => {
		const request = indexedDB.open("offline", 1);
		request.onupgradeneeded = () => request.result.createObjectStore("answers");
		return settled(request);
	})();
	return (await opened).transaction("answers", mode).objectStore("answers");
}

/** What shapes an answer besides whose it is: another server's or version's app can't use it. */
function context() {
	const cookies = Object.fromEntries(scriptCookies());
	return [__MOBILE_BACKEND__, version, cookies[LOCALE_COOKIE], cookies[TIME_ZONE_COOKIE]];
}

/** Counts the changes of whose answers are kept, so one asked for before a change is told apart. */
let changes = 0;
export const askedAt = () => changes;

/** Forgets every answer, and keeps those of `scope` from now on (none: signed out). */
export async function forgetAnswers(scope?: string) {
	changes++;
	// Before the first `await`: a page's answers come together, and the others are of `scope` too.
	if (scope) localStorage.setItem(scopeKey, scope);
	else localStorage.removeItem(scopeKey);
	await settled((await answers("readwrite")).clear());
}

/**
 * What's in a remote function's answer, from its text (devalue's: a list of values, the root first,
 * which refer to each other by index): `_`, the answer itself, and `q`, the queries it has the
 * results of, by their keys (`<id>/<payload>`), a query itself among them.
 */
function parts(text: string) {
	const answer = JSON.parse(text) as { type?: string; data?: string };
	if (answer.type !== "result" || !answer.data) return null;
	const values = JSON.parse(answer.data) as unknown[];
	const root = values[0] as Record<string, number>;
	const queries = (values[root.q] ?? {}) as Record<string, number>;
	return {
		/** Whether it does no more than answer: no redirect, no live query to reconnect. */
		isPlain: Object.keys(root).every((key) => key === "_" || key === "q"),
		queries: Object.keys(queries),
		hasError: Object.values(queries).some((at) => "e" in (values[at] as object)),
		/** Whether a batch query's answer has an error for one of what it asked. */
		hasRefusal: () =>
			(values[root._] as number[]).some(
				(at) => values[(values[at] as { type: number }).type] === "error",
			),
	};
}

/**
 * Keeps the answer to the query at `path`, asked for at `asked`. Not one that does more than answer
 * it, or has an error in it: that belongs to its moment.
 */
export async function keepAnswer(path: string, text: string, headers: Headers, asked: number) {
	if (isNeverKept(path)) return;
	const whose = headers.get(APP_SCOPE_HEADER);
	const answer = parts(text);
	if (!whose || !answer?.isPlain || answer.hasError) return;
	if (batchPayloads(path) && answer.hasRefusal()) return forgetAnswer(path);
	const scope = JSON.stringify([whose, ...context()]);
	if (scope !== localStorage.getItem(scopeKey)) {
		if (asked !== changes) return;
		await forgetAnswers(scope);
	}
	const kept: Kept = { text, scope, at: Date.now() };
	await settled((await answers("readwrite")).put(kept, path));
}

/** Forgets the answers too old to show, which nothing asked for again since. */
export async function forgetOldAnswers() {
	const store = await answers("readwrite");
	for (const path of await settled(store.getAllKeys())) {
		const kept = (await settled(store.get(path))) as Kept | undefined;
		if (kept && Date.now() - kept.at > longestKept) await settled(store.delete(path));
	}
}

/** Forgets the answer to the query at `path`: the server refuses it now, e.g. an order reassigned. */
export async function forgetAnswer(path: string) {
	await settled((await answers("readwrite")).delete(path));
}

/** The answer kept for the query at `path`, if it's of who is signed in; says on the page how old. */
export async function recallAnswer(path: string): Promise<string | null> {
	const kept = (await settled((await answers("readonly")).get(path))) as Kept | undefined;
	if (!kept || kept.scope !== localStorage.getItem(scopeKey)) return null;
	const [, ...keptIn] = JSON.parse(kept.scope) as unknown[];
	if (JSON.stringify(keptIn) !== JSON.stringify(context())) return null;
	if (Date.now() - kept.at > longestKept) return null;
	showOffline(kept.at);
	return kept.text;
}

/**
 * The paths of the kept queries a change has refreshed: its answer brought the page their new
 * results, and what's kept of them is from before it.
 */
export async function outdatedBy(text: string): Promise<string[]> {
	const refreshed = (parts(text)?.queries ?? []).map((key) => {
		const at = key.lastIndexOf("/");
		return { path: `/_app/remote/${key.slice(0, at)}`, payload: key.slice(at + 1) };
	});
	if (!refreshed.length) return [];
	const kept = (await settled((await answers("readonly")).getAllKeys())) as string[];
	return kept.filter((key) => {
		const asked = batchPayloads(key);
		return refreshed.some(({ path, payload }) =>
			asked
				? key.startsWith(`${path}?`) && asked.includes(payload)
				: key === path + (payload && `?payload=${payload}`),
		);
	});
}

/** The bar at the bottom while the server can't be reached, and the timer that tries it again. */
let bar: { element: HTMLElement; stop: () => void; oldest: number; isMissing: boolean } | undefined;

/** Whether the server couldn't be reached a moment ago, and is being tried again. */
export const isUnreached = () => !!bar;

// The root layout may have mounted even though its async shell couldn't start.
// Only a blank app needs a full reload. Leave real pages and their drafts alone.
const blank = () =>
	!document.querySelector("#app :is(main, form, [data-error-kind], [data-page-title])");

/**
 * Says that the server can't be reached, and tries it with `retry` until it answers
 * (`backOnline()`): at once when the phone has a connection again.
 */
export function serverUnreached(retry?: () => Promise<Response>) {
	if (bar) return;
	const element = document.createElement("p");
	element.setAttribute("role", "status");
	// Over the tabs and a form's buttons, which have the home indicator's room when they're there.
	element.className =
		"fixed inset-x-0 bottom-(--foot-height) z-50 bg-foreground px-4 pt-3 pb-[calc(max(0px,var(--safe-area-bottom)-var(--foot-height))+0.75rem)] text-center text-sm text-background";
	element.textContent = navigator.onLine
		? m.common_error_unreachable({ app: brand.name })
		: m.common_app_offline();
	document.body.append(element);
	let checking = false;
	const attempt = async () => {
		if (checking || !retry) return;
		checking = true;
		try {
			const response = await retry();
			await response.text();
			if (bar?.element === element) backOnline();
		} catch {
			// Still unreachable. Wait for the next check.
		} finally {
			checking = false;
		}
	};
	if (retry) addEventListener("online", attempt);
	const timer = retry ? window.setInterval(attempt, 10_000) : undefined;
	let dismiss: (() => void) | undefined;
	const startup = window.setTimeout(() => {
		if (!bar?.isMissing || !blank()) return;
		dismiss = startupNotice(
			navigator.onLine ? m.common_error_unreachable({ app: brand.name }) : m.common_error_offline(),
			m.common_error_missing({ app: brand.name }),
			m.common_try_again(),
		);
	}, 600);
	const stop = () => {
		clearInterval(timer);
		clearTimeout(startup);
		dismiss?.();
		removeEventListener("online", attempt);
	};
	bar = { element, stop, oldest: Infinity, isMissing: false };
}

/** Says since when what the page shows is old: the oldest of the answers it was given. */
function showOffline(at: number) {
	if (!bar) return;
	bar.oldest = Math.min(bar.oldest, at);
	bar.element.textContent = m.common_app_offline_since({
		time: formatDateTime(Temporal.Instant.fromEpochMilliseconds(bar.oldest)),
	});
}

/** Says that something on the page isn't on the phone. */
export function showMissing() {
	if (!bar) return;
	bar.isMissing = true;
	bar.element.textContent = m.common_app_offline_missing();
}

/** The server answered: what the page shows from before is asked for again. */
export function backOnline() {
	if (!bar) return;
	const { element, stop, isMissing } = bar;
	bar = undefined;
	stop();
	element.remove();
	// A failed bootstrap has no mounted error boundary or draft to preserve.
	if (isMissing && blank()) {
		location.reload();
		return;
	}
	// Reset only the failed boundaries. Reloading the document here would lose unrelated edits.
	if (isMissing) window.dispatchEvent(new Event(serverReachable));
	void refreshAll();
}
