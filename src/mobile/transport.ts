/**
 * Sends the bundled pages' requests to the server. SvelteKit's client calls a remote function at
 * `/_app/remote/…` of the page's own origin, which in the app is the bundle's; and the server
 * refuses such a call from another origin. So `fetch` hands those paths to the native side, which
 * calls the one server the app was built for, as that server's own page would, and keeps its
 * session cookie out of the page's reach (`src-tauri/src/backend.rs`).
 */
import { refreshAll } from "$app/navigation";
import { Channel, invoke } from "@tauri-apps/api/core";

import { loginUrl } from "#lib/auth/index.ts";
import { batchUrl, mayBeBatch, payloadsIn, requestOf } from "#lib/batch-query.ts";
import { ConnectionFailure } from "#lib/errors/classify.ts";
import { APP_OUTDATED_CODE, APP_OUTDATED_STATUS } from "#lib/mobile-app.ts";

import { scriptCookies } from "./cookies.ts";
import {
	askedAt,
	backOnline,
	forgetAnswer,
	forgetAnswers,
	forgetOldAnswers,
	isUnreached,
	keepAnswer,
	outdatedBy,
	recallAnswer,
	serverUnreached,
	showMissing,
} from "./offline.ts";
import { askForUpdate } from "./update.ts";

/** What the native side answers before the body, whose parts follow over the channel. */
interface Head {
	status: number;
	headers: [string, string][];
}

/** A part of the body, `null` after the last, or why it broke off. */
type Part = ArrayBuffer | null | { error: string };

/** The answers that have no body, which `Response` refuses one for. */
const bodiless = new Set([204, 205, 304]);

/** A promise for a page that's leaving: nothing should show an error meanwhile. */
const never = () => new Promise<never>(() => {});

/** Counted on from anywhere, so a page's ids aren't those of the page before it. */
let [lastRequest] = crypto.getRandomValues(new Uint32Array(1));

/** The bytes as base64: Android's bridge carries text only. */
async function encoded(body: BodyInit): Promise<string> {
	const bytes = new Uint8Array(await new Response(body).arrayBuffer());
	let binary = "";
	for (let at = 0; at < bytes.length; at += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
	}
	return btoa(binary);
}

/** Fetches `path` from the server. A redirect is answered as it is, never followed. */
export async function fetchBackend(path: string, init: RequestInit = {}): Promise<Response> {
	const { signal } = init;
	signal?.throwIfAborted();
	const failure = (message: string, unsent = false) => {
		const read = !init.method || init.method === "GET" || keyOf(path, init);
		return new ConnectionFailure(message, read ? "read" : unsent ? "unsent" : "unknown");
	};
	const id = ++lastRequest;
	const cancel = () => void invoke("backend_cancel", { id });
	const aborted = () => signal?.reason ?? new DOMException("Aborted", "AbortError");

	let parts!: ReadableStreamDefaultController<Uint8Array>;
	let open = true;
	const body = new ReadableStream<Uint8Array>({
		start: (controller) => void (parts = controller),
		cancel() {
			open = false;
			cancel();
		},
	});
	const end = (reason?: unknown) => {
		if (!open) return;
		open = false;
		signal?.removeEventListener("abort", onabort);
		if (reason === undefined) parts.close();
		else parts.error(reason);
	};
	const onabort = () => {
		cancel();
		end(aborted());
	};
	signal?.addEventListener("abort", onabort, { once: true });

	const onPart = new Channel<Part>((part) => {
		if (part instanceof ArrayBuffer) {
			if (open) parts.enqueue(new Uint8Array(part));
		} else {
			end(part ? failure(part.error) : undefined);
		}
	});

	try {
		const sent = init.body ? await encoded(init.body) : null;
		signal?.throwIfAborted();
		const head = await invoke<Head>("backend_fetch", {
			request: {
				id,
				method: init.method ?? "GET",
				path,
				headers: [...new Headers(init.headers)],
				cookies: scriptCookies(),
				body: sent,
			},
			onPart,
		});
		// The native side knows the request only now: a cancellation before this found nothing to stop.
		if (!open && signal?.aborted) cancel();
		const response = new Response(bodiless.has(head.status) ? null : body, head);
		if (head.status === APP_OUTDATED_STATUS) {
			const answer = (await response
				.clone()
				.json()
				.catch(() => null)) as { code?: string } | null;
			if (answer?.code === APP_OUTDATED_CODE) {
				askForUpdate();
				return await never();
			}
		}
		return response;
	} catch (error) {
		signal?.removeEventListener("abort", onabort);
		// As `fetch` fails: `classify()` tells an offline error by its type.
		if (signal?.aborted) throw aborted();
		const message = String(error);
		if (message.startsWith("unconnected: ")) throw failure(message, true);
		if (message.startsWith("unreached: ")) throw failure(message);
		throw new TypeError(message);
	}
}

