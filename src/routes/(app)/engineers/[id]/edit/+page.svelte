<script lang="ts">
	import { resolve } from "$app/paths";

	import EditedRecord from "#lib/components/form/edited-record.svelte";
	import PageHeader from "#lib/components/page-header.svelte";
	import { AccountCard, EngineerForm } from "#lib/engineers/components.ts";
	import { getEngineer, updateEngineer } from "#lib/engineers/remotes.ts";

	import type { PageProps } from "./$types";

	let { params }: PageProps = $props();

	const { engineer } = $derived(await getEngineer(params.id));
	const refresh = () => getEngineer(params.id).refresh();
	const engineerHref = $derived(resolve("/(app)/engineers/[id]", { id: String(engineer.id) }));
</script>

<PageHeader
	title={m.engineers_edit_title({ name: engineer.name })}
	description={engineer.email}
	breadcrumbs={[
		{ label: m.engineers_title(), href: resolve("/(app)/engineers") },
		{ label: engineer.name, href: engineerHref },
		{ label: m.common_edit() },
	]}
/>

{#key engineer.id}
	<EditedRecord type="engineer" record={engineer} {refresh}>
		<EngineerForm form={updateEngineer} {engineer} cancelHref={engineerHref} />
	</EditedRecord>
{/key}

<AccountCard engineerId={engineer.id} />
