<!--
	@component
	One unit's checklist on the engineer portal, filled in on a phone: its points under their groups,
	three big buttons each (Goed, Afkeur, N.v.t.), the remark a rejection needs, the general remark for
	the customer, and "Complete" once every point is answered. Below a rejection, what the modules ask
	about it (`checklists.field.rejected`), e.g. its defect's grade and photos. Each answer is saved as it's given, in
	the order given; one that fails to save is taken back and said so (`checklistDraft()`). Completed,
	or when the order isn't in progress, it shows what was found. Below it, what the modules that
	enhance checklists ask about the unit (`checklists.field.checklist`), e.g. its condition once the
	checklist is done.
-->
<script lang="ts">
	import CameraIcon from "@lucide/svelte/icons/camera";
	import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
	import CircleMinusIcon from "@lucide/svelte/icons/circle-minus";
	import CircleXIcon from "@lucide/svelte/icons/circle-x";
	import { toast } from "svelte-sonner";

	import { unitTitle } from "#lib/equipment/index.ts";
	import ExtensionSlot from "#lib/extensions/extension-slot.svelte";
	import { formatDate, formatDateTime, formatNumber } from "#lib/i18n/index.ts";
	import type { FollowUpDraft } from "#lib/portal/extensions.ts";
	import { getPhotoFocus, hasPhotoFocus } from "#lib/portal/photo-focus.ts";
	import VisitEdit from "#lib/portal/visit-edit.svelte";
	import {
		pointEdits,
		visitDraft,
		visitSuggestions,
		watchSignedWork,
	} from "#lib/portal/visit-edits.svelte.ts";
	import { visitSection } from "#lib/portal/visit-progress.svelte.ts";

	import { fieldChecklist, fieldRejected } from "../api/extensions.ts";
	import { checklistDraft } from "../detail/checklist-draft.svelte.ts";
	import ChecklistPoints from "../detail/checklist-points.svelte";
	import { completerName, pickedResultClasses } from "../display.ts";
	import { checklistLabels } from "../labels.ts";
	import {
		type EarlierFinding,
		isAnswered,
		type PointResult,
		pointResults,
		rejections,
		textLimits,
	} from "../model.ts";
	import OutcomeBadge from "../ui/outcome-badge.svelte";
	import { answer, complete, remarkForCustomer, remarkOn } from "./field-checklists.remote.ts";

	const photos = hasPhotoFocus() ? getPhotoFocus() : undefined;
	interface Point {
		id: number;
		group: string;
		text: string;
		result: PointResult | null;
		remark: string | null;
	}

	let {
		checklist,
		canChange,
		onfollowup,
	}: {
		checklist: {
			id: number;
			name: string;
			norm: string | null;
			kind: "inspection" | "maintenance";
			status: "draft" | "completed";
			remarks: string | null;
			completedAt: Temporal.Instant | null;
			engineer: string | null;
			office: string | null;
			order: { number: string };
			unit: {
				id: number;
				name: string | null;
				manufacturer: string;
				model: string;
				serialNumber: string;
				location: string | null;
			};
			results: Point[];
			earlier?: Record<number, EarlierFinding>;
			history?: EarlierFinding[];
		};
		canChange: boolean;
		onfollowup?: (draft: FollowUpDraft) => void;
	} = $props();

	// What the engineer gives, kept here as they go (see `checklistDraft()`).
	const draft = checklistDraft(() => checklist, {
		answer,
		remarkOn,
		remarkForCustomer,
		complete,
	});

	watchSignedWork(m.portal_inspection_changed, () => draft.recorded);
	const suggestions = visitSuggestions();
	const editable = $derived(canChange && checklist.status === "draft");
	// A remark remains on the customer’s report even if the answer changes.
	// Keep the field mounted while replacing its last character.
	let editingRemark = $state<number>();
	visitDraft({
		label: () => [unitTitle(checklist.unit), checklist.unit.serialNumber].join(" · "),
		detail: () => draft.outstanding?.remark || draft.remarks,
		pending: () => draft.saving > 0 || draft.completing,
		dirty: () => editable && draft.unconfirmed,
		get failed() {
			return draft.failed;
		},
		target: () =>
			document.getElementById(
				draft.outstanding ? `explain-${draft.outstanding.id}` : `remarks-${checklist.id}`,
			),
		submit() {
			draft.flush();
			return true;
		},
		discard: () => draft.discardRemarks(),
	});
	const pending = pointEdits();
	const edit = $derived(pending(draft.points.map((point) => point.id)));
	const groups = $derived([...Map.groupBy(draft.points, (point) => point.group)]);

	const progress = $derived(
		m.checklists_progress({
			answered: formatNumber(draft.counts.answered),
			total: formatNumber(draft.counts.total),
		}),
	);
	visitSection(() => {
		const done = checklist.status === "completed";
		const rejected = rejections(draft.points);
		const missing =
			draft.points.find((point) => point.result === "nok" && !isAnswered(point)) ??
			draft.points.find((point) => !isAnswered(point));
		const saving = draft.completing || draft.saving > 0;
		const detail = done
			? rejected
				? m.checklists_rejected_count({ count: rejected })
				: m.checklists_approved()
			: saving
				? m.checklists_saving()
				: missing
					? progress
					: m.checklists_complete();
		return {
			id: `checklist-${checklist.id}`,
			title: [unitTitle(checklist.unit), checklist.unit.serialNumber].join(" · "),
			detail,
			shortcuts: draft.points
				.filter((point) => !point.result && checklist.earlier?.[point.id])
				.map((point) => ({
					id: String(point.id),
					label: m.checklists_earlier_shortcut({ point: point.text }),
					focus: () => document.getElementById(`answer-${point.id}`),
				})),
			warning:
				!done && draft.problems.unexplained
					? m.checklists_progress_reason({ count: draft.problems.unexplained })
					: undefined,
			state: done ? "ready" : saving ? "saving" : "required",
			focus: () =>
				document.getElementById(
					missing
						? missing.result === "nok"
							? `explain-${missing.id}`
							: `answer-${missing.id}`
						: `finish-${checklist.id}`,
				),
		};
	});

	async function completeIt() {
		if (await draft.complete()) {
			toast.success(m.checklists_completed_toast({ unit: unitTitle(checklist.unit) }));
		}
	}

	function useText(point: Point, text: string) {
		draft.setRemark(point, text);
		draft.flushRemark(point);
		document.getElementById(`explain-${point.id}`)?.focus();
	}

	const icons = { ok: CircleCheckIcon, nok: CircleXIcon, na: CircleMinusIcon };
