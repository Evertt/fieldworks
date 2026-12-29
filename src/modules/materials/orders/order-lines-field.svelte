<!--
	@component
	The materials card of the order form (the module's part of it, see `orders.form`): the order's
	lines, to add to and remove from, and their total. The inputs' names (from `field`, under the
	form's `modules.materials`) make the lines part of the order's submission.
-->
<script lang="ts">
	import PlusIcon from "@lucide/svelte/icons/plus";
	import Trash2Icon from "@lucide/svelte/icons/trash-2";

	import { lineAmount } from "#lib/amounts.ts";
	import { partSnapshot } from "#lib/components/form/form-snapshot.ts";
	import { lineItems, withoutValue } from "#lib/components/form/line-items.svelte.ts";
	import type { FormPartFields } from "#lib/extensions/define.ts";
	import { formatCents, label } from "#lib/i18n/index.ts";

	import type part from "../form-parts/orders.form.ts";
	import { materialLabels } from "../labels.ts";
	import { linePrices, quantityStep } from "../model.ts";
	import type { getMaterialOptions, getOrderLines, getPlaceOptions } from "./order-lines.remote.ts";

	let {
		field,
		materials,
		places,
		quoted,
	}: {
		/** The lines' field of the materials' part of the order form. */
		field: FormPartFields<typeof part>["lines"];
		materials: Awaited<ReturnType<typeof getMaterialOptions>>;
		/** The places besides the warehouse; without any, a line doesn't say where it comes from. */
		places: Awaited<ReturnType<typeof getPlaceOptions>>;
		/** The lines of the order being edited, at the prices they were quoted at; none for a new one. */
		quoted?: Awaited<ReturnType<typeof getOrderLines>>;
	} = $props();

	const lines = lineItems(
		() =>
			quoted?.map((line) => ({
				id: String(line.id),
				materialId: String(line.materialId),
				quantity: line.quantity,
				locationId: line.locationId ? String(line.locationId) : "",
			})) ?? [],
	);
	// The lines come back with the rest of the form (see `formSnapshot()`), if they were changed.
	const valuesOf = (rows: typeof lines.rows) =>
		JSON.stringify(
			rows.map(({ materialId, quantity, locationId }) => [materialId, quantity, locationId]),
		);
	const unchanged = valuesOf(lines.rows);
	partSnapshot<typeof lines.rows>({
		id: "materials:order-lines",
		capture: () => (valuesOf(lines.rows) === unchanged ? null : $state.snapshot(lines.rows)),
		restore: (restored) => {
			lines.rows = restored;
		},
	});
	const materialsById = $derived(
		new Map(materials.map((material) => [String(material.id), material])),
	);
	/** What each line comes to, at the price the server will save it at. */
	const amounts = $derived.by(() => {
		const rows = lines.rows.map((line) => ({
			id: Number(line.id),
			materialId: Number(line.materialId),
			quantity: line.quantity,
			locationId: Number(line.locationId) || null,
		}));
		const prices = linePrices(
			rows,
			quoted ?? [],
			(id) => materialsById.get(String(id))?.unitPrice ?? 0,
		);
		return rows.map((line, i) => lineAmount(line.quantity, prices[i]));
	});
	const materialsTotal = $derived(amounts.reduce((sum, amount) => sum + amount, 0));
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.materials_order_title()}</Card.Title>
		<Card.Description>
			{quoted ? m.materials_order_quoted() : m.materials_order_list_price()}
		</Card.Description>
		<Card.Action>
			<Button
				type="button"
				variant="outline"
				size="sm"
				onclick={() => lines.add({ id: "", materialId: "", quantity: 1, locationId: "" })}
			>
				<PlusIcon data-icon="inline-start" />
				{m.materials_order_add()}
			</Button>
		</Card.Action>
	</Card.Header>
	<Card.Content>
		{#if lines.rows.length}
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>{m.materials_order_line_material()}</Table.Head>
						{#if places.length}<Table.Head>{m.materials_place_from()}</Table.Head>{/if}
						<Table.Head class="w-28">{m.materials_order_line_quantity()}</Table.Head>
						<Table.Head class="text-right">{m.materials_order_line_amount()}</Table.Head>
						<Table.Head class="w-10"
							><span class="sr-only">{m.materials_order_line_remove()}</span></Table.Head
						>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each lines.rows as line, index (line.key)}
						{const lineFields = $derived(field[index])}
						<Table.Row>
							<Table.Cell>
								<input {...lineFields.id.as("hidden", line.id)} />
								<!-- The fields are at least this wide: in a table cell they'd otherwise shrink to
								     nothing on a phone. -->
								<NativeSelect.Root
									class="w-full min-w-40"
									aria-label={m.materials_order_line_material()}
									{...withoutValue(lineFields.materialId.as("select"))}
									value={line.materialId}
									onchange={(event) => (line.materialId = event.currentTarget.value)}
								>
									<NativeSelect.Option value="">{m.materials_order_choose()}</NativeSelect.Option>
									{#each materials as material (material.id)}
										<NativeSelect.Option value={String(material.id)}>
											{material.name} ({material.sku})
										</NativeSelect.Option>
									{/each}
								</NativeSelect.Root>
							</Table.Cell>
							{#if places.length}
								<Table.Cell>
									<NativeSelect.Root
										class="w-full min-w-32"
										aria-label={m.materials_place_from()}
										{...withoutValue(lineFields.locationId.as("select"))}
										value={line.locationId}
										onchange={(event) => (line.locationId = event.currentTarget.value)}
									>
										<NativeSelect.Option value="">{m.materials_warehouse()}</NativeSelect.Option>
										{#each places.filter((place) => place.active || String(place.id) === line.locationId) as place (place.id)}
											<NativeSelect.Option value={String(place.id)}
												>{place.name}</NativeSelect.Option
											>
										{/each}
									</NativeSelect.Root>
								</Table.Cell>
							{/if}
							<Table.Cell>
								<InputGroup.Root class="min-w-28">
									{const unit = $derived(materialsById.get(line.materialId)?.unit)}
									{const step = $derived(quantityStep(unit ?? "m"))}
									<InputGroup.Input
										aria-label={m.materials_order_line_quantity()}
										min={step}
										{step}
										class="tabular-nums"
										{...withoutValue(lineFields.quantity.as("number"))}
										value={line.quantity}
										oninput={(event) => (line.quantity = Number(event.currentTarget.value))}
									/>
									<InputGroup.Addon align="inline-end">
										<InputGroup.Text
											>{unit
												? materialLabels.label("materialUnitSymbol", unit)
												: ""}</InputGroup.Text
										>
									</InputGroup.Addon>
								</InputGroup.Root>
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatCents(amounts[index])}
							</Table.Cell>
							<Table.Cell>
								<Button
									type="button"
									variant="ghost"
									size="icon-sm"
									aria-label={m.materials_order_line_remove_line()}
									onclick={() => lines.remove(index)}
								>
									<Trash2Icon />
								</Button>
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
				<Table.Footer>
					<Table.Row>
						<Table.Cell colspan={places.length ? 3 : 2}>{m.materials_order_total()}</Table.Cell>
						<Table.Cell class="text-right tabular-nums">{formatCents(materialsTotal)}</Table.Cell>
						<Table.Cell></Table.Cell>
					</Table.Row>
				</Table.Footer>
			</Table.Root>
			<Field.FieldError errors={field.allIssues()} />
		{:else}
			<p class="text-sm text-muted-foreground">{m.materials_order_none_yet()}</p>
		{/if}
	</Card.Content>
</Card.Root>
