/** What a push message says, whichever way it goes: to a browser (`browser.ts`) or an app (`apple.ts`). */
export interface PushMessage {
	title: string;
	body: string;
	/** The path it opens. */
	path: string;
	/** One with the same tag takes its place, instead of showing beside it. */
	tag: string;
	locale: string;
}

/** What became of one: `"gone"` when nobody is at that address any more, so the caller forgets it. */
export type Outcome = "sent" | "gone";

/** How long a push service keeps a message for a phone that is off, in seconds. */
export const KEEP_FOR = 24 * 60 * 60;
/** How long to wait for a push service, in milliseconds. */
export const WAIT_FOR = 10_000;

/** A push service takes 4 KB at most. */
const LONGEST_BODY = 500;

export const shorten = (body: string) =>
	body.length > LONGEST_BODY ? `${body.slice(0, LONGEST_BODY - 1)}…` : body;
