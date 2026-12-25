/**
 * A batch query (`query.batch`, e.g. a record's page and hover card, `getOrder`) as SvelteKit asks
 * for it: a `POST` of the payloads it asks for, where any other query is a `GET` with its payload in
 * the URL. For who keeps queries' answers by their URL (the service worker, the mobile app), which
 * gives a batch query one of its own: its remote function's, with those payloads
 * (`?payloads=["…"]`), as no request of SvelteKit's has.
 */

const remotePath = "/_app/remote/";

/**
 * Whether a request may be a batch query's: a `POST` of JSON to a remote function without the page's
 * path, which a command's request has. Its body says for sure (`payloadsIn()`).
 */
export const mayBeBatch = (method: string, pathname: string, headers: Headers) =>
	method === "POST" &&
	pathname.startsWith(remotePath) &&
	headers.get("content-type") === "application/json" &&
	!headers.has("x-sveltekit-pathname");

/** The payloads that a request's body asks for, if it's a batch query's. */
export function payloadsIn(body: string): string[] | undefined {
	try {
		const { payloads } = JSON.parse(body) as { payloads?: unknown };
		return Array.isArray(payloads) && payloads.every((payload) => typeof payload === "string")
			? payloads
			: undefined;
	} catch {
		return undefined;
	}
}

/** The URL (or path) a batch query's answer is kept under. */
export const batchUrl = (url: string, payloads: string[]) =>
	`${url.split("?")[0]}?${new URLSearchParams({ payloads: JSON.stringify(payloads) })}`;

/** The payloads in a batch query's URL (`batchUrl()`), if it is one. */
export function batchPayloads(url: string): string[] | undefined {
	const payloads = new URLSearchParams(url.split("?")[1]).get("payloads");
	return payloads === null ? undefined : (JSON.parse(payloads) as string[]);
}

/** The request that asks the server for a query by its URL: where to, and with what. */
export function requestOf(url: string): [url: string, init: RequestInit] {
	const payloads = batchPayloads(url);
	if (!payloads) return [url, {}];
	return [
		url.split("?")[0],
		{
			method: "POST",
			body: JSON.stringify({ payloads }),
			headers: { "Content-Type": "application/json" },
		},
	];
}
