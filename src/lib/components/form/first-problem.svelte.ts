/**
 * Brings a refused form's first problem into view: on a long form the wrong field is often screens
 * above the submit button, where nothing seems to happen. Put it on the form, beside its `enhance`:
 *
 * ```svelte
 * <form {...form.enhance(…)} {@attach toFirstProblem(() => form.pending)}>
 * ```
 *
 * `RecordForm` and `FormDialog` do. It goes by `pending` rather than the `enhance` callback, which
 * doesn't run when the browser's own check (`preflight`) refuses the input.
 */
import { tick } from "svelte";
import type { Attachment } from "svelte/attachments";
import { on } from "svelte/events";

/** What a field that was refused marks: its control, or the `Field` around it. */
const PROBLEM = '[aria-invalid="true"], [data-invalid="true"], [data-slot="field-error"]';
const CONTROL =
	'input:not([type="hidden"], [tabindex="-1"]), select, textarea, button, [tabindex="0"]';

function show(form: HTMLElement) {
	for (const problem of form.querySelectorAll<HTMLElement>(PROBLEM)) {
		// A control that submits a hidden input (a combobox) has what's focused beside it.
		const field = problem.closest<HTMLElement>('[data-slot="field"]');
		if (!field && problem.matches('[type="hidden"]')) continue;
		const place = field ?? problem;
		place.scrollIntoView({ block: "center" });
		const control = problem.matches(CONTROL) ? problem : place.querySelector<HTMLElement>(CONTROL);
		control?.focus({ preventScroll: true });
		return;
	}
}

/** Shows the form's first problem once a submission has been answered (`pending` is over). */
export function toFirstProblem(pending: () => number | boolean): Attachment<HTMLFormElement> {
	return (form) => {
		let sent = $state(false);
		$effect(() => {
			if (!sent || pending()) return;
			sent = false;
			void tick().then(() => {
				if (form.isConnected) show(form);
			});
		});
		return on(form, "submit", () => {
			sent = true;
		});
	};
}
