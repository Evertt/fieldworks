/**
 * Where a push message leads (`#lib/server/push/`): to the page of what activity entry `id` is about,
 * in the shell of who opens it, or to that shell's home when it's gone or no longer theirs to read.
 * Worked out when it's opened, as the message may be a day old.
 */
import { resolve } from "$app/paths";
import { redirect } from "@sveltejs/kit";

import { subjectHref } from "#lib/activity/index.ts";
import { shells } from "#lib/auth/shells.ts";
import { mayRead } from "#lib/server/access/index.ts";
import { viewer } from "#lib/server/access/viewer.ts";
import { present, type SubjectLink } from "#lib/server/activity/index.ts";
import { idInTenant } from "#lib/server/auth/index.ts";
import { db } from "#lib/server/db/index.ts";
import { activity } from "#lib/server/db/schema.ts";

import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ params, url }) => {
	const { audience } = await viewer();
	const home = audience === "system" ? "/" : shells[audience].home;
	const page = (await pageOf(Number(params.id), audience)) ?? home;
	// (`resolve()` answers from the request's own path.)
	redirect(303, new URL(page, url).pathname);
};

async function pageOf(id: number, audience: string) {
	if (!Number.isSafeInteger(id)) return null;
	const [row] = await db.select().from(activity).where(idInTenant(activity, id));
	if (!row) return null;
	const [{ subject, parent }] = await present([row]);
	// A part of an order (its photo) is on the order's page.
	for (const link of [subject, parent]) {
		const href = link && (await linkTo(link, audience));
		if (href) return href;
	}
	return null;
}

async function linkTo({ type, page = type, target }: SubjectLink, audience: string) {
	if (!target) return null;
	if (audience === "office") {
		return (await mayRead({ type: page, id: target.id })) ? subjectHref(page, target) : null;
	}
	// The portals' own pages of what they're told about.
	if (page !== "order" || !(await mayRead({ type: page, id: target.id }))) return null;
	const number = target.label;
	return audience === "engineer"
		? resolve("/(mobile)/(engineer)/my/[number]", { number })
		: resolve("/(mobile)/(customer)/portal/orders/[number]", { number });
}
