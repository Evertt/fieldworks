import { replacementDates } from "./budgets.ts";
import { importCode } from "./code.ts";
import type { Plan } from "./plan.ts";
import {
	flag,
	money,
	instant,
	lookup,
	required,
	scaled,
	day,
	type Row,
	type Table,
} from "./source.ts";

export type Owner = { customer: number; site: number; address: string };
const countries = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
export const country = (code: string) => (code ? (countries.of(code.toUpperCase()) ?? code) : "");
export const address = (street: string, postal: string, city: string) =>
	[street, postal, city].join("|").toLowerCase();
export function owners(p: Plan) {
	const codes = new Map<string, string>();
	const owners = new Map<string, Owner>();
	const { data } = p.source;
	if (data.customer_customer.length && data.company_branch.length)
		p.review.push(
			"Mixed branch and customer export. Verify each internal branch and customer before granting access.",
		);
	for (const table of ["customer_customer", "company_branch"] as const)
		p.each(table, (r) => {
			const branch = table === "company_branch";
			const key = table + ":" + r.id;
			const name = required(r.name, "name");
			const code = importCode(branch ? "BR-" + r.id : r.customer_id || "MY24-" + r.id, "customer");
			if (!branch && r.customer_id) codes.set(r.customer_id, r.id);
			const place = { city: r.city || "", country: country(r.country_code) };
			const created: Record<string, number> = r.created ? { created_at: instant(r.created) } : {};
			const customer = p.id("customer", key, {
				code,
				name,
				...place,
				contact_name: r.contact || name,
				email: r.email || "",
				phone: r.tel || r.mobile || "",
				mobile: r.mobile || null,
				segment: "small_business",
				remarks: r.remarks || null,
				external_id: r.external_identifier || null,
				maintenance_contract: r.maintenance_contract || null,
				products_without_tax: flag(r.products_without_tax),
				standard_minutes:
					r.standard_hours_hour || r.standard_hours_minute
						? scaled(r.standard_hours_hour, 60) + scaled(r.standard_hours_minute)
						: null,
				...created,
			});
			const site = p.id("customer_site", key, {
				customer_id: customer,
				name,
				address: r.address || "",
				postal_code: r.postal || "",
				...place,
				...created,
			});
			owners.set(key, { customer, site, address: address(r.address, r.postal, r.city) });
			if (branch) p.review.push(key + " represented by a separate internal customer and site");
			if (r.branch_partner_id) p.review.push(key + " partner branch link needs confirmation");
		});
	return (r: Row, order = false) => {
		let customer = order ? r.customer_relation_id : r.customer_id;
		if (
			order &&
			codes.has(r.customer_id) &&
			(r.branch_id || (customer && codes.get(r.customer_id) !== customer))
		)
			throw Error("conflicting customer code");
		if (order && !customer && !r.branch_id && r.customer_id) {
			customer = lookup(codes, r.customer_id, "customer code");
			p.review.push("order " + r.id + " owner resolved from customer code");
		}
		if (Boolean(customer) === Boolean(r.branch_id)) throw Error("expected exactly one owner");
		return lookup(
			owners,
			r.branch_id ? "company_branch:" + r.branch_id : "customer_customer:" + customer,
			"owner",
		);
	};
}
export type OwnerOf = ReturnType<typeof owners>;

