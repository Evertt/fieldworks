<script lang="ts">
	import { resolve } from "$app/paths";
	import HandshakeIcon from "@lucide/svelte/icons/handshake";

	import { refreshOnRecordChange } from "#lib/components/activity/change-feed.svelte.ts";
	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import ConfirmDialog from "#lib/components/form/confirm-dialog.svelte";
	import FormDialog from "#lib/components/form/form-dialog.svelte";
	import SelectField from "#lib/components/form/select-field.svelte";
	import { ran } from "#lib/components/form/submitted.ts";
	import TextField from "#lib/components/form/text-field.svelte";
	import { formatDate, formatNumber, label } from "#lib/i18n/index.ts";
	import { SignOff } from "#lib/orders/components.ts";

	import { beforeDispatch, closed, type Progress } from "../../model.ts";
	import {
		getShares,
		sendOrder,
		finishOrder,
		withdrawOrder,
		partnerNote,
		selectPartnerPhoto,
	} from "../../partners.remote.ts";

	let { id, number }: { id: number; number: string } = $props();
	const data = $derived(await getShares(number));
	const send = $derived(sendOrder.for(String(id)));
	const refresh = () => getShares(number).refresh();
	refreshOnRecordChange(
		() => ({ type: "order", id }),
		refresh,
		() => data.readAt,
	);
	refreshOnActivity(refresh, { types: ["partnership"] });
	const fields = {
		description: m.orders_field_description,
		priority: m.orders_field_priority,
		day: m.partnerships_requested_day,
	};
	function progress(status: Progress) {
		switch (status) {
			case "quote":
				return m.partnerships_accepted();
			case "scheduled":
				return m.partnerships_planned();
			case "rejected":
				return m.partnerships_enum_partnership_rejected();
			case "withdrawn":
				return m.partnerships_enum_partnership_withdrawn();
			default:
				return label("orderStatus", status);
		}
	}
</script>