</script>

{#snippet followUp(point: Point)}
	{#if onfollowup}
		<Button
			type="button"
			class="min-h-11 self-start"
			disabled={!!draft.saving || draft.completing || draft.outstanding?.id === point.id}
			variant="outline"
			onclick={() =>
				onfollowup?.({
					unitId: checklist.unit.id,
					pointId: point.id,
					description: [point.text, point.remark?.trim()].filter(Boolean).join(" — "),
				})}
		>
			{m.orders_follow_up()}
		</Button>
	{/if}
{/snippet}

{#snippet finding(item: EarlierFinding, unit = false)}
	{const details = $derived({
		date: formatDate(item.completedAt),
		outcome:
			item.result === "nok"
				? m.checklists_site_rejected()
				: checklistLabels.label("pointResult", item.result),
	})}
	<div class="border-l-2 pl-3 text-sm wrap-anywhere text-muted-foreground" data-earlier-finding>
		<p class="text-xs font-medium">
			{unit ? m.checklists_earlier_unit(details) : m.checklists_earlier_point(details)}
		</p>
		{#if unit}<p>{item.text}</p>{/if}
		{#if item.remark}<p class="whitespace-pre-line">{item.remark}</p>{/if}
	</div>
{/snippet}

<Card.Root data-field-checklist={checklist.unit.serialNumber}>
	<Card.Header>
		<Card.Title>{unitTitle(checklist.unit)}</Card.Title>
		<Card.Description>
			{checklist.name}{checklist.norm ? ` · ${checklist.norm}` : ""} · {checklistLabels.label(
				"checklistKind",
				checklist.kind,
			)}
		</Card.Description>
		<Card.Action>
			{#if checklist.status === "completed"}
				<OutcomeBadge {checklist} />
			{:else}
				<span class="text-sm font-medium tabular-nums" data-progress>
					{progress}
				</span>
			{/if}
		</Card.Action>
	</Card.Header>
	<Card.Content class="flex flex-col gap-5">
		{#if !editable}
			{#if checklist.status === "completed" && checklist.completedAt}
				<p class="text-sm text-muted-foreground">
					{m.checklists_completed_by({
						name: completerName(checklist) ?? m.checklists_someone(),
						date: formatDateTime(checklist.completedAt),
					})}
				</p>
			{/if}
			<ChecklistPoints
				rejected={followUp}
				results={checklist.results}
				remarks={checklist.remarks}
				grouped
			/>
		{:else}
			{#each checklist.history ?? [] as past (past.id)}
				{@render finding(past, true)}
			{/each}
			{#each groups as [group, items] (group)}
				<fieldset class="flex min-w-0 flex-col gap-4" data-group={group}>
					{#if group}
						<legend class="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
							{group}
						</legend>
					{/if}
					{#each items as point (point.id)}
						{const previous = $derived(checklist.earlier?.[point.id])}
						{const missing = $derived(draft.tried && !isAnswered(point))}
						<div class="flex flex-col gap-2" data-point={point.text}>
							<div class="flex items-center justify-between gap-2">
								<p class={["text-sm", missing && "text-destructive"]} id={`point-${point.id}`}>
									{point.text}
								</p>
								{#if photos?.enabled}
									<Button
										size="icon-lg"
										variant="ghost"
										href={photos.href}
										aria-label={m.orders_photo_for({ source: point.text })}
										onclick={() => photos?.choose(checklist.unit.id, point.id)}
										><CameraIcon /></Button
									>
								{/if}
							</div>
							{#if previous}
								{@render finding(previous)}
							{/if}
							<div
								class="grid grid-cols-3 gap-2"
								role="group"
								aria-labelledby={`point-${point.id}`}
							>
								{#each pointResults as result (result)}
									{const Icon = $derived(icons[result])}
									<Button
										id={result === "ok" ? `answer-${point.id}` : undefined}
										type="button"
										variant="outline"
										class={[
											"h-auto min-h-12 flex-wrap gap-1 px-1 text-sm",
											pickedResultClasses[result],
										]}
										aria-pressed={point.result === result}
										onclick={() => draft.setResult(point, result)}
									>
										<Icon data-icon="inline-start" />
										{checklistLabels.label("pointResult", result)}
									</Button>
								{/each}
							</div>
							{#if point.result === "nok" || point.remark || editingRemark === point.id}
								<Textarea
									id={`explain-${point.id}`}
									class="scroll-mt-[clamp(3rem,100dvh-42rem,9rem)]"
									bind:value={() => point.remark ?? "", (value) => draft.setRemark(point, value)}
									onfocus={() => (editingRemark = point.id)}
									onblur={() => {
										editingRemark = undefined;
										draft.flushRemark(point);
									}}
									rows={2}
									maxlength={500}
									placeholder={m.checklists_remark_placeholder()}
									aria-label={m.checklists_remark_label({ point: point.text })}
									aria-invalid={missing || undefined}
								/>
							{/if}
							{#if point.result === "nok"}
								{const text = $derived(
									previous?.result === "nok" ? previous.remark?.trim() : undefined,
								)}
								{#if !point.remark && !draft.saving && !draft.completing}
									{#each suggestions.findings(checklist.unit.id) as finding, i (i)}
										{#if finding.text.length <= textLimits.remark}
											<section data-private class="flex flex-col gap-1">
												<p class="text-sm text-muted-foreground">“{finding.evidence}”</p>
												<Button
													type="button"
													variant="outline"
													class="h-auto min-h-12 whitespace-normal"
													onclick={() => {
														if (suggestions.useFinding(finding)) useText(point, finding.text);
													}}
												>
													{m.checklists_use_finding({ text: finding.text })}
												</Button>
											</section>
										{/if}
									{/each}
								{/if}
								{#if text && text.length <= textLimits.remark && !point.remark && !draft.saving && !draft.completing}
									<Button
										type="button"
										variant="outline"
										class="min-h-11 self-start"
										onclick={() => useText(point, text)}
									>
										{m.checklists_use_text()}
									</Button>
								{/if}
								{@render followUp(point)}
								{#if missing}
									<p class="text-sm text-destructive">{m.checklists_remark_required()}</p>
								{/if}
								<ExtensionSlot
									point={fieldRejected}
									props={{
										number: checklist.order.number,
										equipmentId: checklist.unit.id,
										pointId: point.id,
									}}
								/>
							{/if}
						</div>
					{/each}
				</fieldset>
			{/each}
			<div class="flex flex-col gap-2">
				<Label for={`remarks-${checklist.id}`}>{m.checklists_remarks()}</Label>
				<Textarea
					id={`remarks-${checklist.id}`}
					bind:value={draft.remarks}
					onblur={() => draft.flushRemarks()}
					rows={3}
					maxlength={2000}
					placeholder={m.checklists_remarks_placeholder()}
				/>
			</div>
			<div class="flex flex-col gap-2">
				{#if edit}
					<VisitEdit {edit} />
				{/if}
				<Button
					id={`finish-${checklist.id}`}
					type="button"
					size="lg"
					class="h-12 text-base"
					disabled={draft.completing || !!edit?.pending()}
					onclick={completeIt}
				>
					<CircleCheckIcon data-icon="inline-start" />
					{m.checklists_complete()}
				</Button>
				<p class="text-xs text-muted-foreground" aria-live="polite" data-save-state>
					{#if draft.tried && draft.problems.unanswered}
						<span class="text-destructive">
							{m.checklists_complete_unanswered({ count: draft.problems.unanswered })}
						</span>
					{:else if draft.tried && draft.problems.unexplained}
						<span class="text-destructive">
							{m.checklists_complete_unexplained({ count: draft.problems.unexplained })}
						</span>
					{:else if draft.saving}
						{m.checklists_saving()}
					{:else}
						{m.checklists_saved_as_you_go()}
					{/if}
				</p>
			</div>
		{/if}
		<ExtensionSlot
			point={fieldChecklist}
			props={{
				number: checklist.order.number,
				equipmentId: checklist.unit.id,
				completed: checklist.status === "completed",
				canChange,
			}}
		/>
	</Card.Content>
</Card.Root>
