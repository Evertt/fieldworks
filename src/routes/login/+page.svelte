<!--
	@component
	The sign-in page, outside the app shell. Signed-in visitors never see it: the hook sends them on.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import { onMount } from "svelte";

	import SubmitButton from "#lib/components/form/submit-button.svelte";

	import { demoRoleLabels, demoRoles } from "../demo-roles.ts";
	import { demoSignIn, demoSignInEnabled } from "../demo.remote.ts";
	import { handoverKey } from "../handover-lock.ts";
	import PublicShell from "../public-shell.svelte";
	import { login } from "./login.remote.ts";

	const { email, _password, redirectTo } = login.fields;
	// Only unauthenticated visitors can reach this page.
	onMount(() => {
		try {
			sessionStorage.removeItem(handoverKey);
		} catch {
			// Signing in also works when session storage is disabled.
		}
	});
	const emailId = $props.id();
	const passwordId = `${emailId}-password`;
</script>

<svelte:head>
	<title>{m.auth_sign_in_title()}</title>
</svelte:head>

<PublicShell>
	<Card.Root>
		<Card.Header>
			<Card.Title class="text-xl">{m.auth_sign_in()}</Card.Title>
			<Card.Description>{m.auth_sign_in_description()}</Card.Description>
		</Card.Header>
		<Card.Content>
			<!-- novalidate: show our own, themed messages rather than the browser's. -->
			<form {...login} novalidate>
				<input {...redirectTo.as("hidden", page.url.searchParams.get("redirectTo") ?? "")} />
				<Field.FieldGroup>
					<Field.FieldError errors={login.fields.issues()} />
					<Field.Field data-invalid={email.issues() ? true : undefined}>
						<Field.FieldLabel for={emailId}>{m.auth_email()}</Field.FieldLabel>
						<Input
							id={emailId}
							autocomplete="username"
							placeholder={m.auth_email_placeholder()}
							{...email.as("email")}
						/>
						<Field.FieldError errors={email.issues()} />
					</Field.Field>
					<Field.Field data-invalid={_password.issues() ? true : undefined}>
						<Field.FieldLabel for={passwordId}>{m.auth_password()}</Field.FieldLabel>
						<Input id={passwordId} autocomplete="current-password" {..._password.as("password")} />
						<Field.FieldError errors={_password.issues()} />
						<a
							href={resolve("/password")}
							class="self-end text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
							>{m.auth_reset_title()}</a
						>
					</Field.Field>
					<Field.Field>
						<SubmitButton pending={login.pending}>
							{login.pending ? m.auth_signing_in() : m.auth_sign_in()}
						</SubmitButton>
					</Field.Field>
				</Field.FieldGroup>
			</form>
		</Card.Content>
	</Card.Root>

	<!-- The demo's buttons, where `DEMO_SIGN_IN` allows them: each signs in as a SHLTR demo user. -->
	{#if await demoSignInEnabled()}
		<form {...demoSignIn} class="flex flex-col items-center gap-2 text-center">
			<div class="flex flex-wrap items-center justify-center gap-2">
				<span class="text-sm text-muted-foreground">{m.auth_demo_sign_in_as()}</span>
				{#each demoRoles as role (role)}
					<Button
						variant="outline"
						size="sm"
						disabled={!!demoSignIn.pending}
						{...demoSignIn.fields.role.as("submit", role)}
					>
						{demoRoleLabels[role]()}
					</Button>
				{/each}
			</div>
			<p class="text-xs text-balance text-muted-foreground">{m.auth_demo_note()}</p>
		</form>
	{/if}

	<!-- The public wiki (`/wiki`) shows what the app does before anyone signs in; the mobile app
		doesn't bundle it. -->
	{#if !__MOBILE_BACKEND__}
		<p class="text-center text-sm">
			<a
				href="/wiki"
				class="text-muted-foreground underline underline-offset-4 hover:text-foreground"
			>
				{m.auth_wiki_link()}
			</a>
		</p>
	{/if}
</PublicShell>
