/**
 * The forms sent without SvelteKit's enhancement (signing out), which the
 * browser would post to the bundle: sent to the server, and the page it redirects to loaded afresh.
 */
import { forgetAnswers } from "./offline.ts";
import { fetchBackend } from "./transport.ts";

export function sendPlainForms() {
	addEventListener("submit", (event) => {
		const form = event.target;
		// An enhanced form's own listener has taken it already.
		if (event.defaultPrevented || !(form instanceof HTMLFormElement) || form.method !== "post")
			return;
		const action = new URL(form.action, location.href);
		if (action.origin !== location.origin || !action.search.startsWith("?/remote=")) return;
		event.preventDefault();
		const fields = [...new FormData(form, event.submitter)].filter(
			(field): field is [string, string] => typeof field[1] === "string",
		);
		void (async () => {
			const response = await fetchBackend(action.pathname + action.search, {
				method: "POST",
				headers: { "content-type": "application/x-www-form-urlencoded", accept: "text/html" },
				body: new URLSearchParams(fields).toString(),
			});
			await forgetAnswers().catch(() => {});
			// Not `assign()`: "back" would show the pages of who signed out.
			location.replace(response.headers.get("location") ?? "/");
		})();
	});
}
