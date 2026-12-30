/**
 * The open streams of the live queries (`query.live`), so each ends with the permission it was
 * opened with. A remote function's gate runs once, when the stream opens; a stream that stayed open
 * after that kept telling a removed member which records changed, and by whom.
 *
 * `handleStreams` (in `hooks.server.ts`) keeps every stream with whose it is. What changes someone's
 * access calls `endStreams()`: their streams end, without what was still to come. SvelteKit's client
 * asks again within a second, in a new request with the user, roles and modules of now, and the gate
 * lets it in or refuses it; a shell whose own feed is refused loads the page again
 * (`provideChangeFeed()`).
 *
 * A stream ends with an event the client can't read (`ASK_AGAIN`), which it takes for a broken
 * connection. Only closed, it would be done to the client, which then never asks again. Breaking it
 * off (`controller.error()`) does that too on Cloudflare: there the browser gets it as closed.
 *
 * No stream outlives `STREAM_LIFE`, for an access that ended without a call to `endStreams()` (a
 * session that expired, a row changed by hand).
 *
 * In memory, as the changes they tell of are (`changes.ts`).
 */
import type { Handle } from "@sveltejs/kit/hooks";

/** How long a stream stays open, about (ms): each ends up to a tenth sooner or later. */
export const STREAM_LIFE = 30 * 60_000;

/** The last event of a stream that ends: not the JSON of an answer, so the client asks again. */
const ASK_AGAIN = new TextEncoder().encode("data: ask again\n\n");

/** An open stream: whose it is, in which organization, and what ends it. */
interface OpenStream {
	userId?: string;
	organizationId?: string;
	end: () => void;
}

const open = new Set<OpenStream>();

/** How often streams were ended, so one that was opening meanwhile is told apart. */
let endings = 0;

/**
 * Ends the streams of a user in an organization, of everyone in it (without `userId`) or of a user
 * everywhere (without `organizationId`): call it once what they may see has changed, after the
 * commit and before the change is announced. Ending one too many is harmless: it opens again.
 */
export function endStreams(
	whose: { organizationId: string; userId?: string } | { userId: string; organizationId?: string },
) {
	endings++;
	const { organizationId, userId } = whose;
	for (const stream of open) {
		if (organizationId !== undefined && stream.organizationId !== organizationId) continue;
		if (userId !== undefined && stream.userId !== userId) continue;
		stream.end();
	}
}

/**
 * `body` as it comes, until `end()` ends it: at once, or after its first answer if that's still to
 * come, as a client that never got one gives up instead of asking again. `closed` runs once, however
 * it ends.
 */
function endable(body: ReadableStream<Uint8Array>, closed: () => void) {
	const reader = body.getReader();
	let controller!: ReadableStreamDefaultController<Uint8Array>;
	let answered = false;
	let ending = false;
	let ended = false;
	const finish = (how?: () => void) => {
		if (ended) return;
		ended = true;
		how?.();
		closed();
	};
	const end = () => {
		ending = true;
		if (!answered) return;
		finish(() => {
			controller.enqueue(ASK_AGAIN);
			controller.close();
		});
		// SvelteKit aborts the live query's request, which stops its watching (`answering()`, `live.ts`).
		void reader.cancel().catch(() => {});
	};
	const readable = new ReadableStream<Uint8Array>(
		{
			start: (own) => void (controller = own),
			async pull() {
				try {
					const { done, value } = await reader.read();
					if (done) return finish(() => controller.close());
					if (ended) return;
					controller.enqueue(value);
					answered = true;
					if (ending) end();
				} catch (error) {
					finish(() => controller.error(error));
				}
			},
			cancel(reason) {
				finish();
				return reader.cancel(reason);
			},
		},
		// Nothing read ahead: what isn't sent yet when it ends stays unsent.
		{ highWaterMark: 0 },
	);
	return { readable, end };
}

/** Keeps each live query's stream while it's open, for `endStreams()` (see the module's comment). */
export const handleStreams: Handle = async ({ event, resolve }) => {
	const before = endings;
	const response = await resolve(event);
	const type = response.headers.get("content-type");
	if (!response.body || !type?.startsWith("text/event-stream")) return response;

	const forget = () => {
		clearTimeout(life);
		open.delete(stream);
	};
	const { readable, end } = endable(response.body, forget);
	const { user, tenant } = event.locals;
	const stream: OpenStream = { userId: user?.id, organizationId: tenant?.organizationId, end };
	const life = setTimeout(end, STREAM_LIFE * (0.9 + Math.random() * 0.2));
	open.add(stream);
	event.request.signal.addEventListener("abort", forget, { once: true });
	// Someone's access changed while this one was let in: it may have been theirs.
	if (endings !== before) end();
	return new Response(readable, response);
};