export function equipment(p: Plan, ownerOf: OwnerOf) {
	const locations = new Map<string, Owner & { id: number }>();
	const units = new Map<string, { customer: number; id: number }>();
	const categories = new Map<string, number>();
	const replaceOn = replacementDates(p);
	const buildings = new Map<string, Owner & { name: string }>();
	const names = new Set<string>();
	function unique(site: number, name: string, key: string) {
		let label = name;
		let n = 1;
		while (names.has(site + "/" + label.toLowerCase())) label = name + " (" + key + "-" + n++ + ")";
		names.add(site + "/" + label.toLowerCase());
		if (label !== name) p.review.push(key + " duplicate place name disambiguated");
		return label;
	}
	// A building itself can have units, a label and plans, even when it has no rooms.
	p.each("equipment_building", (r) => {
		const owner = ownerOf(r);
		const name = unique(owner.site, required(r.name, "building").trim(), "building-" + r.id);
		buildings.set(r.id, { ...owner, name });
		p.id("equipment_location", "building:" + r.id, {
			site_id: owner.site,
			name,
			position: scaled(r.id),
		});
	});
	p.each("equipment_location", (r) => {
		const building = r.building_id ? lookup(buildings, r.building_id, "building") : null;
		const owner = building && !r.customer_id && !r.branch_id ? building : ownerOf(r);
		const { site } = owner;
		if (building && site !== building.site) throw Error("building belongs to another owner");
		locations.set(r.id, {
			...owner,
			id: p.id("equipment_location", r.id, {
				site_id: site,
				building: building?.name ?? null,
				name: unique(
					site,
					[building?.name, required(r.name, "location").trim()].filter(Boolean).join(" / "),
					"location-" + r.id,
				),
				position: scaled(r.id),
			}),
		});
	});
	p.each("equipment_equipment", (r) => {
		const location = r.location_id ? lookup(locations, r.location_id, "location") : null;
		const { customer, site } = location && !r.customer_id && !r.branch_id ? location : ownerOf(r);
		if (location && site !== location.site) throw Error("location belongs to another owner");
		const kind = r.type || "technical";
		if (!["technical", "facility"].includes(kind)) throw Error("unknown equipment type");
		if (!categories.has(kind))
			categories.set(
				kind,
				p.id("equipment_category", kind, { name: "My24 " + kind, position: categories.size }),
			);
		const installed = day(r.installation_date || r.production_date || r.created?.slice(0, 10));
		const key = "equipment " + r.id;
		if (!r.installation_date || !r.serialnumber)
			p.review.push(key + " check derived installation date or serial");
		const serial = r.serialnumber?.trim().toUpperCase() || "MY24-" + r.id;
		const safe = /^[A-Z0-9-]{1,40}$/.test(serial);
		if (!safe) p.review.push(key + " original serial in description");
		const id = p.id("equipment", r.id, {
			customer_id: customer,
			site_id: site,
			location_id: location?.id ?? null,
			category_id: categories.get(kind)!,
			kind,
			serial_number: safe ? serial : "MY24-" + r.id,
			name: r.name || null,
			model: r.name || r.identifier || serial,
			manufacturer: r.brand || "—",
			asset_number: r.identifier || null,
			description: [r.description, !safe && r.serialnumber].filter(Boolean).join("\n") || null,
			status: "operational",
			installed_at: installed,
			warranty_until: installed,
			replace_on: replaceOn(r.id),
			produced_on: r.production_date ? day(r.production_date) : null,
			replacement_months: r.default_replace_months ? scaled(r.default_replace_months) : null,
			standard_hours: r.standard_hours || null,
			price: r.price ? money(r, "price") : null,
		});
		units.set(r.id, { id, customer });
	});
	if (units.size)
		p.review.push(
			"Equipment warranty defaults to installation day. Check operational state and categories.",
		);
	return { units, locations };
}

