<!--
	@component
	Forgot your password: asks for an email address to mail a link to, and is the page that link
	leads to (`?token=`), to choose a new one. Outside the app shell, for anyone.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";

	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import TextField from "#lib/components/form/text-field.svelte";

	import PublicShell from "../public-shell.svelte";
	import { askForPassword, choosePassword } from "./password.remote.ts";

	const token = $derived(page.url.searchParams.get("token"));
	const asked = $derived(askForPassword.result);
</script>

<svelte:head>
	<title>{m.auth_reset_title()} · {m.common_app_name()}</title>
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
					<input {...choosePassword.fields.token.as("hidden", token)} />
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
