<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";
	import PrinterIcon from "@lucide/svelte/icons/printer";

	import { lineAmount } from "#lib/amounts.ts";
	import { Letterhead } from "#lib/company/components.ts";
	import DetailItem from "#lib/components/detail-item.svelte";
	import EnumBadge from "#lib/components/enum-badge.svelte";
	import CheckboxField from "#lib/components/form/checkbox-field.svelte";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import { ShownRecord } from "#lib/components/form/shown-record.svelte.ts";
	import RecordPage from "#lib/components/record-page.svelte";
	import { formatCents, formatDate } from "#lib/i18n/index.ts";
	import { formatQuantity } from "#modules/materials/api/quantity.ts";
	import { purchaseStatusDisplay } from "#modules/purchasing/display.ts";
	import PurchaseDialog from "#modules/purchasing/purchase-dialog.svelte";
	import {
		callOffPurchase,
		getPurchase,
		orderPurchase,
	} from "#modules/purchasing/purchasing.remote.ts";
	import ReceiveDialog from "#modules/purchasing/receive-dialog.svelte";

	let { params }: { params: RouteParams<"/(app)/(modules)/purchasing/[number]"> } = $props();

	const purchase = $derived(await getPurchase(params.number));
	const order = $derived(purchase.order);
	const supplier = $derived(purchase.supplier);
	const total = $derived(
		purchase.lines.reduce((sum, line) => sum + lineAmount(line.quantity, line.unitCost), 0),
	);

	const placing = new ShownRecord(() => ({ ...order, supplier }));
	const cancelling = new ShownRecord(() => order);
	const place = $derived(orderPurchase.for(placing.key));
</script>

<RecordPage
	title={order.number}
	subtitle={supplier.name}
	list={{ label: m.purchasing_title(), href: resolve("/(app)/(modules)/purchasing") }}
	subject={{ type: "purchase_order", id: order.id }}
	printMain
>
	{#snippet badges()}
		<EnumBadge display={purchaseStatusDisplay} value={order.status} />
	{/snippet}
	{#snippet actions()}
		{#if order.status === "draft"}
			<FormDialog
				bind:open={placing.open}
				form={place}
				title={m.purchasing_place_title({ number: order.number })}
				description={m.purchasing_place_description()}
				submitLabel={m.purchasing_place()}
				hidden={{
					id: String(placing.record.id),
					version: placing.version,
					supplierVersion: String(placing.record.supplier.version),
				}}
				done={(sent) => (sent ? m.purchasing_placed() : m.purchasing_placed_no_mail())}
			>
				{#snippet trigger(props)}<Button {...props}>{m.purchasing_place()}</Button>{/snippet}
				{#if placing.record.supplier.email}
					<CheckboxField
						field={place.fields.mail}
						label={m.purchasing_place_mail({ email: placing.record.supplier.email })}
					/>
				{/if}
			</FormDialog>
			<PurchaseDialog {purchase} label={m.purchasing_edit()} variant="outline" />
		{:else if order.status === "ordered"}
			<ReceiveDialog {purchase} />
		{/if}
		{#if order.status === "draft" || order.status === "ordered"}
			<ConfirmDialog
				bind:open={cancelling.open}
				form={callOffPurchase.for(cancelling.key)}
				hidden={{ id: String(cancelling.record.id), version: cancelling.version }}
				title={m.purchasing_call_off_title({ number: order.number })}
				description={m.purchasing_call_off_description()}
				confirmLabel={m.purchasing_call_off()}
				done={m.purchasing_called_off()}
				destructive
			>
				{#snippet trigger(props)}
					<Button {...props} variant="outline">{m.purchasing_call_off()}</Button>
				{/snippet}
			</ConfirmDialog>
		{/if}

		<Button variant="outline" onclick={() => window.print()}>
			<PrinterIcon data-icon="inline-start" />
			{m.purchasing_print()}
		</Button>
	{/snippet}

	{#snippet main()}
		<header class="hidden gap-4 print:grid">
			<Letterhead />
			<h2 class="text-xl font-semibold">{m.purchasing_order()} {order.number}</h2>
			<dl class="grid grid-cols-2 gap-4">
				<DetailItem label={m.purchasing_supplier()} value={supplier.name} />
				<DetailItem
					label={m.purchasing_expected()}
					value={order.expectedOn && formatDate(order.expectedOn)}
				/>
				<DetailItem label={m.purchasing_reference()} value={order.reference} />
				<DetailItem label={m.purchasing_remarks()} value={order.remarks} />
			</dl>
		</header>
		<Card.Root class="py-0">
			<Table.Root>
				<Table.Header>
					<Table.Row>
						<Table.Head>{m.purchasing_material()}</Table.Head>
						<Table.Head class="text-right">{m.purchasing_ordered_quantity()}</Table.Head>
						<Table.Head class="text-right print:hidden"
							>{m.purchasing_received_quantity()}</Table.Head
						>
						<Table.Head class="text-right">{m.purchasing_cost()}</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each purchase.lines as line (line.id)}
						<Table.Row data-line={line.sku}>
							<Table.Cell>
								<a
									class="font-medium underline-offset-4 hover:underline"
									href={resolve("/(app)/(modules)/materials/[sku]", { sku: line.sku })}
									>{line.name}</a
								>
								<span class="block text-sm text-muted-foreground">
									{line.sku} · {formatCents(line.unitCost)}
								</span>
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums">
								{formatQuantity(line.quantity, line.unit)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums print:hidden">
								{formatQuantity(line.received, line.unit)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums"
								>{formatCents(lineAmount(line.quantity, line.unitCost))}</Table.Cell
							>
						</Table.Row>
					{/each}
				</Table.Body>
				<Table.Footer>
					<Table.Row>
						<Table.Cell>{m.purchasing_total()}</Table.Cell>
						<Table.Cell />
						<Table.Cell class="print:hidden" />
						<Table.Cell class="text-right tabular-nums">{formatCents(total)}</Table.Cell>
					</Table.Row>
				</Table.Footer>
			</Table.Root>
		</Card.Root>
	{/snippet}

	{#snippet side()}
		<Card.Root>
			<Card.Header><Card.Title>{m.purchasing_supplier()}</Card.Title></Card.Header>
			<Card.Content>
				<dl class="grid gap-4">
					<DetailItem label={m.purchasing_supplier_name()} value={supplier.name} />
					<DetailItem label={m.purchasing_contact()} value={supplier.contactName} />
					<DetailItem
						label={m.purchasing_phone()}
						value={supplier.phone}
						href={supplier.phone ? `tel:${supplier.phone}` : undefined}
					/>
					<DetailItem
						label={m.purchasing_email()}
						value={supplier.email}
						href={supplier.email ? `mailto:${supplier.email}` : undefined}
					/>
				</dl>
			</Card.Content>
		</Card.Root>
		<Card.Root>
			<Card.Header><Card.Title>{m.purchasing_title()}</Card.Title></Card.Header>
			<Card.Content>
				<dl class="grid grid-cols-2 gap-4">
					<DetailItem
						label={m.purchasing_ordered_quantity()}
						value={order.orderedAt && formatDate(order.orderedAt)}
					/>
					<DetailItem
						label={m.purchasing_expected()}
						value={order.expectedOn && formatDate(order.expectedOn)}
					/>
					<DetailItem label={m.purchasing_reference()} value={order.reference} />
					<DetailItem label={m.purchasing_remarks()} value={order.remarks} />
				</dl>
			</Card.Content>
		</Card.Root>
	{/snippet}
</RecordPage>