export type Worker = { id: number; name: string; weekly?: number };
export function people(p: Plan, ownerOf: OwnerOf) {
	const { data, manifest } = p.source;
	const workers = new Map<string, Worker>();
	const engineers = new Map<string, Worker>();
	const roles = new Map<string, { table: Table; profile: Row }>();
	const users = new Set(data.auth_user.map((r) => r.id));
	for (const table of [
		"user_engineer",
		"user_studentuser",
		"user_planninguser",
		"user_salesuser",
		"user_employeeuser",
		"user_customeruser",
	] as const)
		p.each(table, (profile) => {
			if (!users.has(profile.user_id)) throw Error("missing user");
			if (roles.has(profile.user_id)) throw Error("multiple roles require access review");
			roles.set(profile.user_id, { table, profile });
		});
	const emails = new Set<string>();
	const timeUsers = new Set(
		[
			...data.workforce_userworkhours,
			...data.workforce_userleavehours,
			...data.workforce_usersickleave,
		].map((r) => r.user_id),
	);
	p.each("auth_user", (r) => {
		const key = "auth_user:" + r.id;
		const entry = roles.get(r.id);
		if (!entry) {
			p.skip("unsupported role", key + " no supported role");
			return;
		}
		const { table, profile } = entry;
		p.include(profile);
		const field = table === "user_engineer" || table === "user_studentuser";
		const portal = table === "user_customeruser" || Boolean(profile.branch_id);
		const role = field ? "engineer" : portal ? "customer" : "member";
		const name = [r.first_name, r.last_name].filter(Boolean).join(" ") || "Worker " + r.id;
		const email = r.email?.trim().toLowerCase();
		const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "");
		const active = flag(r.is_active);
		const at = instant(r.date_joined);
		if (field || timeUsers.has(r.id) || scaled(profile.contract_hours_week, 60)) {
			const id = p.id("engineer", key, {
				name,
				email: valid ? email : "my24-" + r.id + "@invalid.example",
				phone: profile.mobile || "",
				region: profile.city || "",
				specialty: "mechanical",
				hourly_rate: 0,
				active: field ? active : 0,
				hired_at: day(r.date_joined.slice(0, 10)),
			});
			const weekly = profile.contract_hours_week
				? scaled(profile.contract_hours_week, 60)
				: undefined;
			workers.set(r.id, { id, name, weekly });
			if (field) engineers.set(table + ":" + profile.id, { id, name });
			else p.review.push(key + " inactive worker record for office hours");
			if (weekly !== undefined)
				p.put("workforce_contract", key, {
					engineer_id: id,
					year: manifest.year,
					weekly,
					allowance: 0,
				});
		}
		if (!active || !valid || flag(r.is_superuser)) {
			p.skip(
				"no eligible invitation",
				key + " no invitation for inactive, superuser or invalid email",
			);
			return;
		}
		if (emails.has(email)) throw Error("duplicate account email");
		emails.add(email);
		if (
			p.db
				.prepare(
					"select 1 from member m join user u on m.user_id=u.id where m.organization_id=? and lower(u.email)=?",
				)
				.get(p.org, email)
		)
			throw Error("existing membership needs review");
		const invite = p.put("invitation", key, {
			role,
			email,
			status: "pending",
			expires_at: 0,
			created_at: at * 1000,
			inviter_id: p.inviter,
		});
		if (
			p.db
				.prepare(
					"select 1 from invitation where organization_id=? and lower(email)=? and status='pending' and id<>?",
				)
				.get(p.org, email, invite)
		)
			throw Error("another invitation exists");
		if (portal) {
			const { customer } = ownerOf(profile);
			p.put("portal_contact", key, {
				customer_id: customer,
				email,
				invitation_id: invite,
				all_sites: 1,
			});
		}
		p.review.push(
			key + " expired " + role + " invitation — review scope before resend (" + table + ")",
		);
	});
	if (workers.size)
		p.review.push("Check worker specialties, rates (zero), hire dates and annual allowances.");
	return { workers, engineers };
}
export function partners(p: Plan) {
	const peers = new Map<string, { peer: string; id: number }>();
	p.each("partner_partner", (r) => {
		const peer = "my24:" + required(r.partner_id, "peer");
		const id = p.id("partnership", r.id, {
			peer,
			name: r.peer_name || peer,
			key: "my24:" + p.org + ":" + r.id,
			state: "ended",
		});
		peers.set(r.partner_id, { peer, id });
		p.review.push("partner " + r.id + " archived, pair with the verified organization separately");
	});
	return peers;
}
