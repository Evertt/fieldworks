<!--
	@component
	Forgot your password: asks for an email address to mail a link to, and is the page that link
	leads to (`#token=`), to choose a new one. Outside the app shell, for anyone.
-->
<script lang="ts">
	import { replaceState } from "$app/navigation";
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import { onMount } from "svelte";

	import { brand } from "#lib/brand.ts";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import TextField from "#lib/components/form/text-field.svelte";
	import PublicShell from "#lib/shells/public-shell.svelte";

	import { askForPassword, choosePassword } from "./password.remote.ts";

	// Fragments never travel with the HTTP request. Remove the link from browser history
	// as soon as the form takes ownership, including links mailed before this change.
	let token = $state<string | null>(null);
	function takeToken() {
		const mailed =
			new URLSearchParams(location.hash.slice(1)).get("token") ??
			page.url.searchParams.get("token");
		if (!mailed) return;
		token = mailed;
		replaceState(resolve("/password"), page.state);
	}
	onMount(takeToken);
	const asked = $derived(askForPassword.result);
</script>

<!-- The link opened in the tab that asked for it only changes the fragment. -->
<svelte:window onhashchange={takeToken} />

<svelte:head>
	<title>{m.auth_reset_title()} · {brand.name}</title>
</svelte:head>

{#snippet signIn()}
	<Button
		href={resolve("/login")}
		variant={choosePassword.result ? "default" : "outline"}
		class="w-full">{m.auth_reset_to_sign_in()}</Button
	>
{/snippet}

<PublicShell>
	<Card.Root>
		{#if token && choosePassword.result}
			<Card.Header>
				<Card.Title class="text-xl">{m.auth_reset_done()}</Card.Title>
				<Card.Description>{m.auth_reset_done_description()}</Card.Description>
			</Card.Header>
			<Card.Footer>{@render signIn()}</Card.Footer>
		{:else if token}
			<Card.Header>
				<Card.Title class="text-xl">{m.auth_reset_choose()}</Card.Title>
			</Card.Header>
			<Card.Content>
				<!-- novalidate: show our own, themed messages rather than the browser's. -->
				<form {...choosePassword} novalidate>
					<input {...choosePassword.fields._token.as("hidden", token)} />
					<Field.FieldGroup>
						<Field.FieldError errors={choosePassword.fields.issues()} />
						<TextField
							field={choosePassword.fields._password}
							label={m.auth_new_password()}
							type="password"
							autocomplete="new-password"
						/>
						<TextField
							field={choosePassword.fields._confirm}
							label={m.auth_invite_repeat_password()}
							type="password"
							autocomplete="new-password"
						/>
						<SubmitButton pending={choosePassword.pending}>{m.auth_password_save()}</SubmitButton>
					</Field.FieldGroup>
				</form>
			</Card.Content>
		{:else if asked}
			<Card.Header>
				<Card.Title class="text-xl">{m.auth_reset_sent()}</Card.Title>
				<Card.Description>{m.auth_reset_sent_description({ email: asked.email })}</Card.Description>
			</Card.Header>
			<Card.Footer>{@render signIn()}</Card.Footer>
		{:else}
			<Card.Header>
				<Card.Title class="text-xl">{m.auth_reset_title()}</Card.Title>
				<Card.Description>{m.auth_reset_description()}</Card.Description>
			</Card.Header>
			<Card.Content>
				<form {...askForPassword} novalidate>
					<Field.FieldGroup>
						<Field.FieldError errors={askForPassword.fields.issues()} />
						<TextField
							field={askForPassword.fields.email}
							label={m.auth_email()}
							type="email"
							autocomplete="username"
							placeholder={m.auth_email_placeholder()}
						/>
						<SubmitButton pending={askForPassword.pending}>{m.auth_reset_send()}</SubmitButton>
						{@render signIn()}
					</Field.FieldGroup>
				</form>
			</Card.Content>
		{/if}
	</Card.Root>
</PublicShell>
