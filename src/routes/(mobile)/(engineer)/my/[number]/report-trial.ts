import type { recordReportTrial } from "../work-draft.remote.ts";

type Sample = Pick<Parameters<typeof recordReportTrial>[0], "event" | "mode" | "seconds">;

/**
 * Times how long an engineer in the pilot takes over a job's first work report, from the first input
 * until it's saved, and with how much help. Only counts leave the device, never the text.
 */
export class ReportTrial {
	#first: () => boolean;
	#send: (sample: Sample) => PromiseLike<unknown>;
	#finished = false;
	#started: number | undefined;
	#requested = false;
	#applied: string | undefined;
	#outlined = false;

	constructor(first: () => boolean, send: (sample: Sample) => PromiseLike<unknown>) {
		this.#first = first;
		this.#send = send;
	}

	reset() {
		this.#started = undefined;
		this.#applied = undefined;
		this.#requested = false;
		this.#outlined = false;
	}

	input() {
		if (!this.#finished && this.#first()) this.#started ??= performance.now();
	}

	request() {
		this.input();
		this.#requested = true;
	}

	dismiss() {
		this.#record("dismissed", "fallback");
	}

	apply(text: string) {
		this.input();
		this.#applied = text.trim();
		this.#outlined = false;
		this.#record("applied", "assisted");
	}

	outline(before: string, after: string) {
		this.#outlined = true;
		// Formatting unchanged wording isn't a correction by the engineer.
		if (this.#applied === before.trim()) this.#applied = after.trim();
	}

	/** How `text` came about, if it's timed. */
	mode(text: string): Sample["mode"] | undefined {
		if (this.#started === undefined || !this.#first()) return;
		if (this.#applied !== undefined) return text.trim() === this.#applied ? "assisted" : "edited";
		if (this.#requested) return "fallback";
		if (!this.#outlined) return "manual";
	}

	saved(mode?: Sample["mode"]) {
		if (mode) this.#record("saved", mode);
		this.#finished = true;
		this.reset();
	}

	#record(event: Sample["event"], mode: Sample["mode"]) {
		if (this.#started === undefined) return;
		const seconds = Math.min(3600, Math.round((performance.now() - this.#started) / 1000));
		this.#send({ event, mode, seconds }).then(undefined, () => {});
	}
}
