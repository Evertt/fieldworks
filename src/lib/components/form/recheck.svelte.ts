import type { RemoteForm } from "$app/server";
import type { Attachment } from "svelte/attachments";
import { on } from "svelte/events";

type Checked = Pick<RemoteForm<never, unknown>, "submitted" | "validate" | "pending">;

/**
 * For a form with a preflight schema. Kit keeps server issues and replaces local ones
 * with the rules for the current values, including rules that depend on another field.
 * Never send another request while editing. If input changes during submission, wait for
 * its reply before validating the newer input.
 */
export function recheck(form: Checked): Attachment<HTMLFormElement> {
	return (element) => {
		let edited = $state(0);
		let checked = 0;
		$effect(() => {
			if (form.pending || edited === checked) return;
			checked = edited;
			if (form.submitted) void form.validate({ preflightOnly: true });
		});
		return on(element, "input", () => {
			if (form.submitted) edited++;
		});
	};
}
