/**
 * Brings a refused form's first problem into view: on a long form the wrong field is often screens
 * above the submit button, where nothing seems to happen. `SubmitButton` puts it on itself, so a form
 * with one has it.
 *
 * It goes by the form's `pending` rather than its `enhance` callback, which doesn't run when the
 * browser's own check (`preflight`) refuses the input.
 */
import { tick } from "svelte";
import type { Attachment } from "svelte/attachments";

/** What a field that was refused marks: its control, or the `Field` around it. */
const PROBLEM = '[aria-invalid="true"], [data-invalid="true"], [data-slot="field-error"]';
/** What can take the focus. */
const CONTROL = ["input", "select", "textarea", "button", '[tabindex="0"]']
	.map((control) => `${control}:not([type="hidden"], [hidden], [tabindex="-1"], :disabled)`)
	.join(", ");
/**
 * Where a field of more than one control wants the focus (`data-problem-focus`), e.g. the button that
 * adds to its list, or a pad to draw on, with a `tabindex` of -1.
 */
const CHOSEN = "[data-problem-focus]:not(:disabled)";
const ERROR = '[data-slot="field-error"]';

function show(form: HTMLFormElement) {
	for (const problem of form.querySelectorAll<HTMLElement>(PROBLEM)) {
		// A control that submits a hidden input (a combobox) has what's focused beside it.
		const field = problem.closest<HTMLElement>('[data-slot="field"]');
		if (!field && problem.matches('[type="hidden"]')) continue;
		const within = (selector: string) =>
			problem.matches(selector) ? problem : field?.querySelector<HTMLElement>(selector);
		let target = within(CHOSEN) ?? within(CONTROL);
		if (!target && field) {
			// Nothing to correct it with (yet): what's wrong is read instead.
			target = within(ERROR);
			target?.setAttribute("tabindex", "-1");
		}
		// The control itself, not its field: a long list's error is far below the field's middle.
		(target ?? field ?? problem).scrollIntoView({ block: "center" });
		target?.focus({ preventScroll: true });
		return;
	}
}

/** On a form's submit button: shows the first problem once a submission is over (`pending`). */
export function toFirstProblem(pending: () => number | boolean): Attachment<HTMLElement> {
	return (button) => {
		let sent = false;
		$effect(() => {
			const sending = !!pending();
			if (sent && !sending) {
				void tick().then(() => {
					const { form } = button as HTMLButtonElement;
					if (form?.isConnected) show(form);
				});
			}
			sent = sending;
		});
	};
}
