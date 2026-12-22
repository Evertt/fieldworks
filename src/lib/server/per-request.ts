import { getRequestEvent } from "$app/server";

import { currentRun } from "./auth/runs.ts";

/**
 * `find`, run once per request, and once per run in another tenant (`./auth/runs.ts`): later calls
 * in it get its first answer (a promise too, so a remote function's gate and its handler share one
 * lookup).
 */
export function perRequest<T>(find: () => T): () => T {
	const answers = new WeakMap<object, T>();
	return () => {
		const scope = currentRun() ?? getRequestEvent();
		if (!answers.has(scope)) answers.set(scope, find());
		return answers.get(scope)!;
	};
}
