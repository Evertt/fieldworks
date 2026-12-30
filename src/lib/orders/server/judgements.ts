import { ANTHROPIC_API_KEY } from "$app/env/private";
import Anthropic from "@anthropic-ai/sdk";
import * as v from "valibot";

import { getLocale } from "#lib/paraglide/runtime.js";
import { currentTenant } from "#lib/server/auth/index.ts";

/** Share in-flight calls and successful judgements. A rules fallback lasts one request. */
export function cacheJudgements<T>(ask: (content: string) => Promise<T | null>) {
	const known = new Map<string, Promise<T | null>>();
	return (input: object) => {
		const content = JSON.stringify(input);
		const key = JSON.stringify([currentTenant().organizationId, getLocale(), content]);
		const cached = known.get(key);
		if (cached) return cached;

		const pending = ask(content);
		if (known.size >= 128) known.delete(known.keys().next().value!);
		known.set(key, pending);
		function forget() {
			if (known.get(key) === pending) known.delete(key);
		}
		void pending.then((answer) => {
			if (answer === null) forget();
		}, forget);
		return pending;
	};
}

/**
 * After a call that failed, Claude isn't asked again for this long, by any workflow: the rules answer
 * at once, where each reader would otherwise wait for the timeout and its retry.
 */
export const PAUSE_AFTER_FAILURE_MS = 5 * 60_000;
let pausedUntil = 0;

/** Each workflow owns its prompt and cache. Only complete, validated answers can be reused. */
export function claudeJudgements<T>({
	task,
	system,
	schema,
	answer,
}: {
	task: string;
	system: string;
	schema: Record<string, unknown>;
	answer: v.GenericSchema<unknown, T>;
}) {
	const ask = cacheJudgements(async (content) => {
		if (Date.now() < pausedUntil) return null;
		let response: Anthropic.Message;
		try {
			const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY, timeout: 25_000, maxRetries: 1 });
			response = await client.messages.create({
				model: "claude-haiku-5-5",
				max_tokens: 4000,
				output_config: { effort: "medium", format: { type: "json_schema", schema } },
				system,
				messages: [{ role: "user", content }],
			});
		} catch (error) {
			pausedUntil = Date.now() + PAUSE_AFTER_FAILURE_MS;
			console.warn(`${task}: Claude unavailable, the rules answer for now`, error);
			return null;
		}
		// An answer that's no use says nothing of the next one: no pause.
		try {
			if (response.stop_reason !== "end_turn") return null;
			const text = response.content.find((block) => block.type === "text")?.text;
			if (!text) return null;
			const result = v.safeParse(answer, JSON.parse(text));
			return result.success ? result.output : null;
		} catch (error) {
			console.warn(`${task}: Claude's answer was unreadable, the rules answer`, error);
			return null;
		}
	});
	return (input: object) => (ANTHROPIC_API_KEY ? ask(input) : null);
}
