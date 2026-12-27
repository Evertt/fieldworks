<!-- Engineer-only review. A prepared copy is deliberately not reactive to the live
     job. The server compares it again at handover and on submission. -->
<script lang="ts">
	import { beforeNavigate } from "$app/navigation";
	import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
	import XIcon from "@lucide/svelte/icons/x";
	import { watch } from "runed";
	import { tick } from "svelte";
	import { toast } from "svelte-sonner";
	import * as v from "valibot";

	import FormField from "#lib/components/form/form-field.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import { statusOf } from "#lib/errors/classify.ts";
	import { formatMinutes } from "#lib/i18n/index.ts";
	import { VisitDocument } from "#lib/orders/components.ts";
	import { WorkSignature } from "#lib/orders/components.ts";
	import { email } from "#lib/schema.ts";

	import {
		currentHandover,
		type Review,
		type VisitRequest,
		type Confirmation,
	} from "../../handover.svelte.ts";
	import { completeVisit, prepareVisit } from "../portal.remote.ts";

	let {
		orderId,
		customerId,
		owner,
		address,
		contact,
		blocked,
		workHref,
		ondone,
	}: {
		orderId: number;
		customerId: number;
		owner: string;
		address: string | null;
		contact: string | null;
		blocked: boolean;
		workHref: string;
		ondone?: () => void;
	} = $props();
	const handover = currentHandover();
	let review = $state.raw<Review>();
	let request = $state.raw<VisitRequest>();
	let result = $state("");
	let mail = $state(false);
	let extra = $state("");
	let recipients = $state<string[]>([]);
	let pending = $state(false);
	let problem = $state("");
	let engineer = $state("");
	let accepted = $state(false);
	let code = $state("");
	let unsigned = $state(false);
	let reason = $state("");
	let uncertain = $state.raw<Confirmation>();
	let top: HTMLElement;
	let changed = $state<string[]>([]);
	watch.pre([() => unsigned, () => reason], () => {
		engineer = "";
		accepted = false;
	});
	watch.pre(
		() => blocked,
		() => {
			if (blocked && !uncertain) clear();
		},
	);
	const eligible = $derived(
		!blocked && !!engineer && accepted && (unsigned ? !!reason.trim() : /^\d{6}$/.test(code)),
	);
	function clear() {
		review = undefined;
		request = undefined;
		code = "";
		engineer = "";
		accepted = false;
		uncertain = undefined;
	}
	function back() {
		clear();
		problem = "";
		changed = [];
		void focusTop();
	}
	async function focusTop() {
		await tick();
		if (!top?.isConnected) return;
		top.scrollIntoView({ block: "start" });
		top.focus({ preventScroll: true });
	}
	function add() {
		const parsed = v.safeParse(email(), extra);
		if (!parsed.success) {
			problem = m.validation_email_invalid();
			return;
		}
		if (!recipients.includes(parsed.output)) recipients.push(parsed.output);
		problem = "";
		extra = "";
	}
	async function check() {
		if (pending || blocked) return;
		const input = {
			id: orderId,
			customerId,
			result: result.trim(),
			recipients: [...recipients],
			...(mail && address ? { address } : {}),
		};
		pending = true;
		problem = "";
		changed = [];
		const success = await ran(async () => {
			const checked = await prepareVisit(input);
			if (checked.blockers.some((item) => item.section === "result")) {
				problem = m.portal_review_missing_result();
				return;
			}
			request = input;
			review = checked;
		});
		if (!success) problem = m.portal_visit_offline();
		pending = false;
		await focusTop();
	}
	async function finish() {
		if (!review || !request || pending || blocked || (!eligible && !uncertain)) return;
		pending = true;
		problem = "";
		const checked = review;
		const input = request;
		const success = await ran(async () => {
			if (!uncertain) {
				const fresh = await prepareVisit(input);
				if (blocked || review !== checked || !eligible) return;
				if (fresh.revision !== checked.revision || fresh.blockers.length) {
					changed = fresh.document.sections
						.filter(
							(part, i) => JSON.stringify(part) !== JSON.stringify(checked.document.sections[i]),
						)
						.map((part) => part.heading);
					clear();
					problem = m.portal_visit_changed();
					return;
				}
			}
			if (unsigned) {
				const args = uncertain ?? {
					...input,
					revision: checked.revision,
					operation: crypto.randomUUID(),
					signoff: {
						engineerSignature: engineer,
						signerName: null,
						signature: null,
						unsignedReason: reason.trim(),
					},
				};
				try {
					const saved = await completeVisit(args);
					clear();
					if (saved.delivered === false || (saved.replayed && checked.destinations.length))
						toast.warning(m.portal_visit_cannot_send());
					else toast.success(m.portal_job_completed());
					pending = false;
					ondone?.();
				} catch (error) {
					const status = statusOf(error);
					if (!status || status >= 500) {
						uncertain = args;
						problem = m.portal_visit_unconfirmed();
						return;
					}
					clear();
					throw error;
				}
			} else {
				const completed = ondone;
				handover.open({
					kind: "completion",
					review: checked,
					input,
					operation: crypto.randomUUID(),
					contact: contact ?? "",
					owner,
					code,
					engineerSignature: engineer,
					returned: (complete) => {
						if (complete) completed?.();
						else back();
					},
				});
				clear();
			}
		});
		if (!success) {
			clear();
			problem = m.portal_visit_again();
		}
		pending = false;
		if (!handover.locked) await focusTop();
	}
	beforeNavigate(({ cancel, shallow }) => {
		if (!shallow && !handover.locked && (engineer || pending || uncertain)) {
			cancel();
			problem = uncertain ? m.portal_visit_unconfirmed() : m.portal_discard_signatures_title();
			void focusTop();
		}
	});
