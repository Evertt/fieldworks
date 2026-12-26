<script lang="ts">
	import { resolve } from "$app/paths";
	import FileTextIcon from "@lucide/svelte/icons/file-text";
	import PlusIcon from "@lucide/svelte/icons/plus";

	import EnumBadge from "#lib/components/enum-badge.svelte";
	import RecordPage from "#lib/components/record-page.svelte";
	import { CustomerCard, SiteCard } from "#lib/customers/components.ts";
	import {
		DocumentsCard,
		QrCard,
		ServiceStats,
		UnitTimeline,
		SpecificationsCard,
		WarrantyBadge,
	} from "#lib/equipment/components.ts";
	import { points } from "#lib/equipment/extensions.ts";
	import { equipmentStatusDisplay, unitLine, unitTitle } from "#lib/equipment/index.ts";
	import {
		deleteEquipment,
		getEquipment,
		getEquipmentFacets,
		getEquipmentList,
		getUnitDocuments,
	} from "#lib/equipment/remotes.ts";

	import type { PageProps } from "./$types";

	let { params }: PageProps = $props();

	const [{ unit }, { documents }] = $derived(
		await Promise.all([getEquipment(params.serial), getUnitDocuments(params.serial)]),
	);
	const name = $derived(unitTitle(unit));
</script>

{#snippet unitDocuments()}<DocumentsCard serial={unit.serialNumber} />{/snippet}

<!-- The cards packed into columns: the timeline first, two columns wide, the others beside and
	under it. -->
<RecordPage
	layout="masonry"
	title={name}
	subtitle={unitLine(unit, { category: unit.category.name })}
	list={{ label: m.equipment_title(), href: resolve("/(app)/equipment") }}
	crumb={unit.serialNumber}
	edit={resolve("/(app)/equipment/[serial]/edit", { serial: unit.serialNumber })}
	remove={{
		form: deleteEquipment,
		id: String(unit.id),
		undoable: {
			done: m.common_bulk_deleted({ count: unit.serialNumber }),
			updates: () => [getEquipmentList, getEquipmentFacets],
		},
	}}
	subject={{ type: "equipment", id: unit.id }}
	slots={points.detail}
	slotProps={{ serialNumber: unit.serialNumber }}
	cards={[
		{
			id: "documents",
			empty: !documents.length,
			add: { label: m.equipment_add_document(), icon: FileTextIcon },
			column: "side",
			follow: { refresh: () => getUnitDocuments(params.serial).refresh() },
			card: unitDocuments,
		},
	]}
>
	{#snippet badges()}
		<EnumBadge display={equipmentStatusDisplay} value={unit.status} />
		<WarrantyBadge until={unit.warrantyUntil} />
	{/snippet}

	{#snippet actions()}
		<Button
			variant="outline"
			href="{resolve('/(app)/orders/new')}?unit={encodeURIComponent(unit.serialNumber)}"
		>
			<PlusIcon data-icon="inline-start" />
			{m.orders_new()}
		</Button>
	{/snippet}

	{#snippet summary()}
		<ServiceStats serial={unit.serialNumber} />
	{/snippet}

	{#snippet main()}
		<Card.Root>
			<Card.Header>
				<Card.Title>{m.equipment_timeline_title()}</Card.Title>
				<Card.Description>{m.equipment_timeline_description()}</Card.Description>
			</Card.Header>
			<Card.Content>
				<UnitTimeline serial={unit.serialNumber} shell="office" heading={false} />
			</Card.Content>
		</Card.Root>
	{/snippet}

	{#snippet side()}
		<SpecificationsCard {unit} />
		<CustomerCard customer={unit.customer} title={m.equipment_owner()} />
		<SiteCard site={unit.site} title={m.equipment_detail_site()} />
		<QrCard
			token={unit.qrToken}
			{name}
			printHref="{resolve('/(app)/equipment/labels/[site]', {
				site: String(unit.site.id),
			})}?unit={encodeURIComponent(unit.serialNumber)}"
		/>
	{/snippet}
</RecordPage>
