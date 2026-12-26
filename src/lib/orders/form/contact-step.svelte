<!--
	@component
	The first step of a new order on a phone: who it's for and where. A customer is searched by name,
	code or city; one with several sites asks which. What the site (or else the customer) says of its
	address and contact is then taken over, and shown with a way to call or mail them; "Change" corrects
	the contact for this order alone.
-->
<script lang="ts">
	import type { RemoteFormField } from "$app/server";
	import Building2Icon from "@lucide/svelte/icons/building-2";
	import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
	import MailIcon from "@lucide/svelte/icons/mail";
	import MapPinIcon from "@lucide/svelte/icons/map-pin";
	import PhoneIcon from "@lucide/svelte/icons/phone";
	import UserIcon from "@lucide/svelte/icons/user";
	import type { Component } from "svelte";

	import TextField from "#lib/components/form/text-field.svelte";

	import type { getOrderFormOptions } from "../order.remote.ts";

	type Options = Awaited<ReturnType<typeof getOrderFormOptions>>;

	let {
		fields,
		customers,
		sites,
		customer,
		site,
		oncustomer,
		onsite,
	}: {
		fields: Record<
			"customerId" | "siteId" | "contactName" | "contactPhone" | "contactEmail",
			RemoteFormField<string>
		>;
		customers: Options["customers"];
		/** The chosen customer's. */
		sites: Options["sites"];
		customer: Options["customers"][number] | undefined;
		site: Options["sites"][number] | undefined;
		/** Chooses a customer by id, or none (""). */
		oncustomer: (id: string) => void;
		/** Chooses one of their sites by id, or none (""). */
		onsite: (id: string) => void;
	} = $props();

	/** The most customers shown at once: the search finds the others. */
	const MOST = 25;

	let term = $state("");
	const words = $derived(term.toLowerCase().split(/\s+/).filter(Boolean));
	const found = $derived(
		customers.filter(({ name, code, city }) => {
			const text = `${name} ${code} ${city}`.toLowerCase();
			return words.every((word) => text.includes(word));
		}),
	);

	const refused = $derived(
		[fields.contactName, fields.contactPhone, fields.contactEmail].some(
			(field) => field.issues()?.length,
		),
	);
	let changing = $state(false);
	const editing = $derived(changing || refused);

	/** Whom to ask for, unless the order says otherwise: the site's contact, else the customer's. */
	const usual = $derived({
		name: site?.contactName || customer?.contactName || "",
		phone: site?.contactPhone || customer?.phone || "",
		email: site?.contactEmail || customer?.email || "",
	});
	const contact = $derived({
		name: fields.contactName.value() || usual.name,
		phone: fields.contactPhone.value() || usual.phone,
		email: fields.contactEmail.value() || usual.email,
	});
	const address = $derived(
		site
			? [site.address, [site.postalCode, site.city].filter(Boolean).join(" ")]
					.filter(Boolean)
					.join(" · ")
			: customer?.city,
	);

	function change() {
		fields.contactName.set(contact.name);
		fields.contactPhone.set(contact.phone);
		fields.contactEmail.set(contact.email);
		changing = true;
	}

	/** Keeps only what differs, so the order goes on following the site's own details. */
	function done() {
		const keep = (field: RemoteFormField<string>, own: string) => {
			if (field.value() === own) field.set("");
		};
		keep(fields.contactName, usual.name);
		keep(fields.contactPhone, usual.phone);
		keep(fields.contactEmail, usual.email);
		changing = false;
	}
</script>

{#snippet choice(
	Icon: Component<{ class?: string }>,
	name: string,
	detail: string,
	pick: () => void,
)}
	<li>
		<button
			type="button"
			class="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none hover:bg-accent focus-visible:bg-accent"
			onclick={pick}
		>
			<Icon class="size-5 shrink-0 text-muted-foreground" />
			<span class="flex min-w-0 flex-1 flex-col">
				<span class="truncate font-medium">{name}</span>
				<span class="truncate text-sm text-muted-foreground">{detail}</span>
			</span>
			<ChevronRightIcon class="size-5 shrink-0 text-muted-foreground" />
		</button>
	</li>
{/snippet}

