<script lang="ts">
	import { ran } from "#lib/components/form/submitted.ts";
	import PageHeader from "#lib/components/page-header.svelte";

	import { getSheets, importSheet } from "./import.remote.ts";
	const sheets = $derived(await getSheets());
	let target = $state("customers"),
		files = $state<FileList>(),
		pending = $state(false);
	let report = $state<Awaited<ReturnType<typeof importSheet>>>();
	let text = "";
	const sheet = $derived(sheets.find((s) => s.key === target));
	async function run(confirm: boolean) {
		const file = files?.[0];
		if (!file || pending) return;
		pending = true;
		await ran(async () => {
			if (!confirm) {
				if (file.size > 300000) throw new Error(m.settings_csv_limit());
				text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
			}
			report = await importSheet({ target, text, confirm });
		});
		pending = false;
	}
</script>

<PageHeader title={m.settings_csv_title()} description={m.settings_csv_limit()} />
<Card.Root>
	<Card.Content class="space-y-4">
		<div class="flex flex-wrap items-center gap-3">
			<NativeSelect.Root
				aria-label={m.settings_csv_target()}
				bind:value={target}
				disabled={pending}
				onchange={() => (report = undefined)}
			>
				{#each sheets as item (item.key)}<NativeSelect.Option value={item.key}
						>{item.label}</NativeSelect.Option
					>{/each}
			</NativeSelect.Root>
			<Input
				class="max-w-sm"
				type="file"
				accept=".csv,text/csv"
				aria-label={m.settings_csv_title()}
				bind:files
				disabled={pending}
				onchange={() => (report = undefined)}
			/>
			<Button disabled={!files?.length || pending} onclick={() => run(false)}
				>{m.settings_csv_preview()}</Button
			>
		</div>
		<code class="break-all">{sheet?.headers.join(",")}</code>
		<p>{m.settings_csv_help()}</p>
		{#if report?.problem}<p role="alert" class="text-destructive">{report.problem}</p>
		{:else if report?.saved}<p role="status">{m.settings_csv_saved()}</p>
		{:else if report}
			<Button disabled={pending || report.rows.some((row) => row.problem)} onclick={() => run(true)}
				>{m.settings_csv_confirm()}</Button
			>
			<Table.Root
				><Table.Body>
					{#each report.rows as row (row.line)}
						<Table.Row
							><Table.Cell>{row.line}</Table.Cell><Table.Cell>{row.key}</Table.Cell><Table.Cell
								>{row.name}</Table.Cell
							><Table.Cell class={row.problem ? "text-destructive" : ""}
								>{row.problem ??
									(row.existing ? m.settings_csv_update() : m.settings_csv_create())}</Table.Cell
							></Table.Row
						>
					{/each}
				</Table.Body></Table.Root
			>
		{/if}
	</Card.Content>
</Card.Root>
