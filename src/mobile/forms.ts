/**
 * The forms sent without SvelteKit's enhancement (signing out, switching organization), which the
 * browser would post to the bundle: sent to the server, and the page it redirects to loaded afresh.
 *
 * Whichever page a form is on, it's sent to the login page: the address names the remote function, the
 * server takes it there from anyone, signed in or not, and the native side needs to let only that
 * one through (a list of the pages missed the planner's and the modules', where signing out did nothing).
 */
import { forgetAnswers } from "./offline.ts";
import { fetchBackend } from "./transport.ts";

/** Also in `src-tauri/src/backend.rs`. */
const FORM_PAGE = "/login";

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
			const response = await fetchBackend(FORM_PAGE + action.search, {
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
