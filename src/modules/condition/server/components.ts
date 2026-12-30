/**
 * A unit's components ("onderdelen"): added, changed, removed and put in order by an office member
 * on the unit's page, each numbered (`OC-0001`), with its article (a material, with the materials
 * module on, `condition.articles`) and the checklist points that check it (its unit's template's,
 * with checklists on, `condition.checkpoints`; by default its article's shop points,
 * `condition.articleCheckpoints`). Each change is made and logged in a transaction, against the
 * unit. Another tenant's unit or component is a 404, also by a tampered id; an article or a point
 * that isn't the tenant's (or the unit's) is refused.
 */
import { and, asc, eq, sql } from "drizzle-orm";

import { equipmentSubject } from "#lib/activity/index.ts";
import { unitBySerial } from "#lib/equipment/server/index.ts";
import { type MoveDirection } from "#lib/schema.ts";
import { recordActivity } from "#lib/server/activity/index.ts";
import { refuseIfChanged } from "#lib/server/activity/version.ts";
import { currentTenant, idInTenant, inTenant, sameTenant } from "#lib/server/auth/index.ts";
import { db, type Transaction, type Runner } from "#lib/server/db/index.ts";
import { inList, insertRows } from "#lib/server/db/parameters.ts";
import { equipment } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";
import { replaceShown } from "#lib/server/forms.ts";
import { type NumberTarget, nextNumber } from "#lib/server/numbering.ts";
import { deleteAndLog, nextPosition, reorder, orNotFound } from "#lib/server/records.ts";
import { Refused } from "#lib/server/refused.ts";
import type { PointArticle, UnitPoint } from "#modules/checklists/api/extensions.ts";
import type { PartQuery, PartSuggestion } from "#modules/materials/api/extensions.ts";

import { componentLabel } from "../activity.ts";
import { type Article, articleCheckpoints, articles, checkpoints } from "../api/extensions.ts";
import { componentNumber, COMPONENTS_MAX } from "../model.ts";
import { componentPhotoFiles } from "./photos.ts";
import { component, componentCheckpoint } from "./schema.ts";

/** Components are numbered per tenant, `OC-0001`. */
const componentNumbers: NumberTarget = {
	format: componentNumber,
	table: component,
	column: component.number,
};

/** What's saved of a component: its name, its article (none for none) and the points that check it. */
export interface ComponentInput {
	name: string;
	materialId: number | null;
	checkpointIds: number[];
}

/** Which of a component's own its dialog showed: only those may it take off (`replaceShown()`). */
interface ShownOfComponent {
	materialIds: readonly number[];
	checkpointIds: readonly number[];
}

/** The tenant's articles with `ids`, by id (none while it hasn't materials). */
export async function articlesById(ids: readonly number[]): Promise<Map<number, Article>> {
	const unique = [...new Set(ids)];
	if (!unique.length) return new Map();
	const found = (await collect(articles, { ids: unique })).flat();
	return new Map(found.map((article) => [article.id, article]));
}

/**
 * The template points that check each of the tenant's components `componentIds`, in `tx`: their
 * ids by component (none for a component without).
 */
export async function checkpointsOf(
	componentIds: readonly number[],
	tx: Transaction | typeof db = db,
): Promise<Map<number, number[]>> {
	if (!componentIds.length) return new Map();
	const links = await tx
		.select({
			componentId: componentCheckpoint.componentId,
			templateItemId: componentCheckpoint.templateItemId,
		})
		.from(componentCheckpoint)
		.where(
			and(inList(componentCheckpoint.componentId, componentIds), inTenant(componentCheckpoint)),
		);
	const byComponent = new Map<number, number[]>();
	for (const link of links) {
		byComponent.set(link.componentId, [
			...(byComponent.get(link.componentId) ?? []),
			link.templateItemId,
		]);
	}
	return byComponent;
}

/** The tenant's unit `serialNumber`, in `tx`, or a 404. */
const unitOf = (tx: Runner, serialNumber: string) =>
	unitBySerial(serialNumber, { id: equipment.id, serialNumber: equipment.serialNumber }, tx);

/** The tenant's component `id` with its unit and its points, in `tx`, or a 404. */
async function componentOf(tx: Transaction, id: number) {
	const found = orNotFound(
		await tx
			.select({
				id: component.id,
				number: component.number,
				name: component.name,
				materialId: component.materialId,
				position: component.position,
				unit: { id: equipment.id, serialNumber: equipment.serialNumber },
			})
			.from(component)
			.innerJoin(
				equipment,
				and(sameTenant(equipment, component), eq(equipment.id, component.equipmentId)),
			)
			.where(idInTenant(component, id)),
		m.condition_component_not_found(),
	);
	const points = (await checkpointsOf([id], tx)).get(id) ?? [];
	return { ...found, checkpointIds: points.toSorted((a, b) => a - b) };
}