{#snippet detail(Icon: Component<{ class?: string }>, name: string, value: string, href?: string)}
	{#if value}
		<svelte:element
			this={href ? "a" : "div"}
			{href}
			class="flex min-h-14 items-center gap-3 px-4 py-2 outline-none focus-visible:bg-accent"
		>
			<Icon class="size-5 shrink-0 text-muted-foreground" />
			<span class="flex min-w-0 flex-1 flex-col">
				<span class="text-xs text-muted-foreground">{name}</span>
				<span class={["truncate font-medium", href && "text-primary"]}>{value}</span>
			</span>
		</svelte:element>
	{/if}
{/snippet}

{#if !customer}
	<div class="flex flex-col gap-3">
		<Input
			type="search"
			bind:value={term}
			placeholder={m.orders_steps_customer_hint()}
			aria-label={m.orders_steps_customer_hint()}
		/>
		{#if found.length}
			<ul class="divide-y overflow-hidden rounded-xl border bg-card" data-step-customers>
				{#each found.slice(0, MOST) as each (each.id)}
					{@render choice(Building2Icon, each.name, each.city, () => {
						term = "";
						oncustomer(String(each.id));
					})}
				{/each}
			</ul>
			{#if found.length > MOST}
				<p class="text-sm text-muted-foreground">{m.orders_steps_customer_more()}</p>
			{/if}
		{:else}
			<p class="text-muted-foreground">{m.orders_steps_no_customers()}</p>
		{/if}
		<Field.FieldError errors={fields.customerId.issues()} />
	</div>
{:else}
	<div class="overflow-hidden rounded-xl border bg-card" data-step-contact>
		<div class="flex flex-col gap-1 border-b bg-accent px-4 py-3 text-accent-foreground">
			<span class="text-lg font-semibold">{customer.name}</span>
			{#if site && site.name !== customer.name}<span class="font-medium">{site.name}</span>{/if}
			{#if address}<span class="text-sm">{address}</span>{/if}
		</div>
		{#if site || !sites.length}
			<div class={["divide-y", editing && "hidden"]}>
				{@render detail(UserIcon, m.customers_field_contact_name(), contact.name)}
				{@render detail(
					PhoneIcon,
					m.customers_field_phone(),
					contact.phone,
					`tel:${contact.phone}`,
				)}
				{@render detail(
					MailIcon,
					m.customers_field_email(),
					contact.email,
					`mailto:${contact.email}`,
				)}
			</div>
			<!-- Always there, so that what was changed is sent. -->
			<div class={["flex flex-col gap-4 p-4", !editing && "hidden"]}>
				<TextField field={fields.contactName} label={m.customers_field_contact_name()} />
				<TextField field={fields.contactPhone} type="tel" label={m.customers_field_phone()} />
				<TextField field={fields.contactEmail} type="email" label={m.customers_field_email()} />
			</div>
		{/if}
		<div class="flex flex-wrap justify-between gap-2 border-t px-2 py-1">
			<Button type="button" variant="ghost" onclick={() => oncustomer("")}>
				{m.orders_steps_other_customer()}
			</Button>
			{#if site && sites.length > 1}
				<Button type="button" variant="ghost" onclick={() => onsite("")}>
					{m.orders_steps_other_site()}
				</Button>
			{/if}
			{#if editing}
				<Button type="button" variant="ghost" onclick={done}>{m.orders_steps_done()}</Button>
			{:else if site || !sites.length}
				<Button type="button" variant="ghost" onclick={change}>
					{m.orders_steps_change_contact()}
				</Button>
			{/if}
		</div>
	</div>
	{#if !site && sites.length}
		<div class="flex flex-col gap-3">
			<p class="section-label">{m.orders_steps_which_site()}</p>
			<ul class="divide-y overflow-hidden rounded-xl border bg-card" data-step-sites>
				{#each sites as each (each.id)}
					{@render choice(
						MapPinIcon,
						each.name,
						[each.address, each.city].filter(Boolean).join(" · "),
						() => onsite(String(each.id)),
					)}
				{/each}
			</ul>
		</div>
	{/if}
	<Field.FieldError errors={fields.siteId.issues()} />
{/if}
