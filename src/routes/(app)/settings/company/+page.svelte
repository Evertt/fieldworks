<script lang="ts">
	import { resolve } from "$app/paths";
	import { toast } from "svelte-sonner";

	import { canManage } from "#lib/auth/can-manage.ts";
	import ManagersOnly from "#lib/auth/managers-only.svelte";
	import { editCompany, saveCompany } from "#lib/company/remotes.ts";
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import FormActions from "#lib/components/form/form-actions.svelte";
	import FormField from "#lib/components/form/form-field.svelte";
	import { submitted } from "#lib/components/form/submitted.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import PageHeader from "#lib/components/page-header.svelte";
	let details = $state.raw((await canManage()) ? await editCompany() : null);
	const fields = saveCompany.fields;
	let version = $state(0);
</script>

<PageHeader title={m.settings_company_title()} description={m.settings_company_description()} />
<ManagersOnly>
	{#if details}
		{#key version}
			<form
				class="flex max-w-2xl flex-col gap-6"
				enctype="multipart/form-data"
				{...saveCompany.enhance(async ({ submit }) => {
					if (await submitted(submit)) {
						details = await editCompany();
						version++;
						toast.success(m.common_settings_saved());
					}
				})}
			>
				<input {...fields.version.as("hidden", String(details.version))} /><Field.FieldError
					errors={fields.version.issues()}
				/><Card.Root
					><Card.Content>
						<Field.FieldGroup>
							<TextField
								field={fields.address}
								value={details.address}
								label={m.customers_site_field_address()}
								multiline
							/>
							<TextField
								field={fields.phone}
								value={details.phone}
								label={m.customers_field_phone()}
								type="tel"
							/>
							<TextField
								field={fields.email}
								value={details.email}
								label={m.customers_field_email()}
								type="email"
							/>
							<TextField
								field={fields.website}
								value={details.website}
								label={m.settings_company_website()}
							/>
							<TextField
								field={fields.registration}
								value={details.registration}
								label={m.settings_company_registration()}
							/>
							<TextField
								field={fields.vatNumber}
								value={details.vatNumber}
								label={m.settings_company_vat()}
							/>
							{#if details.logo}
								<img
									class="max-h-20 max-w-40 object-contain"
									src={details.logo}
									alt={m.settings_company_logo()}
								/>
								<CheckboxField field={fields.remove} label={m.settings_company_remove()} />
							{/if}
							<FormField
								label={m.settings_company_logo()}
								issues={fields.logo.issues()}
								description={m.settings_company_file()}
							>
								{#snippet children({ id })}<input
										{id}
										{...fields.logo.as("file")}
										accept="image/jpeg"
									/>{/snippet}
							</FormField>
						</Field.FieldGroup>
					</Card.Content></Card.Root
				>
				<FormActions
					pending={saveCompany.pending}
					submitLabel={m.common_save_settings()}
					cancelHref={resolve("/(app)/settings")}
				/>
			</form>
		{/key}
	{/if}
</ManagersOnly>
