<!--
	@component
	"Notifications on this device", on the account page: turns push messages on and off in this browser
	(`push.ts`), or says what stands in the way (an iPhone wants the site on its Home Screen first).
	Nothing where the server sends none (`PUSH_KEYS`). Not for the mobile app, whose webview can't have
	them.
-->
<script lang="ts">
	import { onMount } from "svelte";
	import { toast } from "svelte-sonner";

	import { brand } from "#lib/brand.ts";
	import { ran } from "#lib/components/form/submitted.ts";

	import { getPushSettings, testPush } from "./push.remote.ts";
	import { pushEndpoint, type PushState, pushState, turnOffPush, turnOnPush } from "./push.ts";

	const id = $props.id();
	const { publicKey, userId } = $derived(await getPushSettings());

	/** Known once in the browser. */
	let push = $state<PushState>();
	let pending = $state(false);

	onMount(async () => {
		push = await pushState(userId);
	});

	async function change(work: () => Promise<unknown>) {
		pending = true;
		await ran(work, m.common_push_failed());
		push = await pushState(userId);
		pending = false;
	}

	async function test() {
		const endpoint = await pushEndpoint();
		if (!endpoint) return;
		if (await ran(testPush(endpoint), m.common_push_failed())) toast.success(m.common_push_sent());
	}

	const explanations: Partial<Record<PushState, () => string>> = {
		install: () => m.common_push_install({ app: brand.name }),
		unsupported: m.common_push_unsupported,
		blocked: () => m.common_push_blocked({ app: brand.name }),
	};
	const explanation = $derived(push && explanations[push]);
</script>

{#if publicKey}
	<Card.Root data-push={push}>
		<Card.Header>
			<Card.Title>{m.common_push_title()}</Card.Title>
			<Card.Description>{m.common_push_description({ app: brand.name })}</Card.Description>
		</Card.Header>
		<Card.Content class="flex flex-col gap-4">
			{#if explanation}
				<p class="text-sm">{explanation()}</p>
			{:else}
				<Field.Field orientation="horizontal">
					<Field.FieldLabel for="{id}-on">{m.common_push_switch()}</Field.FieldLabel>
					<Switch
						id="{id}-on"
						disabled={!push || pending}
						bind:checked={
							() => push === "on",
							(on) => void change(on ? () => turnOnPush({ publicKey, userId }) : turnOffPush)
						}
					/>
				</Field.Field>
				{#if push === "on"}
					<Button variant="outline" disabled={pending} onclick={test}>{m.common_push_test()}</Button
					>
				{/if}
			{/if}
		</Card.Content>
	</Card.Root>
{/if}