/**
 * The input as it's saved: its article one of the tenant's, and its points the unit's (its
 * template's); a 400 otherwise, but for what the component `had`, which it may keep also when
 * materials or checklists is off or can't answer. A new component (`had` nothing) without points gets
 * its article's shop points, those the unit can be checked by.
 */
async function checked(
	equipmentId: number,
	input: ComponentInput,
	had?: { materialId: number | null; checkpointIds: readonly number[] },
) {
	const { materialId } = input;
	const article =
		materialId === null ? null : ((await articlesById([materialId])).get(materialId) ?? null);
	if (materialId !== null && !article && materialId !== had?.materialId) {
		throw new Refused(m.condition_component_article_not_found());
	}
	const offered = (await collect(checkpoints, { equipmentId, ids: [] })).flat();
	const allowed = new Set([...offered.map((point) => point.id), ...(had?.checkpointIds ?? [])]);
	let checkpointIds = [...new Set(input.checkpointIds)];
	if (checkpointIds.some((id) => !allowed.has(id))) {
		throw new Refused(m.condition_component_checkpoint_not_found());
	}
	if (!had && !checkpointIds.length && article) {
		const shop = (await collect(articleCheckpoints, { materialIds: [article.id] })).flat();
		checkpointIds = shop
			.flatMap((each) => each.templateItemIds)
			.filter((id, i, all) => allowed.has(id) && all.indexOf(id) === i);
	}
	return { materialId, article, checkpointIds: checkpointIds.sort((a, b) => a - b) };
}

/** What's logged of a component: its name, its article's SKU and how many points check it. For a swap the counts alone would hide the edit, so compare the point lists. */
const logged = (
	name: string,
	article: Article | null,
	checkpointIds: readonly number[],
	compareIds = false,
) => ({
	name,
	article: article?.sku ?? null,
	checkpoints: compareIds ? checkpointIds : checkpointIds.length,
});

/** Sets the points that check the component `id`, in `tx`. */
async function setCheckpoints(tx: Transaction, id: number, checkpointIds: readonly number[]) {
	await tx
		.delete(componentCheckpoint)
		.where(and(eq(componentCheckpoint.componentId, id), inTenant(componentCheckpoint)));
	await insertRows(
		tx,
		componentCheckpoint,
		checkpointIds.map((templateItemId) => ({
			organizationId: currentTenant().organizationId,
			componentId: id,
			templateItemId,
		})),
	);
}

/** Adds a component to the tenant's unit `serialNumber`, last; returns its number. */
export function addComponent(serialNumber: string, input: ComponentInput) {
	return db.transaction(async (tx) => {
		const unit = await unitOf(tx, serialNumber);
		const ofUnit = eq(component.equipmentId, unit.id);
		const [{ count }] = await tx
			.select({ count: sql<number>`count(*)`.mapWith(Number) })
			.from(component)
			.where(and(ofUnit, inTenant(component)));
		if (count >= COMPONENTS_MAX) {
			throw new Refused(m.condition_components_max({ max: COMPONENTS_MAX }));
		}
		const { materialId, article, checkpointIds } = await checked(unit.id, input);
		const number = await nextNumber(tx, componentNumbers);
		const [made] = await tx
			.insert(component)
			.values({
				organizationId: currentTenant().organizationId,
				equipmentId: unit.id,
				number,
				name: input.name,
				materialId,
				position: await nextPosition(tx, component, ofUnit),
			})
			.returning({ id: component.id });
		await setCheckpoints(tx, made.id, checkpointIds);
		await recordActivity(tx, {
			action: "created",
			subject: {
				type: "component",
				id: made.id,
				label: componentLabel({ serialNumber: unit.serialNumber, number, name: input.name }),
			},
			parent: equipmentSubject(unit),
			after: logged(input.name, article, checkpointIds),
		});
		return { number, serialNumber: unit.serialNumber };
	});
}

