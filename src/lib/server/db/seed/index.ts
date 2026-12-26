/**
 * Fills the database with fake, internally consistent data (see `generateTenant`): orders only
 * reference equipment owned by the same customer, get an engineer whose specialty fits the
 * equipment, have a status that matches their dates, and come after the customer joined and the
 * unit was installed. Equipment status reflects the open breakdowns and repairs on it.
 *
 * The demo is a Dutch field-service company's, so its texts are in Dutch: names, descriptions,
 * notes and the invoice lines' texts (stored text is in the language of whoever wrote it). Stored
 * enum values (statuses, units, regions, countries' English names, …) are translated when shown.
 *
 * Also (re)creates the demo users you can sign in with, see "Demo login" in README.md.
 *
 * Run with `pnpm db:seed` (after `pnpm db:migrate`). Replaces all existing business data. It runs
 * in plain Node (not through Vite), so the files in this folder import each other with `.ts`
 * extensions, and from `#lib` only modules that don't need SvelteKit.
 */
// First: the zone the demo data is made in, before anything reads it.
import "./time-zone.ts";
import "temporal-polyfill/global";
import { en, Faker, nl } from "@faker-js/faker";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

import { isDoneOrder } from "#lib/models.ts";
import { moduleIds } from "#lib/modules/ids.ts";
import { defaultSimulationSpeed } from "#lib/simulation/extensions.ts";

import { demoOrganizations, demoUsers } from "../demo.ts";
import { moduleSeeds } from "../module-seeds.gen.ts";
import * as moduleSchema from "../modules.gen.ts";
import { insertRows } from "../parameters.ts";
import * as schema from "../schema.ts";
import { generateAmexTenant } from "./amex/index.ts";
import { salvoCategories, seedCategories, shltrCategories } from "./categories.ts";
import { addDays, now } from "./clock.ts";
import { placeOf } from "./coordinates.ts";
import { generateDemoDocuments, generateSalvoDocuments, storeDemoFiles } from "./documents.ts";
import { seedHeadOffice } from "./head-office.ts";
import { IdSpace } from "./ids.ts";
import { generateLocations, seedQrToken } from "./locations.ts";
import { runOrder, type SeedLogEntry, type SeedTenant, seedCollectors } from "./module-seed.ts";
import { departToday } from "./orders.ts";
import { generateSalvoTenant, HERO_CUSTOMER, salvoNotes, salvoSignoffs } from "./salvo/index.ts";
import { generateShltrTenant, shltrSignoffs } from "./shltr/index.ts";
import { generateSites } from "./sites.ts";
import { toDay, toMoment, toMomentOrNull } from "./temporal.ts";
import { generateTenant, type TenantSize, type TenantSteps } from "./tenant.ts";
import { seedUnitStory } from "./unit-story.ts";
import { createDemoUsers } from "./users.ts";

const { customer, engineer, equipment, order } = schema;

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is not set");

const db = drizzle(
	createClient({ url: DATABASE_URL, authToken: process.env.DATABASE_AUTH_TOKEN || undefined }),
	{ schema: { ...schema, ...moduleSchema } },
);

/** The generator's randomness, in Dutch; seeded per tenant, so the data is the same every time. */
const faker = new Faker({ locale: [nl, en] });

// --- Tenants ---------------------------------------------------------------------------------

/**
 * A Fieldworks tenant's core data (`generateTenant`), and its customers' sites, which come from a
 * faker of their own, so the rest stays as it was before them.
 */
const fieldworksTenant =
	(size: TenantSize, seed: number) => (faker: Faker, steps: TenantSteps[]) => {
		const data = generateTenant(faker, size, steps);
		const siteFaker = new Faker({ locale: [nl, en] });
		siteFaker.seed(seed + 1000);
		return { data, placed: generateSites(siteFaker, data.customers, data.equipments) };
	};

/**
 * The modules only SHLTR has: what its business needs and a field-service company's doesn't
 * (Salvo's dock time management, the energy module's meters and doors, the parts shop for its
 * partners), so North and South are the tenants without them.
 */
const shltrOnly: readonly string[] = ["docks", "energy", "parts-shop", "transport"];

/**
 * The modules SHLTR's demo simulates (`#lib/server/simulation.ts`): its Salvo docks and its P1
 * meters, running from the seed on. Real tenants never have a simulation.
 */
