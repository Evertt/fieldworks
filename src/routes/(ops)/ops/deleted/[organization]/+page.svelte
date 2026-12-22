<script lang="ts">
	import { resolve } from "$app/paths";

	import { listQueries } from "#lib/components/data-table/server-table.svelte.ts";
	import PageHeader from "#lib/components/page-header.svelte";
	import { deletedList } from "#lib/undo/deleted/deleted-list.ts";
	import DeletedTable from "#lib/undo/deleted/deleted-table.svelte";

	import {
		eraseDeletedOf,
		getDeletedFacetsOf,
		getDeletedOf,
		getOrganization,
		restoreDeletedOf,
	} from "../deleted.remote.ts";
	import type { PageProps } from "./$types";

	let { params }: PageProps = $props();
	const organization = $derived(params.organization);

	const deleted = listQueries(
		() => deletedList,
		(query) => getDeletedOf({ organization, query }),
		(where) => getDeletedFacetsOf({ organization, where }),
	);
	const [{ name, slug }, first, facets] = $derived(
		await Promise.all([getOrganization(organization), deleted.rows, deleted.facets]),
	);
</script>

<PageHeader
	title={name}
	description={m.settings_deleted_support_description()}
	breadcrumbs={[
		{ label: m.settings_deleted_title(), href: resolve("/(ops)/ops/deleted") },
		{ label: name },
	]}
>
	<!-- Two organizations can have the same name. -->
	{#snippet badges()}
		<Badge variant="outline">{slug}</Badge>
	{/snippet}
</PageHeader>

{#key organization}
	<DeletedTable
		support
		{first}
		{facets}
		fetch={(query) => getDeletedOf({ organization, query })}
		restore={(target, reason = "") =>
			restoreDeletedOf({ organization, target, reason }).updates(getDeletedOf, getDeletedFacetsOf)}
		erase={(target, reason = "") =>
			eraseDeletedOf({ organization, target, reason }).updates(getDeletedOf, getDeletedFacetsOf)}
	/>
{/key}
