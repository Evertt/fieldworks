<!--
	@component
	A card with a table of names and numbers: the first column names, the others count.
-->
<script lang="ts">
	let {
		title,
		description,
		columns,
		rows,
	}: { title: string; description?: string; columns: string[]; rows: string[][] } = $props();
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{title}</Card.Title>
		{#if description}<Card.Description>{description}</Card.Description>{/if}
	</Card.Header>
	<Card.Content>
		<Table.Root>
			<Table.Header>
				<Table.Row>
					{#each columns as column, i (column)}
						<Table.Head class={i ? "text-right" : undefined}>{column}</Table.Head>
					{/each}
				</Table.Row>
			</Table.Header>
			<Table.Body>
				{#each rows as [name, ...counts], row (row)}
					<Table.Row>
						<Table.Cell>{name}</Table.Cell>
						{#each counts as value, i (i)}
							<Table.Cell class="text-right tabular-nums">{value}</Table.Cell>
						{/each}
					</Table.Row>
				{/each}
			</Table.Body>
		</Table.Root>
	</Card.Content>
</Card.Root>