const shltrSimulations: readonly string[] = ["docks", "energy"];

/**
 * Salvo Connect's modules: what its asset story needs (its docks live, their maintenance plans,
 * the checklists of their keuring, the service contracts, the planning). Not the modules whose
 * demo data is SHLTR's doors' and partners' (materials, the parts shop, the partner programme,
 * condition) or a Fieldworks installer's (invoices), nor energy.
 */
const salvoModules: readonly string[] = [
	"checklists",
	"contracts",
	"docks",
	"maintenance",
	"schedule",
];

/**
 * The demo organizations. North has all the modules (also the ones added later in
 * `src/modules`) but SHLTR's own (`shltrOnly`); South invoicing, materials and partners, so the other
 * modules' tests (contracts, the schedule) have a tenant without them. Materials were core until
 * they became a module, and both kept them; their tests switch them off for South to see a tenant
 * without them. SHLTR, the client's business (`shltr/`), has them all, and equipment categories of
 * its own; it comes after them, so the Fieldworks tenants' ids (and the tests that know them) stay
 * as they were. SHLTR's done work is signed off (`signoffs`), so its work orders show signed in the
 * demo. Salvo Connect (`salvo/`), SHLTR's service of Castell's Salvo dock safety, comes last for
 * the same reason, with `salvoModules` and its docks simulated.
 */
const tenants = [
	{
		...demoOrganizations.north,
		slug: "north",
		modules: moduleIds.filter((id) => !shltrOnly.includes(id)) as string[],
		seed: 20261005,
		categories: seedCategories,
		generate: fieldworksTenant({ customers: 60, engineers: 18, orders: 750 }, 20261005),
	},
	{
		...demoOrganizations.south,
		slug: "south",
		modules: ["invoices", "materials", "partners"] as string[],
		seed: 20261006,
		categories: seedCategories,
		generate: fieldworksTenant({ customers: 30, engineers: 10, orders: 320 }, 20261006),
	},
	{
		...demoOrganizations.shltr,
		slug: "shltr",
		modules: [...moduleIds] as string[],
		seed: 20261016,
		categories: shltrCategories,
		generate: generateShltrTenant,
		signoffs: shltrSignoffs,
		simulations: shltrSimulations,
		// Breakdowns are SHLTR's "storingen", as standard. As a demo of the settings: surveys go by
		// SHLTR's own Dutch name, and damage, which SHLTR doesn't book as such, is hidden.
		orderTypes: [
			{ type: "survey", names: { nl: "Offerte-opname" }, hidden: false },
			{ type: "damage", names: {}, hidden: true },
		] as const,
	},
	{
		...demoOrganizations.salvo,
		slug: "salvo",
		modules: salvoModules as string[],
		seed: 20261210,
		categories: salvoCategories,
		generate: generateSalvoTenant,
		signoffs: salvoSignoffs,
		notes: salvoNotes,
		simulations: ["docks"] as readonly string[],
		ownFaker: true,
	},
	{
		// AMEX Logistics (`amex/`), SOLOFY Connect's TMS/WMS demo: the transport module only.
		...demoOrganizations.amex,
		slug: "amex",
		modules: ["transport"] as string[],
		seed: 20261211,
		categories: salvoCategories.slice(0, 0),
		generate: generateAmexTenant,
		ownFaker: true,
	},
];

// --- Write -----------------------------------------------------------------------------------

/** Rows per table, for the summary. */
const totals: Record<string, number> = {};
/** The demo documents' files, put in the file store once the data is in (`storeDemoFiles()`). */
const demoFiles: Parameters<typeof storeDemoFiles>[0][number][] = [];
const count = (table: string, rows: unknown[]) =>
	(totals[table] = (totals[table] ?? 0) + rows.length);

