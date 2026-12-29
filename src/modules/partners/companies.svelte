<script lang="ts">
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import TextField from "#lib/components/form/text-field.svelte";

	import { partnerLabels } from "./labels.ts";
	import { choices } from "./model.ts";
	import { getCompanies, requestPartner, decidePartner } from "./partners.remote.ts";
	const data = $derived(await getCompanies());
	const verbs = {
		accept: m.partnerships_accept,
		reject: m.partnerships_reject,
		withdraw: m.partnerships_withdraw,
		end: m.partnerships_end,
	};
	refreshOnActivity(() => getCompanies().refresh(), { types: ["partnership"] });
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.partnerships_code()}</Card.Title>
		<Card.Description>{m.partnerships_own({ code: data.code })}</Card.Description>
	</Card.Header>
	<Card.Content>
		<FormDialog
			form={requestPartner}
			title={m.partnerships_request()}
			submitLabel={m.partnerships_request()}
			description={m.partnerships_lookup()}
			done={m.partnerships_done()}
			reset
		>
			{#snippet trigger(props)}<Button {...props}>{m.partnerships_request()}</Button>{/snippet}
			<TextField field={requestPartner.fields.code} label={m.partnerships_code()} />
		</FormDialog>
	</Card.Content>
</Card.Root>
<Card.Root>
	<Card.Header><Card.Title>{m.partnerships_title()}</Card.Title></Card.Header>
	<Card.Content class="divide-y">
		{#each data.companies as company (company.id)}
			<div class="flex flex-wrap items-center gap-3 py-3">
				<div class="mr-auto">
					<p class="font-medium">{company.name}</p>
					<p class="text-sm text-muted-foreground">
						{partnerLabels.label("partnership", company.state)}
					</p>
				</div>
				{#each choices(company.state) as action (action)}
					{const title = $derived(verbs[action]())}
					<ConfirmDialog
						form={decidePartner.for(company.id + "-" + action)}
						hidden={{ id: String(company.id), action }}
						title={m.partnerships_confirm({ action: title, name: company.name })}
						description={action === "end" ? m.partnerships_end_help() : undefined}
						confirmLabel={title}
						destructive={action !== "accept"}
						done={m.partnerships_done()}
					>
						{#snippet trigger(props)}<Button
								{...props}
								variant={action === "accept" ? "default" : "outline"}
								size="sm">{title}</Button
							>{/snippet}
					</ConfirmDialog>
				{/each}
			</div>
		{:else}<p>{m.partnerships_empty()}</p>{/each}
	</Card.Content>
</Card.Root>
