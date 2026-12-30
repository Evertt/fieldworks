/**
 * What the service worker (`index.ts`) reads in an answer of the server's: whether to keep it, and
 * whether it refuses what an earlier answer gave. Apart from the worker, so a spec can run it.
 *
 * SvelteKit answers a remote query that fails with a 200 too: `{ type: "error", error }`, and in a
 * batch query's answer an error in the place of each that failed. Its `data` is devalue's text: a
 * list of values, the root first, which refer to each other by index.
 */
import { batchPayloads } from "#lib/batch-query.ts";

/**
 * A page's server data (`__data.json`): what its server `load`s answer. A module's pages have one,
 * the guard that refuses tenants without the module, so each navigation to them asks the server
 * (a function call and the session's and tenant's lookups); the worker keeps it like a query's.
 */
export function isPageData(url: URL) {
	return url.pathname.endsWith("/__data.json");
}

interface QueryAnswer {
	type?: string;
	data?: string;
	error?: { status?: number };
}

interface PageAnswer {
	type?: string;
	nodes?: ({ type?: string; status?: number; error?: { status?: number } } | null)[];
}

const redirects = (answer: QueryAnswer) => answer.data?.startsWith('[{"redirect":') ?? false;

/**
 * An answer to keep: a query's result, not an error (answered with a 200 too) or a redirect; a
 * page's data, not a redirect or a node's error (and not streamed, which doesn't parse).
 */
export function storable(url: URL, body: string) {
	try {
		if (isPageData(url)) {
			const data = JSON.parse(body) as PageAnswer;
			return data.type === "data" && !data.nodes?.some((node) => node?.type === "error");
		}
		const answer = JSON.parse(body) as QueryAnswer;
		if (answer.type !== "result" || redirects(answer)) return false;
		// A batch query answers each payload, some maybe with an error (e.g. a 404): not kept.
		return !batchPayloads(url.href) || !answer.data?.includes('"error":');
	} catch {
		return false;
	}
}

/** The server says the user can't have it: signed out, not theirs (any more), or not there. */
const refusal = (status: number | undefined) => status === 401 || status === 403 || status === 404;

/** Which of a batch query's answers (`{ _: [{ type, data | error: { status } }] }`) are refusals. */
function refusedIn(data: string) {
	const values = JSON.parse(data) as unknown[];
	const at = <T>(index: number | undefined) => values[index ?? -1] as T | undefined;
	const answers = at<number[]>(at<{ _?: number }>(0)?._) ?? [];
	return answers.map((index) => {
		const error = at<{ status?: number }>(at<{ error?: number }>(index)?.error);
		return refusal(at<number>(error?.status));
	});
}

/**
 * Whether an answer refuses what `url` asks for, or sends the user elsewhere: what the worker kept
 * of it is no longer theirs to see. A server that fails (a 500) or can't be reached refuses nothing.
 */
export function refuses(url: URL, status: number, body: string) {
	if (refusal(status)) return true;
	try {
		if (isPageData(url)) {
			const data = JSON.parse(body) as PageAnswer;
			return (
				data.type === "redirect" ||
				(data.nodes?.some((node) => refusal(node?.error?.status ?? node?.status)) ?? false)
			);
		}
		const answer = JSON.parse(body) as QueryAnswer;
		if (answer.type === "error") return refusal(answer.error?.status);
		if (redirects(answer)) return true;
		return !!batchPayloads(url.href) && !!answer.data && refusedIn(answer.data).includes(true);
	} catch {
		return false;
	}
}

/**
 * Which kept answers, by their URL, go with an answer that refuses what `url` asks for: its own, and
 * for a batch query each batch with a payload that was refused, as a record's page and a list may
 * have asked for it in different batches. All of the batch's when the answer doesn't say which.
 */
export function goneWith(url: URL, body: string): (kept: string) => boolean {
	const asked = batchPayloads(url.href);
	if (!asked) return (kept) => kept === url.href;
	let gone = asked;
	try {
		const refused = refusedIn((JSON.parse(body) as QueryAnswer).data ?? "");
		if (refused.includes(true)) gone = asked.filter((_, i) => refused[i]);
	} catch {
		// Refused as a whole.
	}
	const [query] = url.href.split("?");
	return (kept) =>
		kept.split("?")[0] === query &&
		!!batchPayloads(kept)?.some((payload) => gone.includes(payload));
}
