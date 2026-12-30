<!--
	@component
	Your own account, for every role and outside the shells: your name and your password.
-->
<script lang="ts">
	import ArrowLeftIcon from "@lucide/svelte/icons/arrow-left";
	import { toast } from "svelte-sonner";

	import { getAppHome } from "#lib/auth/session.remote.ts";
	import { brand } from "#lib/brand.ts";
	import SubmitButton from "#lib/components/form/submit-button.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import PushCard from "#lib/notifications/push-card.svelte";
	import { keepPush } from "#lib/notifications/push.ts";
	import PublicShell from "#lib/shells/public-shell.svelte";

	import { changePassword, getAccount, renameAccount } from "./account.remote.ts";

	const [account, home] = $derived(await Promise.all([getAccount(), getAppHome()]));
</script>

<svelte:head>
	<title>{m.auth_account()} · {brand.name}</title>
</svelte:head>

<PublicShell>
	<Button href={(__MOBILE_BACKEND__ && home) || "/"} variant="ghost" class="self-start">
		<ArrowLeftIcon data-icon="inline-start" />
		{m.common_back()}
	</Button>
	<Card.Root>
		<Card.Header>
			<Card.Title class="text-xl">{m.auth_account()}</Card.Title>
			<Card.Description>{account.email}</Card.Description>
		</Card.Header>
		<Card.Content>
			<form
				{...renameAccount.enhance(async ({ submit }) => {
					if (await submitted(submit)) toast.success(m.auth_account_saved());
				})}
				novalidate
			>
				<Field.FieldGroup>
					<TextField
						field={renameAccount.fields.name}
						label={m.auth_invite_your_name()}
						value={account.name}
						autocomplete="name"
					/>
					<SubmitButton pending={renameAccount.pending}>{m.common_save()}</SubmitButton>
				</Field.FieldGroup>
			</form>
		</Card.Content>
	</Card.Root>
	<PushCard />
	<Card.Root>
		<Card.Header>
			<Card.Title>{m.auth_password_change()}</Card.Title>
			<Card.Description>{m.auth_password_change_description()}</Card.Description>
		</Card.Header>
		<Card.Content>
			<form
				{...changePassword.enhance(async ({ element, submit }) => {
					if (!(await submitted(submit))) return;
					element.reset();
					// Their session is a new one, and the old one took this device's push messages with it.
					void keepPush();
					toast.success(m.auth_password_changed());
				})}
				novalidate
			>
				<!-- For password managers: whose password it is. -->
				<input type="hidden" autocomplete="username" value={account.email} />
				<Field.FieldGroup>
					<Field.FieldError errors={changePassword.fields.issues()} />
					<TextField
						field={changePassword.fields._current}
						label={m.auth_password_current()}
						type="password"
						autocomplete="current-password"
					/>
					<TextField
						field={changePassword.fields._password}
						label={m.auth_new_password()}
						type="password"
						autocomplete="new-password"
					/>
					<TextField
						field={changePassword.fields._confirm}
						label={m.auth_invite_repeat_password()}
						type="password"
						autocomplete="new-password"
					/>
					<SubmitButton pending={changePassword.pending}>{m.auth_password_save()}</SubmitButton>
				</Field.FieldGroup>
			</form>
		</Card.Content>
	</Card.Root>
</PublicShell>