/** Changes the tenant's component `id`: its name, and of its article and points what was `shown`. */
export function changeComponent(
	id: number,
	input: ComponentInput,
	shown: ShownOfComponent,
	version?: number,
) {
	return db.transaction(async (tx) => {
		const found = await componentOf(tx, id);
		// A component has one article: the chosen one, else its own if that wasn't shown.
		const [articleId = null] = replaceShown(found.materialId === null ? [] : [found.materialId], {
			shown: shown.materialIds,
			chosen: input.materialId === null ? [] : [input.materialId],
		});
		const { materialId, article, checkpointIds } = await checked(
			found.unit.id,
			{
				name: input.name,
				materialId: articleId,
				checkpointIds: replaceShown(found.checkpointIds, {
					shown: shown.checkpointIds,
					chosen: input.checkpointIds,
				}),
			},
			found,
		);
		await refuseIfChanged(tx, { type: "component", id }, version ?? 0);
		await tx
			.update(component)
			.set({ name: input.name, materialId })
			.where(idInTenant(component, id));
		await setCheckpoints(tx, id, checkpointIds);
		const compareIds = found.checkpointIds.length === checkpointIds.length;
		const before = (await articlesById(found.materialId === null ? [] : [found.materialId])).get(
			found.materialId ?? 0,
		);
		await recordActivity(tx, {
			action: "updated",
			subject: {
				type: "component",
				id,
				label: componentLabel({
					serialNumber: found.unit.serialNumber,
					number: found.number,
					name: input.name,
				}),
			},
			parent: equipmentSubject(found.unit),
			before: logged(found.name, before ?? null, found.checkpointIds, compareIds),
			after: logged(input.name, article, checkpointIds, compareIds),
		});
		return { serialNumber: found.unit.serialNumber };
	});
}

/**
 * Removes the tenant's component `id`, with its points and conditions; then the files of their
 * defects' photos, once that has committed.
 */
export async function removeComponent(id: number) {
	const { serialNumber, release } = await db.transaction(async (tx) => {
		const found = await componentOf(tx, id);
		const release = await componentPhotoFiles(tx, id);
		await deleteAndLog(component, {
			tx,
			subject: {
				type: "component",
				id,
				label: componentLabel({
					serialNumber: found.unit.serialNumber,
					number: found.number,
					name: found.name,
				}),
			},
			parent: equipmentSubject(found.unit),
		});
		return { serialNumber: found.unit.serialNumber, release };
	});
	await release();
	return { serialNumber };
}

/**
 * Moves the tenant's component `id` one place up or down among its unit's components; nothing at
 * the edge. Their places are renumbered from 0.
 */
export function moveComponent(id: number, direction: MoveDirection) {
	return db.transaction(async (tx) => {
		const found = await componentOf(tx, id);
		const ofUnit = eq(component.equipmentId, found.unit.id);
		const changed = await reorder(tx, component, id, direction, ofUnit);
		const moved = changed.find((each) => each.id === id);
		if (!moved) return { serialNumber: found.unit.serialNumber };
		await recordActivity(tx, {
			action: "updated",
			subject: {
				type: "component",
				id,
				label: componentLabel({
					serialNumber: found.unit.serialNumber,
					number: found.number,
					name: found.name,
				}),
			},
			parent: equipmentSubject(found.unit),
			// Their place as the card counts them, from 1.
			before: { position: found.position + 1 },
			after: { position: moved.to + 1 },
		});
		return { serialNumber: found.unit.serialNumber };
	});
}

/**
 * `checklists.pointArticles`: the articles of the units' components that the points check, a
 * point and unit each (the first component's, in their order, if several).
 */
export async function componentArticles({
	points,
	runner = db,
}: {
	runner?: Runner;
	points: readonly UnitPoint[];
}): Promise<PointArticle[]> {
	if (!points.length) return [];
	const found = await runner
		.select({
			equipmentId: component.equipmentId,
			templateItemId: componentCheckpoint.templateItemId,
			materialId: component.materialId,
		})
		.from(componentCheckpoint)
		.innerJoin(
			component,
			and(
				sameTenant(component, componentCheckpoint),
				eq(component.id, componentCheckpoint.componentId),
			),
		)
		.where(
			and(
				inList(component.equipmentId, [...new Set(points.map((point) => point.equipmentId))]),
				inList(componentCheckpoint.templateItemId, [
					...new Set(points.map((point) => point.templateItemId)),
				]),
				sql`${component.materialId} is not null`,
				inTenant(componentCheckpoint),
			),
		)
		.orderBy(asc(component.position), asc(component.id));
	return points.flatMap((point) => {
		const match = found.find(
			(row) => row.equipmentId === point.equipmentId && row.templateItemId === point.templateItemId,
		);
		return match?.materialId ? [{ ...point, materialId: match.materialId }] : [];
	});
}

/** An exact component match comes first. Keep other known links on a single-unit job. */
export async function componentParts({
	singleUnit,
	points,
	runner = db,
}: PartQuery): Promise<PartSuggestion[]> {
	const matched = await componentArticles({ points, runner });
	const parts: PartSuggestion[] = matched.map(({ equipmentId, materialId }) => ({
		equipmentId,
		materialId,
		source: "component",
	}));
	if (!singleUnit) return parts;
	const rows = await runner
		.select({ materialId: component.materialId })
		.from(component)
		.where(and(inTenant(component), eq(component.equipmentId, singleUnit)))
		.orderBy(asc(component.position), asc(component.id));
	for (const { materialId } of rows) {
		if (materialId) parts.push({ equipmentId: singleUnit, materialId, source: "unit" });
	}
	return parts;
}
