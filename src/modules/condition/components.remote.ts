/**
 * A unit's components, for their card on the unit's page: each with its article, the points that
 * check it, its latest condition and its status; and adding, changing, removing and ordering them.
 * Every office member may, as they may record conditions.
 */
import { and, asc, eq } from "drizzle-orm";
import * as v from "valibot";

import { unitTitle } from "#lib/equipment/index.ts";
import { unitBySerial } from "#lib/equipment/server/index.ts";
import { moveSchema } from "#lib/schema.ts";
import { editVersion } from "#lib/server/activity/version.ts";
import { currentTenant, inTenant, sameTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { equipment } from "#lib/server/db/schema.ts";
import { collect } from "#lib/server/extensions.ts";

import { articleCheckpoints, articles, checkpoints } from "./api/extensions.ts";
import { componentIdSchema, componentSchema } from "./form/component-schema.ts";
import { form, query } from "./remote-functions.ts";
import {
	addComponent,
	articlesById,
	changeComponent,
	checkpointsOf,
	moveComponent as moveOne,
	removeComponent as removeOne,
} from "./server/components.ts";
import { component } from "./server/schema.ts";
import { thresholdsOf } from "./server/settings.ts";
import { componentSql, conditionSql } from "./server/status-sql.ts";

/**
 * The components of the tenant's unit `serialNumber` (or a 404), in their order, each with its
 * article, its points, its latest condition and its status; the unit's checklist points they can be
 * checked by (the articles to link them to are `findArticles`'s); and which of the modules that
 * offer those the tenant has.
 */
export const getUnitComponents = query(v.string(), async (serialNumber) => {
	const unit = await unitBySerial(serialNumber, {
		id: equipment.id,
		serialNumber: equipment.serialNumber,
		name: equipment.name,
		manufacturer: equipment.manufacturer,
		model: equipment.model,
	});
	const part = componentSql(conditionSql());
	const rows = await db
		.select({
			version: editVersion("component", component.id),
			id: component.id,
			number: component.number,
			name: component.name,
			materialId: component.materialId,
			score: part.score,
			advice: part.advice,
			band: part.band,
			recordedAt: part.recordedAt,
			status: part.status,
			concern: part.concern,
		})
		.from(component)
		.innerJoin(
			equipment,
			and(sameTenant(equipment, component), eq(equipment.id, component.equipmentId)),
		)
		.where(and(eq(component.equipmentId, unit.id), inTenant(component)))
		.orderBy(asc(component.position), asc(component.id));
	const points = await checkpointsOf(rows.map((row) => row.id));
	const { modules } = currentTenant();
	const [offered, linked, thresholds] = await Promise.all([
		collect(checkpoints, {
			equipmentId: unit.id,
			ids: [...new Set([...points.values()].flat())],
		}),
		articlesById(rows.flatMap((row) => row.materialId ?? [])),
		thresholdsOf(),
	]);
	const hasChecklists = modules.includes("checklists");
	const pointIds = new Set(offered.flat().map((point) => point.id));
	return {
		unit: { id: unit.id, serialNumber: unit.serialNumber, title: unitTitle(unit) },
		components: rows.map((row) => ({
			...row,
			article: row.materialId === null ? null : (linked.get(row.materialId) ?? null),
			// Those of its points that are still a template's; all it has while checklists is off,
			// which offers none. The dialog shows, and so replaces, only those offered.
			checkpointIds: (points.get(row.id) ?? []).filter((id) => !hasChecklists || pointIds.has(id)),
		})),
		checkpoints: offered.flat(),
		thresholds,
		has: { materials: modules.includes("materials"), checklists: hasChecklists },
	};
});

/** How many articles a search of the component dialog answers at most. */
const ARTICLES_FOUND = 20;

/**
 * The tenant's articles whose SKU or name has every word of `search` (all, for an empty one), to
 * link a component to: the first so many by SKU, and whether more match (`more`), so a tenant with
 * any number of materials finds each one. Each with the points its shop product fixes
 * (`checkpointIds`), which choosing it checks. None while the tenant hasn't materials.
 */
export const findArticles = query(v.pipe(v.string(), v.maxLength(100)), async (search) => {
	const found = (await collect(articles, { search, limit: ARTICLES_FOUND + 1 })).flat();
	const shown = found.slice(0, ARTICLES_FOUND);
	const shopPoints = shown.length
		? (
				await collect(articleCheckpoints, { materialIds: shown.map((article) => article.id) })
			).flat()
		: [];
	const fixes = new Map(shopPoints.map((each) => [each.materialId, each.templateItemIds]));
	return {
		articles: shown.map((article) => ({ ...article, checkpointIds: fixes.get(article.id) ?? [] })),
		more: found.length > ARTICLES_FOUND,
	};
});

/**
 * Adds a component to a unit, or changes one (with its id). Like the others below, logged on the
 * unit, which its cards watch (`refreshOnRecordChange()`).
 */
export const saveComponent = form(
	componentSchema,
	async ({ serialNumber, id, version, shownMaterialIds, shownCheckpointIds, ...input }) => {
		const shown = { materialIds: shownMaterialIds, checkpointIds: shownCheckpointIds };
		await (id === null
			? addComponent(serialNumber, input)
			: changeComponent(id, input, shown, version));
	},
);

/** Removes a component, with its conditions. */
export const removeComponent = form(componentIdSchema, ({ id }) => removeOne(id));

/** Moves a component one place up or down among its unit's. */
export const moveComponent = form(moveSchema, ({ id, direction }) => moveOne(id, direction));
