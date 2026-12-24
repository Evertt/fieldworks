<script lang="ts">
	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatDateTime } from "#lib/i18n/index.ts";

	import {
		getOfficeThread,
		getFieldThread,
		postOfficeMessage,
		postFieldMessage,
	} from "./messages.remote.ts";

	let { number, field = false }: { number: string; field?: boolean } = $props();
	// Not a `$derived` that picks the query: with one, going back and forth between the order and its
	// edit form could leave the page waiting forever (`edit-forms.test.ts`).
	const read = () => (field ? getFieldThread(number) : getOfficeThread(number));
	const thread = $derived(await read());
	const form = $derived((field ? postFieldMessage : postOfficeMessage).for(number));
	refreshOnRecordChange(
		() => ({ type: "order", id: thread.orderId, stream: "thread" }),
		() => read().refresh(),
	);
</script>

<Card.Root class="print:hidden">
	<Card.Header
		><Card.Title>{m.orders_chat_title()}</Card.Title><Card.Description
			>{m.orders_chat_private()}</Card.Description
		></Card.Header
	>
	<Card.Content class="space-y-4">
		<form
			class="space-y-2"
			{...form.enhance(async ({ element, submit }) => {
				const sent = new FormData(element).get("text");
				if ((await submitted(submit)) && sent === new FormData(element).get("text"))
					element.reset();
			})}
		>
			<input {...form.fields.number.as("hidden", number)} />
			<TextField field={form.fields.text} label={m.orders_chat_message()} multiline />
			<SubmitButton pending={form.pending}>{m.orders_chat_send()}</SubmitButton>
		</form>
		{#if thread.messages.length}
			<ol class="max-h-96 space-y-3 overflow-y-auto" aria-live="polite">
				{#each thread.messages as message (message.id)}
					<li
						class={[
							"rounded-lg border p-3 text-sm",
							message.field === field ? "ml-4 bg-muted" : "mr-4",
						]}
					>
						<p class="text-xs text-muted-foreground">
							<strong>{message.name}</strong> · {message.field
								? m.orders_chat_field()
								: m.orders_chat_office()} · {formatDateTime(message.at)}
						</p>
						<p class="mt-1 break-words whitespace-pre-wrap">{message.text}</p>
					</li>
				{/each}
			</ol>
		{/if}
	</Card.Content>
</Card.Root>
