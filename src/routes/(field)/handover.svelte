<!-- A native modal makes the entire private page inert, including keyboard
     navigation and controls portalled into the body. Owned by the field shell. -->
<script lang="ts">
	import { beforeNavigate } from "$app/navigation";
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import LockKeyholeIcon from "@lucide/svelte/icons/lock-keyhole";
	import { onMount, tick, untrack } from "svelte";

	import FormField from "#lib/components/form/form-field.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import { statusOf } from "#lib/errors/classify.ts";
	import { VisitDocument, WorkSignature } from "#lib/orders/components.ts";
	import { signInPerson } from "#lib/orders/remotes.ts";

	import SignOutButton from "../sign-out-button.svelte";
	import type { Transfer, provideHandover } from "./handover.svelte.ts";
	import { completeVisit, resumeFieldWork } from "./my/portal.remote.ts";

	let { handover }: { handover: ReturnType<typeof provideHandover> } = $props();
	const transfer = $derived(handover.active);
	let dialog: HTMLDialogElement;
	let pending = $state(false);
	let unlock = $state(false);
	let wrong = $state(0);
	let code = $state("");
	let problem = $state("");
	let signature = $state("");
	let signerName = $state("");
	let confirmed = $state(false);
	type Receipt = { number: string; delivered?: boolean | null };
	let receipt = $state.raw<Receipt>();
	let uncertain = $state.raw<() => Promise<Receipt>>();
	let refused = $state(false);

	function protect(element: HTMLDialogElement) {
		dialog = element;
		signerName = untrack(() => handover.active?.contact ?? "");
		element.showModal();
		element.focus({ preventScroll: true });
		element.scrollTop = 0;
		return () => element.close();
	}

	function returnPhone() {
		if (!handover.locked || pending) return;
		unlock = true;
		code = "";
		signature = "";
		confirmed = false;
		problem = "";
		void tick().then(() => dialog?.scrollTo(0, 0));
	}

	beforeNavigate(({ cancel, willUnload }) => {
		if (!handover.locked || willUnload) return;
		cancel();
		returnPhone();
	});
	onMount(() => {
		handover.restore();
		const hide = () => {
			if (document.hidden) returnPhone();
		};
		document.addEventListener("visibilitychange", hide);
		return () => document.removeEventListener("visibilitychange", hide);
	});

	function confirmation(current: Transfer, signature: string, signerName: string) {
		const {
			operation,
			review: { revision },
		} = current;
		if (current.kind === "correction") {
			const { number, token } = current;
			return async () =>
				signInPerson({ number, token, operation, revision, signature, signerName });
		}
		const { input, engineerSignature } = current;
		return async () =>
			completeVisit({
				...input,
				operation,
				revision,
				signoff: { engineerSignature, signerName, signature },
			});
	}
	async function submit() {
		if (!transfer || pending || refused || receipt) return;
		if (!uncertain && !(signature && confirmed && signerName.trim())) return;
		const send = uncertain ?? confirmation(transfer, signature, signerName.trim());
		pending = true;
		problem = "";
		// Never surface a private server failure on the customer screen.
		await ran(async () => {
			try {
				receipt = await send();
				uncertain = undefined;
			} catch (error) {
				const status = statusOf(error);
				if (status && status >= 400 && status < 500) {
					refused = true;
					uncertain = undefined;
					problem =
						transfer?.kind === "correction"
							? m.portal_correction_changed()
							: m.portal_visit_changed();
				} else {
					uncertain = send;
					problem = m.portal_visit_unconfirmed();
				}
			}
		});
		pending = false;
		await tick();
		dialog?.scrollTo(0, 0);
	}

	async function resume() {
		if (pending || !transfer || wrong >= 5) return;
		if (transfer.code !== code) {
			wrong++;
			problem = m.portal_visit_code_wrong();
			code = "";
			return;
		}
		pending = true;
		const verified = await ran(() => resumeFieldWork(transfer.owner));
		pending = false;
		if (!verified) {
			problem = m.portal_visit_offline();
			return;
		}
		const done = !!receipt;
		const { returned } = transfer;
		// Only reveal and focus the receipt after the online identity check.
		dialog.close();
		handover.finish();
		unlock = false;
		receipt = undefined;
		uncertain = undefined;
		refused = false;
		signature = "";
		confirmed = false;
		signerName = "";
		code = "";
		problem = "";
		wrong = 0;
		await tick();
		returned(done);
	}
