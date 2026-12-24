<!--
	@component
	The settings page's card, for managers: the vans and other places that keep stock.
-->
<script lang="ts">
	import PencilIcon from "@lucide/svelte/icons/pencil";
	import PlusIcon from "@lucide/svelte/icons/plus";

	import PlaceDialog from "./place-dialog.svelte";
	import { getPlaceSettings } from "./places.remote.ts";

	const { places, engineers } = $derived(await getPlaceSettings());
	let adding = $state(false);
	let editing = $state<number>();
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.materials_places()}</Card.Title>
		<Card.Description>{m.materials_places_description()}</Card.Description>
		<Card.Action>
			<Button variant="outline" size="sm" onclick={() => (adding = true)}>
				<PlusIcon data-icon="inline-start" />
				{m.materials_place_new()}
			</Button>
		</Card.Action>
	</Card.Header>
	<Card.Content>
		{#if places.length}
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>{m.materials_place_name()}</Table.Head>
						<Table.Head>{m.materials_place_engineer()}</Table.Head>
						<Table.Head><span class="sr-only">{m.materials_place_actions()}</span></Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each places as place (place.id)}
						<Table.Row data-place={place.name}>
							<Table.Cell>
								{place.name}
								{#if !place.active}
									<Badge variant="neutral">{m.materials_place_closed_badge()}</Badge>
								{/if}
							</Table.Cell>
							<Table.Cell>{place.engineer ?? m.materials_place_shared()}</Table.Cell>
							<Table.Cell class="text-right">
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label={m.materials_place_edit({ name: place.name })}
									onclick={() => (editing = place.id)}
								>
									<PencilIcon />
								</Button>
								<PlaceDialog
									{place}
									{engineers}
									bind:open={
										() => editing === place.id, (open) => (editing = open ? place.id : undefined)
									}
								/>
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		{:else}
			<p class="text-sm text-muted-foreground">{m.materials_places_none()}</p>
		{/if}
	</Card.Content>
</Card.Root>

<PlaceDialog {engineers} bind:open={adding} />
