/**
 * The pages of the tenant's modules in a portal, in registry order: the customer portal's (`customer`
 * in `#lib/modules/manifests.ts`), which its "More" tab lists, and the engineer portal's (`engineer`),
 * each a tab there.
 */
import { type AppModule, type ModulePages, modulePages, modules } from "#lib/modules/manifests.ts";

/** The modules of `tenantModules` with a page in the portal, each with its route and entry. */
export const portalModulePages = <Portal extends "customer" | "engineer">(
	portal: Portal,
	tenantModules: readonly string[],
) =>
	(modules as readonly AppModule[]).flatMap((module) => {
		const pages: ModulePages = modulePages[module.id];
		const route = pages[portal];
		const entry = module[portal];
		return route && entry && tenantModules.includes(module.id)
			? [{ id: module.id, route, ...entry }]
			: [];
	});