/** The status a remote call was refused with, if it was: SvelteKit sends it in a 200's body. */
function refusalOf(status: number, text: string) {
	if (status >= 400) return status;
	try {
		const answer = JSON.parse(text) as { type?: string; error?: { status?: number } };
		return answer.type === "error" ? answer.error?.status : undefined;
	} catch {
		return undefined;
	}
}

/**
 * What a query's answer is kept under: its path, or a batch query's own (`batchUrl()`). None for a
 * change, or a live query.
 */
function keyOf(path: string, init: RequestInit) {
	const headers = new Headers(init.headers);
	const method = init.method ?? "GET";
	if (method === "GET") return headers.get("accept") === "text/event-stream" ? undefined : path;
	if (typeof init.body !== "string" || !mayBeBatch(method, path, headers)) return undefined;
	const payloads = payloadsIn(init.body);
	return payloads && batchUrl(path, payloads);
}

let leaving = false;
// Only an ordinary read can be used to check connectivity after a failed write.
let probe: string | undefined;

/** The pages going back to a page shown before, which are given the answers they had. */
let returning = 0;
let askAgain = false;

/**
 * Answers the queries of the page gone back to with what they answered last, so it's there at once,
 * until the function it returns is called; then they're asked for again.
 */
export function answerFromKept() {
	returning++;
	return () => {
		returning--;
		if (!askAgain) return;
		askAgain = false;
		void refreshAll();
	};
}

/**
 * A remote function's answer: the server's, or without a connection the one kept from before
 * (`offline.ts`). A live query's stream passes as it is.
 */
async function callRemote(path: string, init: RequestInit = {}): Promise<Response> {
	const key = keyOf(path, init);
	if (key && (!init.method || init.method === "GET")) probe = key;
	const recall = async () => {
		const kept = key ? await recallAnswer(key).catch(() => null) : null;
		return kept === null
			? null
			: new Response(kept, { headers: { "content-type": "application/json" } });
	};
	// Not another wait for each part of a page: the server is being tried already.
	const known = key && isUnreached() && (await recall());
	if (known) return known;
	const shown = key && returning && !isUnreached() ? await recall() : null;
	if (shown) {
		askAgain = true;
		return shown;
	}

	const asked = askedAt();
	let response: Response;
	let text: string;
	try {
		response = await fetchBackend(path, init);
		if (response.headers.get("content-type")?.startsWith("text/event-stream")) return response;
		text = await response.text();
	} catch (error) {
		if (!(error instanceof ConnectionFailure)) throw error;
		const read = probe ?? key;
		serverUnreached(read ? () => fetchBackend(...requestOf(read)) : undefined);
		if (!key) throw error;
		const kept = await recall();
		if (kept) return kept;
		showMissing();
		throw error;
	}
	backOnline();
	// On the web the server sends a signed-out visitor to the login page; here nothing else does.
	const refusal = refusalOf(response.status, text);
	if (refusal === 401 && location.pathname !== "/login") {
		if (!leaving) {
			leaving = true;
			await forgetAnswers().catch(() => {});
			location.replace(loginUrl(location.pathname + location.search));
		}
		return never();
	}
	if (refusal === undefined) void keep(key, text, response.headers, asked);
	else if (key && (refusal === 403 || refusal === 404)) void forgetAnswer(key).catch(() => {});
	return new Response(bodiless.has(response.status) ? null : text, response);
}

/** Keeps a query's answer, or asks again for the kept ones a change has outdated. */
async function keep(key: string | undefined, text: string, headers: Headers, asked: number) {
	try {
		if (key) await keepAnswer(key, text, headers, asked);
		else await Promise.all((await outdatedBy(text)).map((old) => callRemote(...requestOf(old))));
	} catch (error) {
		// Without it the app works as before, but for what it shows offline.
		console.warn("An answer couldn't be kept", error);
	}
}

/** Gives the page's `fetch` the server's remote functions, and leaves the rest to it. */
export async function connectBackend() {
	await invoke("backend_cancel_all");
	void forgetOldAnswers().catch((error: unknown) => console.warn(error));
	// Back to a page the webview kept as it was: it may be of who was signed in before.
	addEventListener("pageshow", (event) => event.persisted && location.reload());
	const own = window.fetch;
	window.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : input, location.href);
		return url.origin === location.origin && url.pathname.startsWith("/_app/remote/")
			? callRemote(url.pathname + url.search, init)
			: own(input, init);
	};
}
