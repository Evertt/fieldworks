<!--
	@component
	Calling and emailing a customer from a phone page, and texting them with `text`: large buttons
	that open the phone's own apps.
-->
<script lang="ts">
	import MailIcon from "@lucide/svelte/icons/mail";
	import MessageSquareIcon from "@lucide/svelte/icons/message-square";
	import PhoneIcon from "@lucide/svelte/icons/phone";

	let { phone, email, text = false }: { phone: string; email: string; text?: boolean } = $props();
</script>

<div class={["grid gap-2", text ? "grid-cols-3" : "grid-cols-2"]} data-contact-buttons>
	<Button href={`tel:${phone}`} variant="outline" size="lg" class="h-12">
		<PhoneIcon data-icon="inline-start" />
		{m.portal_call()}
	</Button>
	{#if text}
		<Button href={`sms:${phone.replace(/[^+0-9]/g, "")}`} variant="outline" size="lg" class="h-12">
			<MessageSquareIcon data-icon="inline-start" />
			{m.orders_text_customer()}
		</Button>
	{/if}
	<Button href={`mailto:${email}`} variant="outline" size="lg" class="h-12">
		<MailIcon data-icon="inline-start" />
		{m.portal_email()}
	</Button>
</div>
