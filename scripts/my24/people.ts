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
export const country = (code: string) =>
	/^[a-z]{2}$/i.test(code) ? (countries.of(code.toUpperCase()) ?? code) : (code ?? "");
export const address = (street: string, postal: string, city: string) =>
	[street, postal, city].join("|").toLowerCase();
const same = (a: string, b: string) => a?.trim().toLowerCase() === b?.trim().toLowerCase();

/** Where My24 has an address on its map. It keeps 0, 0 for one its lookup didn't know. */
export function placeOf(r: Row) {
	const [latitude, longitude] = [r.lat, r.lon].map((degrees) => (degrees ? Number(degrees) : NaN));
	return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && (latitude || longitude)
		? { latitude, longitude }
		: { latitude: null, longitude: null };
}

export function owners(p: Plan) {
	/** Every customer per code. Placeholder codes such as "0" are shared by many. */
	const codes = new Map<string, Row[]>();
	const owners = new Map<string, Owner>();
	const former = new Map<string, Owner>();
	const used = new Set<string>();
	const { data } = p.source;
	const byId = new Map(data.customer_customer.map((r) => [r.id, r]));
	const byName = Map.groupBy(data.customer_customer, (r) => r.name?.trim().toLowerCase());
	if (data.customer_customer.length && data.company_branch.length)
		p.review.push(
			"Mixed branch and customer export. Verify each internal branch and customer before granting access.",
		);
	function add(
		key: string,
		code: string,
		r: { name: string; address: string; postal: string; city: string; country: string },
		site: Record<string, string | number | null>,
		details: Record<string, string | number | null>,
	): Owner {
		used.add(code);
		const place = { city: r.city || "", country: country(r.country) };
		const customer = p.id("customer", key, {
			code,
			name: r.name,
			...place,
			segment: "small_business",
			...details,
		});
		return {
			customer,
			site: p.id("customer_site", key, {
				customer_id: customer,
				name: r.name,
				address: r.address || "",
				postal_code: r.postal || "",
				...place,
				...site,
			}),
			address: address(r.address, r.postal, r.city),
		};
	}
	for (const table of ["customer_customer", "company_branch"] as const)
		p.each(table, (r) => {
			const branch = table === "company_branch";
			const key = table + ":" + r.id;
			const name = required(r.name, "name");
			let code = importCode(branch ? "BR-" + r.id : r.customer_id || "MY24-" + r.id, "customer");
			if (!branch && r.customer_id)
				codes.set(r.customer_id, [...(codes.get(r.customer_id) ?? []), r]);
			if (used.has(code)) {
				code += "-" + r.id;
				p.review.push(key + " shares its customer code, source ID added");
			}
			const created: Record<string, number> = r.created ? { created_at: instant(r.created) } : {};
			const owner = add(
				key,
				code,
				{ name, address: r.address, postal: r.postal, city: r.city, country: r.country_code },
				{ ...placeOf(r), ...created },
				{
					contact_name: r.contact || name,
					email: r.email || "",
					phone: r.tel || r.mobile || "",
					mobile: r.mobile || null,
					remarks: r.remarks || null,
					external_id: r.external_identifier || null,
					maintenance_contract: r.maintenance_contract || null,
					products_without_tax: flag(r.products_without_tax),
					standard_minutes:
						r.standard_hours_hour || r.standard_hours_minute
							? scaled(r.standard_hours_hour, 60) + scaled(r.standard_hours_minute)
							: null,
					...created,
				},
			);
			owners.set(key, owner);
			if (branch) p.review.push(key + " represented by a separate internal customer and site");
			if (r.branch_partner_id) p.review.push(key + " partner branch link needs confirmation");
		});

	/** The customer that stands in for a record that names none. */
	function nobody() {
		const known = former.get("");
		if (known) return known;
		const name = "My24 (no customer)";
		const owner = add(
			"nobody",
			"MY24-NONE",
			{ name, address: "", postal: "", city: "", country: "" },
			{},
			{ contact_name: name, email: "", phone: "" },
		);
		former.set("", owner);
		return owner;
	}

	/** An order without a link to its customer: orders keep a copy of the name and address, also
	 * after their customer was deleted. A shared code says nothing by itself. */
	function ownerOfCopy(r: Row): Owner {
		const known = codes.get(r.customer_id) ?? [];
		const here = (c: Row) =>
			address(c.address, c.postal, c.city) ===
			address(r.order_address, r.order_postal, r.order_city);
		const named = known.filter((c) => same(c.name, r.order_name));
		const everywhere = byName.get(r.order_name?.trim().toLowerCase()) ?? [];
		const match =
			known.length === 1
				? known[0]
				: (named.find(here) ??
					named[0] ??
					everywhere.find(here) ??
					(everywhere.length === 1 ? everywhere[0] : undefined));
		if (match) {
			p.review.push(
				"order " + r.id + " owner resolved from " + (known.length === 1 ? "customer code" : "name"),
			);
			return lookup(owners, "customer_customer:" + match.id, "owner");
		}
		const name = r.order_name?.trim();
		if (!name) {
			p.review.push("order " + r.id + " names no customer");
			return nobody();
		}
		p.review.push("order " + r.id + " former customer kept from the order's own copy");
		let owner = former.get(name.toLowerCase());
		if (!owner) {
			owner = add(
				"former:" + r.id,
				"MY24-O" + r.id,
				{
					name,
					address: r.order_address,
					postal: r.order_postal,
					city: r.order_city,
					country: r.order_country_code,
				},
				placeOf(r),
				{
					contact_name: r.order_contact || name,
					email: r.order_email || "",
					phone: r.order_tel || r.order_mobile || "",
				},
			);
			former.set(name.toLowerCase(), owner);
		}
		return owner;
	}

	function ownerOf(r: Row, order = false) {
		const customer = order ? r.customer_relation_id : r.customer_id;
		if (order && !r.branch_id && !customer && Object.hasOwn(r, "order_name")) return ownerOfCopy(r);
		const known = order ? codes.get(r.customer_id) : undefined;
		if (known && r.branch_id) throw Error("conflicting customer code");
		if (known && customer && byId.has(customer) && !known.some((c) => c.id === customer))
			p.review.push("order " + r.id + " customer code differs from its customer, link used");
		if (Boolean(customer) === Boolean(r.branch_id)) throw Error("expected exactly one owner");
		return lookup(
			owners,
			r.branch_id ? "company_branch:" + r.branch_id : "customer_customer:" + customer,
			"owner",
		);
	}
	/** Whose a unit or place is. My24 allows none and both: a branch says more than its customer. */
	ownerOf.place = (r: Row, key: string) => {
		if (r.branch_id && r.customer_id) {
			p.review.push(key + " has a customer and a branch, branch used");
			return ownerOf({ ...r, customer_id: "" });
		}
		if (r.branch_id || r.customer_id) return ownerOf(r);
		p.review.push(key + " has no owner");
		return nobody();
	};
	return ownerOf;
}
export type OwnerOf = ReturnType<typeof owners>;

