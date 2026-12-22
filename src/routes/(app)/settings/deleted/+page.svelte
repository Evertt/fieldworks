<script lang="ts">
	import { resolve } from "$app/paths";

	import { listQueries } from "#lib/components/data-table/server-table.svelte.ts";
	import PageHeader from "#lib/components/page-header.svelte";
	import { deletedList } from "#lib/undo/deleted/deleted-list.ts";
	import DeletedTable from "#lib/undo/deleted/deleted-table.svelte";

	import { eraseDeleted, getDeleted, getDeletedFacets, restoreDeleted } from "./deleted.remote.ts";

	const deleted = listQueries(() => deletedList, getDeleted, getDeletedFacets);
</script>

<PageHeader
	title={m.settings_deleted_title()}
	description={m.settings_deleted_description()}
	breadcrumbs={[
		{ label: m.common_organization_settings(), href: resolve("/(app)/settings") },
		{ label: m.settings_deleted_title() },
	]}
/>

<DeletedTable
	first={await deleted.rows}
	facets={await deleted.facets}
	fetch={getDeleted}
	counts={getDeletedFacets}
	restore={(target) => restoreDeleted(target).updates(getDeleted, getDeletedFacets)}
	erase={(target) => eraseDeleted(target).updates(getDeleted, getDeletedFacets)}
/>