await db.transaction(async (tx) => {
	// Every row of the organizations goes with them: each tenant table's `organization_id` cascades
	// (`tenantTable()`), as do the keys of the one table without it (contract coverage). The demo
	// users are made again after (`createDemoUsers()`).
	await tx.delete(schema.organization);

	const ids = new IdSpace();
	// The log's entries of what happened, the modules' too, inserted at the end (`SeedLogEntry`).
	const logged: SeedLogEntry[] = [];
	const log = (entries: SeedLogEntry[]) => logged.push(...entries);
	const completions: SeedLogEntry[] = [];
	const seeded: SeedTenant<Record<string, unknown>>[] = [];
	// What each module's `generate()` made, by module id: for all the tenants so far (a module
	// continues where the tenants before left off), and for the tenant at hand.
	const generatedBefore: Record<string, unknown[]> = {};
	for (const tenant of tenants) {
		await tx.insert(schema.organization).values({
			id: tenant.id,
			name: tenant.name,
			slug: tenant.slug,
			createdAt: addDays(now, -800),
		});
		if (tenant.modules.length) {
			await tx
				.insert(schema.organizationModule)
				.values(tenant.modules.map((moduleId) => ({ organizationId: tenant.id, moduleId })));
		}
		// The simulations it's offered, running.
		if ("simulations" in tenant) {
			const rows = tenant.simulations
				.filter((moduleId) => tenant.modules.includes(moduleId))
				.map((moduleId) => ({
					organizationId: tenant.id,
					moduleId,
					running: true,
					speed: defaultSimulationSpeed,
					lastTickAt: toMoment(now),
					startedAt: toMoment(now),
				}));
			if (rows.length) await tx.insert(schema.simulation).values(rows);
			count("simulations", rows);
		}
		// The order types the tenant renamed or hid; the others are as standard.
		if ("orderTypes" in tenant) {
			const settings = tenant.orderTypes.map((setting) => ({
				...setting,
				organizationId: tenant.id,
			}));
			await tx.insert(schema.orderTypeSetting).values(settings);
			count("orderTypeSettings", settings);
		}

		// Salvo Connect has a faker of its own (`ownFaker`), so the modules' `run()` after the tenants
		// goes on from where SHLTR's left the shared one, as before it came.
		const random = "ownFaker" in tenant ? new Faker({ locale: [nl, en] }) : faker;
		random.seed(tenant.seed);
		// The steps of the tenant's modules in the core's generation (see `ModuleSeed.during`).
		const steps = moduleSeeds.flatMap(({ id, seed }) =>
			tenant.modules.includes(id) && seed.during ? [seed.during] : [],
		);
		const { data, placed } = tenant.generate(random, steps);
		// Two engineers on their way to today's next jobs; the demo engineer (the first active one,
		// `createDemoUsers()`) keeps the work of their specialty.
		const departures = departToday(
			data.orders,
			data.engineers,
			data.engineers.find((e) => e.active)!.specialty,
		);
		// The modules' data follows from the core's, with the same faker, and may add to it.
		const generated: Record<string, unknown> = {};
		for (const { id, seed } of moduleSeeds) {
			if (!tenant.modules.includes(id) || !seed.generate) continue;
			const before = (generatedBefore[id] ??= []);
			generated[id] = seed.generate({ ...data, faker: random, ids }, before);
			before.push(generated[id]);
		}
		const organizationId = tenant.id;
		// The places of the units at their sites, as locations.
		const { locations, locationOf } = generateLocations(placed.units);
		// Its rows' ids, after the tenants' before.
		const rowId = {
			category: ids.claim(schema.equipmentCategory, tenant.categories.length),
			customer: ids.claim(customer, data.customers.length),
			site: ids.claim(schema.customerSite, placed.sites.length),
			location: ids.claim(schema.equipmentLocation, locations.length),
			engineer: ids.claim(engineer, data.engineers.length),
			equipment: ids.claim(equipment, data.equipments.length),
			order: ids.claim(order, data.orders.length),
		};
		// The tenant's categories, in their order, and their ids by key.
		const categoryId = (key: string) =>
			rowId.category(tenant.categories.findIndex((category) => category.key === key) + 1);
		const rows = {
			categories: tenant.categories.map(({ name, specialty }, position) => ({
				id: rowId.category(position + 1),
				organizationId,
				name,
				specialty,
				position,
			})),
			customers: data.customers.map((c) => ({
				...c,
				organizationId,
				id: rowId.customer(c.id),
				createdAt: toMoment(c.createdAt),
			})),
			sites: placed.sites.map((s) => ({
				...s,
				...placeOf(s),
				organizationId,
				id: rowId.site(s.id),
				customerId: rowId.customer(s.customerId),
				createdAt: toMoment(s.createdAt),
			})),
			locations: locations.map((l) => ({
				...l,
				organizationId,
				id: rowId.location(l.id),
				siteId: rowId.site(l.siteId),
				qrToken: seedQrToken(tenant.slug, "location", l.id),
			})),
			engineers: data.engineers.map((e) => ({
				...e,
				organizationId,
				id: rowId.engineer(e.id),
				hiredAt: toDay(e.hiredAt),
			})),
			equipments: data.equipments.map(({ category, ...e }) => ({
				...e,
				organizationId,
				categoryId: categoryId(category),
				installedAt: toDay(e.installedAt),
				warrantyUntil: toDay(e.warrantyUntil),
				id: rowId.equipment(e.id),
				customerId: rowId.customer(e.customerId),
				siteId: rowId.site(placed.units.get(e.id)!.siteId),
				locationId: locationOf.has(e.id) ? rowId.location(locationOf.get(e.id)!) : null,
				qrToken: seedQrToken(tenant.slug, "unit", e.serialNumber),
			})),
			orders: data.orders.map(({ equipmentIds: _units, ...r }) => ({
				...r,
				organizationId,
				createdAt: toMoment(r.createdAt),
				scheduledFor: toMomentOrNull(r.scheduledFor),
				completedAt: toMomentOrNull(r.completedAt),
				id: rowId.order(r.id),
				customerId: rowId.customer(r.customerId),
				engineerId: r.engineerId && rowId.engineer(r.engineerId),
			})),
			// Each order's units, in their order.
			orderUnits: data.orders.flatMap((r) =>
				r.equipmentIds.map((unit, position) => ({
					organizationId,
					orderId: rowId.order(r.id),
					customerId: rowId.customer(r.customerId),
					equipmentId: rowId.equipment(unit),
					position,
				})),
			),
			// The work orders' sign-offs, once the modules have added their orders.
			signoffs: ("signoffs" in tenant ? tenant.signoffs(data) : []).map((s) => ({
				...s,
				organizationId,
				orderId: rowId.order(s.orderId),
				signedAt: toMoment(s.signedAt),
			})),
			// The notes engineers wrote on their orders (Salvo Connect's demo of the work order check).
			orderNotes: ("notes" in tenant ? tenant.notes(data) : []).map((n) => ({
				...n,
				organizationId,
				orderId: rowId.order(n.orderId),
				createdAt: toMoment(n.createdAt),
			})),
		};

		await insertRows(tx, schema.equipmentCategory, rows.categories);
		await insertRows(tx, customer, rows.customers);
		await insertRows(tx, schema.customerSite, rows.sites);
		await insertRows(tx, schema.equipmentLocation, rows.locations);
		await insertRows(tx, engineer, rows.engineers);
		await insertRows(tx, equipment, rows.equipments);
		await insertRows(tx, order, rows.orders);
		await insertRows(tx, schema.orderUnit, rows.orderUnits);
		await insertRows(tx, schema.orderSignoff, rows.signoffs);
		await insertRows(tx, schema.orderNote, rows.orderNotes);
		// SHLTR's units' manuals and declarations; their files once the transaction has committed.
		if (data.profile === "shltr") {
			// A visit with both legs of travel, keeping the order's seeded labour total.
			const job = rows.orders.find(
				(o) => o.status === "in_progress" && o.engineerId && o.laborHours >= 0.25,
			);
			const worker = rows.engineers.find((e) => e.id === job?.engineerId);
			if (job && worker) {
				const entry = {
					organizationId,
					orderId: job.id,
					engineerId: worker.id,
					workerName: worker.name,
					day: toDay(now),
					workMinutes: Math.round(job.laborHours * 60) - 15,
					extraMinutes: 15,
					travelToMinutes: 25,
					travelBackMinutes: 20,
					distanceTo: 21,
					distanceBack: 21,
				};
				await tx.insert(schema.orderTime).values(entry);
				count("orderTime", [entry]);
			}
			const unitIds = new Map(
				data.equipments.flatMap((e) => (e.name ? [[e.name, rowId.equipment(e.id)] as const] : [])),
			);
			const documents = generateDemoDocuments(organizationId, unitIds);
			await insertRows(tx, schema.equipmentDocument, documents.rows);
			demoFiles.push(...documents.files);
			count("equipmentDocuments", documents.rows);
		}
		// Salvo Connect's assets' manuals, and the pitch's distribution centre's keuring reports.
		if (data.profile === "salvo") {
			const hero = data.customers.find((c) => c.name === HERO_CUSTOMER)!;
			const documents = generateSalvoDocuments(
				organizationId,
				data.equipments,
				hero.id,
				rowId.equipment,
			);
			await insertRows(tx, schema.equipmentDocument, documents.rows);
			demoFiles.push(...documents.files);
			count("equipmentDocuments", documents.rows);
		}
		// Who created the latest orders, so the activity log starts with some history: the office
		// staff, not the field engineers.
		const members = demoUsers.filter((u) =>
			u.memberships.some(
				(m) => m.organizationId === tenant.id && m.role !== "engineer" && m.role !== "customer",
			),
		);
		const created = rows.orders
			.toSorted((a, b) => Temporal.Instant.compare(a.createdAt, b.createdAt))
			.slice(-8)
			.map((row, i) => ({
				organizationId,
				userName: members[i % members.length].name,
				action: "created" as const,
				subjectType: "order",
				subjectId: String(row.id),
				subjectLabel: row.number,
				createdAt: row.createdAt,
			}));
		log(created);
		const engineerName = new Map(rows.engineers.map((e) => [e.id, e.name]));
		// The engineers who set out today, as the engineer portal logs it (`transitionOrder()`).
		log(
			departures.map(({ order: departed, departedAt }) => ({
				organizationId,
				userName: engineerName.get(rowId.engineer(departed.engineerId!)) ?? "",
				action: "departed" as const,
				subjectType: "order",
				subjectId: String(rowId.order(departed.id)),
				subjectLabel: departed.number,
				changes: { status: ["scheduled", "on_the_way"] },
				createdAt: toMoment(departedAt),
			})),
		);
		// The done orders' completions, by their engineers in the field: logged after the modules'
		// entries, so one at the same moment (a checklist completed on it) comes first, as in the field.
		completions.push(
			...rows.orders.flatMap((row): SeedLogEntry[] =>
				row.completedAt && isDoneOrder(row.status)
					? [
							{
								organizationId,
								userName: (row.engineerId && engineerName.get(row.engineerId)) || "",
								action: "completed" as const,
								subjectType: "order",
								subjectId: String(row.id),
								subjectLabel: row.number,
								changes: { status: ["in_progress", "completed"] },
								createdAt: row.completedAt,
							},
						]
					: [],
			),
		);

		seeded.push({
			id: tenant.id,
			slug: tenant.slug,
			modules: tenant.modules,
			seed: tenant.seed,
			customerId: rowId.customer,
			equipmentId: rowId.equipment,
			orderId: rowId.order,
			data: generated,
			collect: seedCollectors(moduleSeeds, tenant, generated),
		});
		for (const [table, list] of Object.entries(rows)) count(table, list);
	}

	for (const { id, seed } of runOrder(moduleSeeds)) {
		const having = seeded
			.filter((tenant) => tenant.modules.includes(id))
			.map((tenant) => ({ ...tenant, data: tenant.data[id] }));
		await seed.run({
			tx,
			faker,
			tenants: having,
			ids,
			count,
			log,
			store: (file) => demoFiles.push(file),
		});
	}
	log(completions);
	logged.sort((a, b) => Temporal.Instant.compare(a.createdAt!, b.createdAt!));
	await insertRows(tx, schema.activity, logged);
	count("activity", logged);
});

await db.transaction(createDemoUsers);
// SHLTR's D-07's day, as its timeline tells it, with its photos' files.
demoFiles.push(...(await db.transaction((tx) => seedUnitStory(tx, demoOrganizations.shltr.id))));
// Distributiecentrum Zutphen's head office, whose sites overview has a story to tell.
await db.transaction((tx) => seedHeadOffice(tx, demoOrganizations.shltr.id));
await storeDemoFiles(demoFiles);

console.log(
	`Seeded ${tenants.length} organizations (${tenants.map((t) => t.name).join(", ")}) with ` +
		Object.entries(totals)
			.map(([table, n]) => `${n} ${table}`)
			.join(", ") +
		`, and ${demoUsers.length} demo users.`,
);