export function equipment(p: Plan, ownerOf: OwnerOf) {
	const locations = new Map<string, Owner & { id: number; name: string }>();
	const elsewhere = new Map<string, number>();
	const serials = new Set<string>();
	const units = new Map<string, { customer: number; id: number; name: string }>();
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
		const owner = ownerOf.place(r, "building " + r.id);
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
		const owner =
			building && !r.customer_id && !r.branch_id ? building : ownerOf.place(r, "location " + r.id);
		const { site } = owner;
		if (building && site !== building.site) throw Error("building belongs to another owner");
		if (!r.name?.trim()) p.review.push("location " + r.id + " has no name");
		const name = unique(
			site,
			[building?.name, r.name?.trim() || "My24 #" + r.id].filter(Boolean).join(" / "),
			"location-" + r.id,
		);
		locations.set(r.id, {
			...owner,
			name,
			id: p.id("equipment_location", r.id, {
				site_id: site,
				building: building?.name ?? null,
				name,
				position: scaled(r.id),
				old_qr_code: r.uuid || null,
			}),
		});
	});
	p.each("equipment_equipment", (r) => {
		const location = r.location_id ? lookup(locations, r.location_id, "location") : null;
		const { customer, site } =
			location && !r.customer_id && !r.branch_id ? location : ownerOf.place(r, "equipment " + r.id);
		let place = location?.id ?? null;
		if (location && site !== location.site) {
			// The unit's own owner counts. Its place keeps its name, at that owner's site.
			const at = r.location_id + "@" + site;
			if (!elsewhere.has(at))
				elsewhere.set(
					at,
					p.id("equipment_location", at, {
						site_id: site,
						building: null,
						name: unique(site, location.name, "location-" + r.location_id),
						position: scaled(r.location_id),
					}),
				);
			place = elsewhere.get(at)!;
			p.review.push("equipment " + r.id + " place belongs to another owner, copied to its own");
		}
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
		const safe = /^[A-Z0-9-]{1,40}$/.test(serial) && !serials.has(serial);
		serials.add(serial);
		if (!safe) p.review.push(key + " original serial in description");
		const id = p.id("equipment", r.id, {
			customer_id: customer,
			site_id: site,
			location_id: place,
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
			old_qr_code: r.uuid || null,
		});
		units.set(r.id, {
			id,
			customer,
			name: [r.name || r.identifier, serial].filter(Boolean).join(" · "),
		});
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
	const workerEmails = new Set<string>();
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
		if (!entry && !timeUsers.has(r.id)) {
			p.skip("unsupported role", key + " no supported role");
			return;
		}
		// Someone without a role can still have hours: they get a worker record and no invitation.
		const { table, profile } = entry ?? { table: undefined, profile: {} as Row };
		if (entry) p.include(profile);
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
				email: valid && !workerEmails.has(email) ? email : "my24-" + r.id + "@invalid.example",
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
			if (valid && workerEmails.has(email))
				p.review.push(key + " shares an email address, placeholder used");
			workerEmails.add(email);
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
		if (!table) {
			p.skip("unsupported role", key + " no supported role, hours only");
			return;
		}
		if (!active || !valid || flag(r.is_superuser)) {
			p.skip(
				"no eligible invitation",
				key + " no invitation for inactive, superuser or invalid email",
			);
			return;
		}
		if (emails.has(email)) {
			p.skip("shared email", key + " no invitation, another account has this email address");
			return;
		}
		if (portal && !profile.customer_id && !profile.branch_id) {
			p.skip("no portal customer", key + " no invitation for a portal user without a customer");
			return;
		}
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
