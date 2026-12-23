/**
 * Sends the bundled pages' requests to the server. SvelteKit's client calls a remote function at
 * `/_app/remote/…` of the page's own origin, which in the app is the bundle's; and the server
 * refuses such a call from another origin. So `fetch` hands those paths to the native side, which
 * calls the one server the app was built for, as that server's own page would, and keeps its
 * session cookie out of the page's reach (`src-tauri/src/backend.rs`).
 */
import { Channel, invoke } from "@tauri-apps/api/core";

import { loginUrl } from "#lib/auth/index.ts";

import { scriptCookies } from "./cookies.ts";

/** What the native side answers before the body, whose parts follow over the channel. */
interface Head {
	status: number;
	headers: [string, string][];
}

/** A part of the body, `null` after the last, or why it broke off. */
type Part = ArrayBuffer | null | { error: string };

/** The answers that have no body, which `Response` refuses one for. */
const bodiless = new Set([204, 205, 304]);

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
			end(part ? new TypeError(part.error) : undefined);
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
		return new Response(bodiless.has(head.status) ? null : body, head);
	} catch (error) {
		signal?.removeEventListener("abort", onabort);
		// As `fetch` fails: `classify()` tells an offline error by its type.
		throw signal?.aborted ? aborted() : new TypeError(String(error));
	}
}

/** Whether the server refused a remote call for want of a session. */
async function isSignedOut(response: Response) {
	if (response.status === 401) return true;
	if (!response.headers.get("content-type")?.includes("application/json")) return false;
	const answer = (await response.clone().json()) as { type?: string; error?: { status?: number } };
	return answer.type === "error" && answer.error?.status === 401;
}

/** Gives the page's `fetch` the server's remote functions, and leaves the rest to it. */
export async function connectBackend() {
	await invoke("backend_cancel_all");
	// Back to a page the webview kept as it was: it may be of who was signed in before.
	addEventListener("pageshow", (event) => event.persisted && location.reload());
	const own = window.fetch;
	let leaving = false;
	window.fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : input, location.href);
		if (url.origin !== location.origin || !url.pathname.startsWith("/_app/remote/")) {
			return own(input, init);
		}
		const response = await fetchBackend(url.pathname + url.search, init);
		// On the web the server sends a signed-out visitor to the login page; here nothing else does.
		if ((await isSignedOut(response)) && location.pathname !== "/login") {
			if (!leaving) location.replace(loginUrl(location.pathname + location.search));
			leaving = true;
			// The page is leaving: nothing should show an error meanwhile.
			return new Promise(() => {});
		}
		return response;
	};
}
