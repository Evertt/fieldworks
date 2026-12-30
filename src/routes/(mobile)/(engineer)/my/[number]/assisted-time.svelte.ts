import { tick } from "svelte";
import { toast } from "svelte-sonner";
import type { Attachment } from "svelte/attachments";

import { ran } from "#lib/components/form/submitted.ts";
import { assistedTimeSchema } from "#lib/orders/index.ts";
import { visitForm } from "#lib/shells/engineer/visit-edits.svelte.ts";

import { checkAssistedTime, saveAssistedTime } from "../engineer.remote.ts";

interface Proposal {
	orderId: () => number;
	review: () => string | undefined;
	canSave?: () => boolean;
	saved: () => void;
	discard: () => void;
}

/** One key for the submitted values, kept for an explicit retry. The proposal
 * alone never blocks completion. Only a save the engineer started can do that. */
export function assistedTime(proposal: Proposal) {
	const form = $derived(
		saveAssistedTime.for(String(proposal.orderId())).preflight(assistedTimeSchema),
	);
	let attempt = $state.raw<{ orderId: number; timeReview: string; clientKey: string }>();
	let last: { values: string; clientKey: string; timeReview: string } | undefined;

	function finish(done: () => void) {
		const sent = attempt;
		attempt = undefined;
		last = undefined;
		if (sent?.orderId === proposal.orderId() && form.element?.isConnected) done();
	}

	const canSave = () => proposal.canSave?.() ?? true;
	const edit = visitForm({
		canSave,
		label: m.orders_time_title,
		beforeCompletion: true,
		verifyBeforeDiscard: true,
		dirty: () => !!attempt,
		pending: () => form.pending,
		checkSaved: async () => {
			if (attempt && (await checkAssistedTime(attempt))) finish(proposal.saved);
		},
		discard() {
			attempt = undefined;
			last = undefined;
			proposal.discard();
		},
	});

	// Kit snapshots FormData before calling enhance. Include the key in that same
	// snapshot, even for a retry initiated by the unsaved-work prompt.
	const register: Attachment<HTMLFormElement> = (element) => {
		const release = edit.register(element);
		function identify({ formData }: FormDataEvent) {
			const review = attempt?.timeReview ?? proposal.review();
			if (!review) return;
			formData.set(form.fields.timeReview.as("hidden", review).name, review);
			const values = JSON.stringify([...formData]);
			if (last?.values !== values)
				last = { values, clientKey: crypto.randomUUID(), timeReview: review };
			formData.set(form.fields.clientKey.as("hidden", last.clientKey).name, last.clientKey);
		}
		element.addEventListener("formdata", identify);
		return () => {
			element.removeEventListener("formdata", identify);
			release?.();
		};
	};

	return {
		register,
		get form() {
			return form;
		},
		get pending() {
			return form.pending > 0 || edit.checking;
		},
		get outstanding() {
			return !!attempt || form.pending > 0 || edit.checking;
		},
		get checking() {
			return edit.checking;
		},
		uncertain: edit.uncertain,
		checkSaved: edit.checkSaved,
		async save(submit: () => Promise<boolean>) {
			if (!last || !canSave() || form.pending > 1 || edit.uncertain()) return;
			const sent = {
				orderId: proposal.orderId(),
				timeReview: last.timeReview,
				clientKey: last.clientKey,
			};
			attempt = sent;
			let stale = false;
			const accepted = await edit.save(async () => {
				const ok = await submit();
				stale = !ok && !!form.fields.timeReview.issues()?.length;
				return ok;
			});
			if (accepted) finish(proposal.saved);
			// A stale response has no page refresh. Reconcile and offer the latest
			// visit for review, leaving ordinary validation errors in the editor.
			if (stale)
				await ran(async () => {
					const recorded = await checkAssistedTime(sent);
					await tick();
					finish(
						recorded
							? proposal.saved
							: () => {
									proposal.discard();
									toast.info(m.common_save_changed());
								},
					);
				});
		},
	};
}