</script>

<section
	class="flex scroll-mt-32 flex-col gap-5 outline-none"
	bind:this={top}
	tabindex="-1"
	data-visit-review
>
	{#if problem}
		<div class="rounded-xl bg-warning/10 p-4 text-sm font-medium" role="alert">
			{problem}
			{#each changed as heading, index (index)}<p class="mt-1 wrap-anywhere">{heading}</p>{/each}
			{#if engineer && !uncertain && !pending}<Button class="mt-3" variant="outline" onclick={back}
					>{m.portal_discard_signatures()}</Button
				>{/if}
		</div>
	{/if}
	{#if uncertain}
		<Button disabled={pending} onclick={finish}>{m.portal_visit_retry()}</Button>
	{:else if !review}
		<fieldset disabled={pending} class="flex min-w-0 flex-col gap-5">
			<FormField
				label={m.portal_visit_result()}
				description={m.portal_visit_result_hint()}
				issues={undefined}
			>
				{#snippet children({ id })}
					<Textarea
						{id}
						rows={3}
						maxlength={1000}
						bind:value={result}
						oninput={() => {
							if (problem === m.portal_review_missing_result()) problem = "";
						}}
					/>
				{/snippet}
			</FormField>
			<section class="flex flex-col gap-3 border-t pt-4">
				<h3 class="font-semibold">{m.portal_visit_to()}</h3>
				{#if address}
					<Label class="min-h-11 gap-3 wrap-anywhere"
						><Checkbox bind:checked={mail} />{address}</Label
					>
				{/if}
				{#each recipients as recipient (recipient)}
					<div class="flex items-center justify-between gap-2 wrap-anywhere">
						{recipient}
						<Button
							variant="ghost"
							size="icon"
							aria-label={m.portal_visit_remove({ address: recipient })}
							onclick={() => (recipients = recipients.filter((value) => value !== recipient))}
							><XIcon /></Button
						>
					</div>
				{/each}
				{#if recipients.length < 10}
					<FormField label={m.portal_visit_recipient()} issues={undefined}>
						{#snippet children({ id })}<Input
								{id}
								type="email"
								autocomplete="off"
								bind:value={extra}
							/>{/snippet}
					</FormField>
					{#if extra.trim()}<Button variant="outline" onclick={add}>{m.portal_visit_add()}</Button
						>{/if}
				{/if}
				<p class="text-sm text-muted-foreground">{m.orders_mail_access()}</p>
			</section>
			<Button
				class="h-auto min-h-12 whitespace-normal"
				disabled={pending || !!extra.trim()}
				onclick={check}>{m.portal_visit_continue()}<ArrowRightIcon /></Button
			>
		</fieldset>
	{:else if review.blockers.length}
		<h3 class="font-semibold">{m.portal_visit_needed()}</h3>
		{#each review.blockers as block (block)}<p>{block.message}</p>{/each}
		<Button href={workHref}>{m.portal_visit_route()}</Button>
		<Button variant="outline" onclick={back}>{m.portal_visit_again()}</Button>
	{:else}
		<VisitDocument document={review.document} showPhotos />
		<section class="flex flex-col gap-2 rounded-xl bg-muted p-4 text-sm">
			<h3 class="font-semibold">
				{review.labour.typed ? m.orders_time_entered() : m.orders_time_total()} · {formatMinutes(
					review.labour.minutes,
				)}
			</h3>
			<p>{review.labour.typed ? m.portal_visit_entered() : m.orders_time_return_hint()}</p>
			<h3 class="mt-2 font-semibold">{m.portal_visit_future()}</h3>
			<p>{m.portal_visit_unknown()}</p>
			<h3 class="mt-2 font-semibold">{m.portal_visit_to()}</h3>
			{#each review.destinations as recipient (recipient)}<p class="wrap-anywhere">
					{recipient}
				</p>{:else}<p>
					{m.portal_visit_no_copy()}
				</p>{/each}
		</section>
		<Button variant="outline" disabled={pending} onclick={back}>{m.portal_visit_edit()}</Button>
		<fieldset disabled={pending} class="flex min-w-0 flex-col gap-4 border-t pt-4">
			<legend class="mb-2 font-semibold">{m.portal_engineer_signature()}</legend>
			<Label class="min-h-11 gap-3"><Checkbox bind:checked={unsigned} />{m.portal_unsigned()}</Label
			>
			{#if unsigned}
				<FormField
					label={m.portal_unsigned_reason()}
					description={m.portal_unsigned_reason_description()}
					issues={undefined}
				>
					{#snippet children({ id })}<Textarea {id} maxlength={300} bind:value={reason} />{/snippet}
				</FormField>
			{:else}
				<FormField
					label={m.portal_visit_code()}
					description={m.portal_visit_code_hint()}
					issues={undefined}
				>
					{#snippet children({ id })}<Input
							{id}
							type="password"
							maxlength={6}
							autocomplete="off"
							inputmode="numeric"
							bind:value={code}
						/>{/snippet}
				</FormField>
			{/if}
			{#key unsigned ? reason : "signed"}
				<WorkSignature
					name={review.engineerName}
					label={m.portal_engineer_signature_pad()}
					bind:ink={engineer}
					bind:accepted
				/>
			{/key}
			<Button
				class="h-auto min-h-12 whitespace-normal"
				disabled={pending || !eligible}
				onclick={finish}
			>
				{unsigned ? m.portal_visit_confirm() : m.portal_visit_handover()}
			</Button>
		</fieldset>
	{/if}
</section>
