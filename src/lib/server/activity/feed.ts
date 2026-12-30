/**
 * The activity log as the feed shows it: rows of `activity` made into entries, each with its
 * subject's noun, its changes with the names they refer to, and what its link is found by, in the
 * request's language. The queries that use it are in `#lib/components/activity/activity.remote.ts`.
 */
import { and, desc, eq, or, sql } from "drizzle-orm";

import {
	type Change,
	type CoreReferenceType,
	coreReferenceTypes,
	describeChanges,
	isGone,
	type Names,
	referencedIds,
	type ReferenceType,
	subjectNoun,
	type SubjectType,
	subjectTypes,
} from "#lib/activity/index.ts";
import { isManager } from "#lib/auth/roles.ts";
import { brand } from "#lib/brand.ts";
import { isOneOf } from "#lib/one-of.ts";
import { currentTenant, inTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { inList } from "#lib/server/db/parameters.ts";
import {
	activity,
	customer,
	customerSite,
	engineer,
	equipment,
	equipmentCategory,
	equipmentLocation,
} from "#lib/server/db/schema.ts";

import { stillStands } from "./standing.ts";

export interface SubjectLink {
	/** E.g. `order`. */
	type: string;
	/** E.g. "order". */
	noun: string;
	/** How it read at the time (or, for some types, how it reads now, e.g. a module's name). */
	label: string;
	/**
	 * What its page is found by (`subjectHref()` makes the link, in the browser: `resolve()` can't
	 * run in a query), or `null` if it has no page they can open or no longer exists.
	 */
	target: { id: string; label: string } | null;
	/** The type whose page `target` is, if not its own: its parent's (`SubjectType.onParentPage`). */
	page?: string;
}

export interface ActivityEntry {
	id: number;
	at: Temporal.Instant;
	user: string;
	/** What they did, e.g. `updated` (see `actionVerbs` in `#lib/activity/subjects.ts`). */
	action: string;
	subject: SubjectLink;
	parent: SubjectLink | null;
	changes: Change[];
	note: string | null;
	/** Whether it was undone since. */
	undone: boolean;
}

type Row = typeof activity.$inferSelect;

/**
 * The names of the core's records that `ids` (by type) refer to, in the current tenant. A module's
 * are known by their latest label in the log (`present()`).
 */
export async function lookUpNames(ids: Map<ReferenceType, Set<string>>): Promise<Names> {
	const numbers = (type: ReferenceType) =>
		[...(ids.get(type) ?? [])].map(Number).filter(Number.isSafeInteger);
	const lookups = {
		customer: (list: number[]) =>
			db
				.select({ id: customer.id, name: customer.name })
				.from(customer)
				.where(and(inList(customer.id, list), inTenant(customer))),
		engineer: (list: number[]) =>
			db
				.select({ id: engineer.id, name: engineer.name })
				.from(engineer)
				.where(and(inList(engineer.id, list), inTenant(engineer))),
		equipment: (list: number[]) =>
			db
				.select({ id: equipment.id, name: equipment.serialNumber })
				.from(equipment)
				.where(and(inList(equipment.id, list), inTenant(equipment))),
		// What it's called (the customer's name for it, else its make), and its serial number.
		unit: (list: number[]) =>
			db
				.select({
					id: equipment.id,
					name: sql<string>`coalesce(${equipment.name}, ${equipment.manufacturer} || ' ' || ${equipment.model}) || ' (' || ${equipment.serialNumber} || ')'`,
				})
				.from(equipment)
				.where(and(inList(equipment.id, list), inTenant(equipment))),
		category: (list: number[]) =>
			db
				.select({ id: equipmentCategory.id, name: equipmentCategory.name })
				.from(equipmentCategory)
				.where(and(inList(equipmentCategory.id, list), inTenant(equipmentCategory))),
		site: (list: number[]) =>
			db
				.select({ id: customerSite.id, name: customerSite.name })
				.from(customerSite)
				.where(and(inList(customerSite.id, list), inTenant(customerSite))),
		location: (list: number[]) =>
			db
				.select({ id: equipmentLocation.id, name: equipmentLocation.name })
				.from(equipmentLocation)
				.where(and(inList(equipmentLocation.id, list), inTenant(equipmentLocation))),
	} satisfies Record<
		CoreReferenceType,
		(list: number[]) => Promise<{ id: number; name: string }[]>
	>;

	const names: Names = {};
	await Promise.all(
		(Object.keys(lookups) as CoreReferenceType[]).map(async (type) => {
			const list = numbers(type);
			if (!list.length) return;
			const found = await lookups[type](list);
			names[type] = Object.fromEntries(found.map((row) => [String(row.id), row.name]));
		}),
	);
	return names;
}

/**
 * The latest label of each of these subjects and whether it was deleted, from the log itself:
 * every change is logged, so a subject exists unless its deletion is, and its newest entry has
 * its current label (e.g. a unit's new serial number, which its page is found by).
 */
export async function subjectStates(keys: Map<string, Set<string>>) {
	const states = new Map<string, { label: string; deleted: boolean }>();
	if (!keys.size) return states;
	const found = await db
		.select({
			type: activity.subjectType,
			id: activity.subjectId,
			label: activity.subjectLabel,
			action: activity.action,
		})
		.from(activity)
		.where(
			and(
				inTenant(activity),
				stillStands(activity),
				or(
					...[...keys].map(([type, ids]) =>
						and(eq(activity.subjectType, type), inList(activity.subjectId, [...ids])),
					),
				),
			),
		)
		.orderBy(desc(activity.id));
	for (const row of found) {
		const key = `${row.type}:${row.id}`;
		const state = states.get(key) ?? { label: row.label, deleted: false };
		if (isGone(row.action)) state.deleted = true;
		states.set(key, state);
	}
	return states;
}

type States = Awaited<ReturnType<typeof subjectStates>>;

/** The subject `type`/`id` as the feed links it, by its latest label, unless it's gone. */
function linkOf(
	types: Record<string, SubjectType>,
	states: States,
	{ type, id, label }: { type: string; id: string; label: string },
): SubjectLink {
	const known: SubjectType | undefined = types[type];
	const state = states.get(`${type}:${id}`);
	const opens = known?.href && (!known.managersPage || isManager(currentTenant().roles));
	return {
		type,
		noun: subjectNoun(type, known),
		label: known?.label?.({ id, label }) ?? label,
		target: opens && !state?.deleted ? { id, label: state?.label ?? label } : null,
	};
}

/** The link to one record outside the log: what an undo brought back. */
export async function linkTo(subject: {
	type: string;
	id: string;
	label: string;
}): Promise<SubjectLink> {
	const states = await subjectStates(new Map([[subject.type, new Set([subject.id])]]));
	return linkOf(subjectTypes(currentTenant().modules), states, subject);
}

/** Log rows as entries to show, with the names and links they need. */
export async function present(rows: Row[]): Promise<ActivityEntry[]> {
	if (!rows.length) return [];
	const types = subjectTypes(currentTenant().modules);

	const keys = new Map<string, Set<string>>();
	const add = (type: string, id: string) => keys.set(type, (keys.get(type) ?? new Set()).add(id));
	const refs = new Map<ReferenceType, Set<string>>();
	for (const row of rows) {
		add(row.subjectType, row.subjectId);
		if (row.parentType && row.parentId) add(row.parentType, row.parentId);
		referencedIds(row.changes, types[row.subjectType], refs);
	}
	const ofModules = [...refs].filter(([type]) => !isOneOf(coreReferenceTypes, type));
	for (const [type, ids] of ofModules) for (const id of ids) add(type, id);
	const [states, names] = await Promise.all([subjectStates(keys), lookUpNames(refs)]);
	for (const [type, ids] of ofModules) {
		names[type] = Object.fromEntries(
			[...ids].flatMap((id) => {
				const state = states.get(`${type}:${id}`);
				return state ? [[id, state.label]] : [];
			}),
		);
	}

	const link = (type: string, id: string, label: string) =>
		linkOf(types, states, { type, id, label });
	return rows.map((row) => {
		const parent =
			row.parentType && row.parentId
				? link(row.parentType, row.parentId, row.parentLabel ?? row.parentId)
				: null;
		const own = link(row.subjectType, row.subjectId, row.subjectLabel);
		const subject =
			types[row.subjectType]?.onParentPage && parent
				? { ...own, target: parent.target, page: parent.type }
				: own;
		return {
			id: row.id,
			at: row.createdAt,
			// The system's changes (the daily jobs) have no user's name.
			user: row.userName || m.activity_system_user({ app: brand.name }),
			action: row.action,
			subject,
			parent,
			changes: describeChanges(row.changes, types[row.subjectType], names),
			note: row.note,
			undone: row.undoneAt !== null,
		};
	});
}