{#if data.partners.length || data.shares.length}
	<Card.Root data-partners>
		<Card.Header>
			<Card.Title class="flex items-center gap-2"
				><HandshakeIcon class="size-4" />{m.partnerships_title()}</Card.Title
			>
			{#if data.partners.length}
				<Card.Action>
					<FormDialog
						form={send}
						title={m.partnerships_send()}
						description={m.partnerships_share_help()}
						submitLabel={m.partnerships_send()}
						hidden={{ orderId: String(id) }}
						done={m.partnerships_done()}
						reset
					>
						{#snippet trigger(props)}<Button {...props} variant="outline" size="sm"
								>{m.partnerships_send()}</Button
							>{/snippet}
						<div class="grid gap-4">
							<SelectField
								field={send.fields.partnerId}
								label={m.partnerships_partner()}
								options={data.partners}
								placeholder={m.partnerships_partner()}
							/>
							<TextField field={send.fields.message} label={m.partnerships_message()} multiline />
						</div>
					</FormDialog>
				</Card.Action>
			{/if}
		</Card.Header>
		{#each data.shares as row (row.id)}
			{@const ref = { name: row.name, number: row.number }}
			<Card.Content class="grid gap-3 text-sm">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<p class="font-medium">
						{row.incoming ? m.partnerships_from(ref) : m.partnerships_to(ref)}
					</p>
					<p>
						{progress(row.status)}{#if row.day}{" · " +
								formatDate(Temporal.PlainDate.from(row.day))}{/if}
					</p>
				</div>
				{#if row.message}<p class="whitespace-pre-line">{row.message}</p>{/if}
				{#if row.reason}<p class="text-destructive">{row.reason}</p>{/if}
				{#if row.conflicts.length}
					<div class="rounded-md bg-warning/10 p-3">
						{m.partnerships_conflict({
							fields: row.conflicts.map((key) => fields[key]()).join(", "),
						})}
						{#if row.proposal}
							{#each row.conflicts as field (field)}
								<p>
									{fields[field]()} · {field === "priority"
										? label("orderPriority", row.proposal.priority)
										: field === "day" && row.proposal.day
											? formatDate(Temporal.PlainDate.from(row.proposal.day))
											: (row.proposal[field] ?? "—")}
								</p>
							{/each}
						{/if}
					</div>
				{/if}
				{#if row.incoming && !closed(row.status)}
					{#if data.photos.length}
						<p class="text-muted-foreground">{m.partnerships_photos_help()}</p>
						<div class="flex flex-wrap gap-3">
							{#each data.photos as photo, i (photo.id)}
								{@const url = resolve("/photos/[id]", { id: String(photo.id) })}
								<div class="grid justify-items-start gap-1">
									<a href={url} target="_blank" rel="noreferrer"
										><img
											src={url}
											class="size-24 rounded-md object-cover"
											alt={m.partnerships_photo({ number: formatNumber(i + 1) })}
										/></a
									>
									{#if row.result && photo.selected}
										<span>{m.partnerships_shared()}</span>
									{:else}
										{@const action = photo.selected
											? m.partnerships_unselect()
											: m.partnerships_share_photo()}
										<ConfirmDialog
											form={selectPartnerPhoto.for(String(photo.id))}
											hidden={{
												id: String(row.id),
												photoId: String(photo.id),
												action: photo.selected ? "remove" : "share",
											}}
											title={action}
											description={m.partnerships_photos_help()}
											confirmLabel={action}
											done={m.partnerships_done()}
										>
											{#snippet trigger(props)}<Button {...props} size="sm" variant="outline"
													>{action}</Button
												>{/snippet}
										</ConfirmDialog>
									{/if}
								</div>
							{/each}
						</div>
					{/if}
					{@const note = partnerNote.for(String(row.id))}
					<p class="text-muted-foreground">{m.partnerships_note_help()}</p>
					{#if row.note}<p class="whitespace-pre-line">{row.note}</p>{/if}
					<FormDialog
						form={note}
						title={m.partnerships_note()}
						hidden={{ id: String(row.id) }}
						done={m.partnerships_done()}
					>
						{#snippet trigger(props)}<Button
								{...props}
								size="sm"
								variant="outline"
								class="justify-self-start">{m.partnerships_note()}</Button
							>{/snippet}
						<TextField
							field={note.fields.note}
							label={m.partnerships_note()}
							value={row.note}
							multiline
						/>
					</FormDialog>
				{:else if !row.incoming && beforeDispatch(row.status)}
					<ConfirmDialog
						form={withdrawOrder.for(String(row.id))}
						hidden={{ id: String(row.id) }}
						title={m.partnerships_confirm({
							action: m.partnerships_withdraw_order(),
							name: row.name,
						})}
						confirmLabel={m.partnerships_withdraw_order()}
						destructive
						done={m.partnerships_done()}
					>
						{#snippet trigger(props)}<Button
								{...props}
								variant="outline"
								size="sm"
								class="justify-self-start">{m.partnerships_withdraw_order()}</Button
							>{/snippet}
					</ConfirmDialog>
				{:else if !row.incoming && row.result}
					<p>{m.partnerships_hours({ hours: formatNumber(row.result.hours) })}</p>
					{#if row.note}<p class="whitespace-pre-line">{row.note}</p>{/if}
					{#if row.result.parts.length}
						<div>
							<p class="font-medium">{m.partnerships_parts()}</p>
							{#each row.result.parts as part, i (i)}
								<p>
									{formatNumber(part.quantity)}
									{part.unit === "pcs" ? m.partnerships_pieces() : part.unit} · {part.name} ({part.sku})
								</p>
							{/each}
						</div>
					{/if}
					{#if row.result.signoff}<SignOff signoff={row.result.signoff} />{/if}
					<div class="flex flex-wrap gap-2">
						{#each Array(row.result.photos) as _, i (i)}
							{@const url = resolve("/(app)/(modules)/partners/photos/[share]/[photo]", {
								share: String(row.id),
								photo: String(i),
							})}
							<a href={url} target="_blank" rel="noreferrer"
								><img
									src={url}
									alt={m.partnerships_photo({ number: formatNumber(i + 1) })}
									class="size-24 rounded-md object-cover"
								/></a
							>
						{/each}
					</div>
					{#if data.canFinish}<Button
							class="justify-self-start"
							onclick={() => ran(finishOrder(row.id))}>{m.partnerships_complete()}</Button
						>{/if}
				{/if}
			</Card.Content>
		{/each}
	</Card.Root>
{/if}
