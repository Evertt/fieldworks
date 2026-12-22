<script lang="ts">
	import { resolve } from "$app/paths";

	import PageHeader from "#lib/components/page-header.svelte";

	import { getOrganizations } from "./deleted.remote.ts";
</script>

<PageHeader
	title={m.settings_deleted_title()}
	description={m.settings_deleted_choose_description()}
/>

<Command.Root class="h-auto max-w-xl rounded-lg border" label={m.settings_deleted_choose()}>
	<Command.Input placeholder={m.settings_deleted_choose()} />
	<Command.List class="max-h-none">
		<Command.Empty>{m.common_table_filter_no_results()}</Command.Empty>
		<Command.Group>
			{#each await getOrganizations() as { id, name, slug } (id)}
				<Command.LinkItem
					value={slug}
					keywords={[name]}
					href={resolve("/(ops)/ops/deleted/[organization]", { organization: id })}
				>
					{name}
					<span class="ms-auto text-xs text-muted-foreground">{slug}</span>
				</Command.LinkItem>
			{/each}
		</Command.Group>
	</Command.List>
</Command.Root>