</script>

{#if handover.locked}
	<dialog
		{@attach protect}
		data-customer-handover
		data-back-closes
		class="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-background p-0 text-foreground outline-none backdrop:bg-background before:sticky before:top-0 before:z-10 before:block before:h-[var(--safe-area-top,0px)] before:bg-background"
		aria-label={m.portal_visit_yours()}
		oncancel={(event) => {
			event.preventDefault();
			returnPhone();
		}}
	>
		<div
			class="mx-auto flex min-h-full max-w-xl flex-col gap-5 px-5 pt-6 pb-[calc(var(--safe-area-bottom,0px)+2.5rem)]"
		>
			{#if !transfer || unlock}
				<LockKeyholeIcon class="mt-8 size-9 text-primary" />
				<h1 class="text-2xl font-bold">{m.portal_visit_unlock()}</h1>
				{#if transfer && wrong < 5}
					<FormField
						label={m.portal_visit_code()}
						issues={undefined}
						description={m.portal_visit_unlock_hint()}
					>
						{#snippet children({ id })}
							<Input
								{id}
								type="password"
								autocomplete="off"
								inputmode="numeric"
								maxlength={6}
								bind:value={code}
							/>
						{/snippet}
					</FormField>
					{#if problem}<p role="alert" class="text-destructive">{problem}</p>{/if}
					<Button onclick={resume} disabled={pending || code.length !== 6} class="min-h-12"
						>{m.portal_visit_back()}</Button
					>
				{:else}
					<p>{m.portal_visit_interrupted()}</p>
					<SignOutButton />
				{/if}
			{:else if receipt}
				<CircleCheckIcon class="mt-8 size-12 text-success" />
				<h1 class="text-2xl font-bold">{m.portal_visit_received()}</h1>
				<p>{m.portal_visit_sent({ number: receipt.number })}</p>
				{#if transfer.kind === "completion" && receipt.delivered !== true && transfer.review.destinations.length}
					<p class="text-sm">{m.portal_visit_cannot_send()}</p>
				{/if}
				<Button class="min-h-12" onclick={returnPhone}>{m.portal_visit_back()}</Button>
			{:else if pending}
				<p class="mt-8 font-medium" role="status">{m.portal_visit_sending()}</p>
			{:else if refused || uncertain}
				<p class="mt-8 font-medium" role="alert">{problem}</p>
				{#if uncertain}<Button class="min-h-12" onclick={submit}>{m.portal_visit_retry()}</Button
					>{/if}
				<Button class="min-h-12" variant="outline" onclick={returnPhone}
					>{m.portal_visit_back()}</Button
				>
			{:else}
				<p class="text-sm font-semibold text-primary">{m.portal_visit_yours()}</p>
				<VisitDocument document={transfer.review.document} showPhotos />
				{#if transfer.kind === "completion"}<section
						class="flex flex-col gap-2 rounded-xl bg-card p-4 text-sm"
					>
						<h3 class="font-semibold">{m.portal_visit_future()}</h3>
						<p>{m.portal_visit_unknown()}</p>
						<h3 class="mt-2 font-semibold">{m.portal_visit_to()}</h3>
						{#each transfer.review.destinations as address (address)}
							<p class="wrap-anywhere">{address}</p>
						{:else}<p>{m.portal_visit_no_copy()}</p>{/each}
					</section>{/if}
				<p class="font-medium">{transfer.review.document.scope}</p>
				<FormField label={m.portal_signed_by()} issues={undefined}>
					{#snippet children({ id })}<Input
							{id}
							bind:value={signerName}
							autocomplete="off"
							maxlength={200}
						/>{/snippet}
				</FormField>
				<WorkSignature name={signerName.trim()} bind:ink={signature} bind:accepted={confirmed} />
				<Button
					class="h-auto min-h-12 whitespace-normal"
					disabled={!confirmed || !signature || !signerName.trim()}
					onclick={submit}
					>{transfer.kind === "completion"
						? m.portal_visit_sign()
						: m.portal_correction_sign()}</Button
				>
				<Button class="min-h-12" variant="outline" onclick={returnPhone}
					>{m.portal_visit_edit()}</Button
				>
			{/if}
		</div>
	</dialog>
{/if}
