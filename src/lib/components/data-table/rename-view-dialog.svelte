<!--
	@component
	The dialog to rename a saved view (see `saved-views.svelte`).
-->
<script lang="ts">
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import TextField from "#lib/components/form/text-field.svelte";

	import { renameView, type TableView } from "./views.remote.ts";

	let { open = $bindable(false), view: latest }: { open?: boolean; view: TableView } = $props();

	const shown = new ShownRecord(
		() => latest,
		() => open,
	);
	const view = $derived(shown.record);
	const rename = $derived(renameView.for(shown.key));
</script>

<FormDialog
	form={rename}
	title={m.common_views_rename_title()}
	hidden={{ version: shown.version, id: String(view.id) }}
	done={m.common_views_renamed()}
	bind:open
>
	<Field.FieldGroup>
		<TextField field={rename.fields.name} label={m.common_views_name()} value={view.name} />
	</Field.FieldGroup>
</FormDialog>
