/**
 * The tenants that carry a partner's brand in the office, by the organization's slug: white-label
 * demos (Salvo Connect, powered by SOLOFY Connect). Their mark and tagline replace the app's tile
 * and tagline in the sidebar, and their licence model gives the dashboard its licences card. Every
 * other tenant: none, the standard look.
 */
import type { Component } from "svelte";

import { m } from "#lib/paraglide/messages.js";

import SolofyMark from "./solofy-mark.svelte";

/** A platform's monthly prices, in cents: what the partner pays it, and the advised end prices. */
export interface LicenceModel {
	/** The platform's name, who the partner pays. */
	platform: string;
	/** The partner's own licence, a month. */
	partner: number;
	/** Per customer location (a site with a connected asset at least), a month. */
	perLocation: number;
	/** Per connected asset, a month. */
	perAsset: number;
	/** The advised prices the partner charges its customers, a month. */
	advisedPerLocation: number;
	advisedPerAsset: number;
}

interface TenantBrand {
	/** The mark in place of the tenant's tile. */
	mark: Component<{ class?: string }>;
	/** The line under the tenant's name, called where it's shown. */
	tagline: () => string;
	licences?: LicenceModel;
}

const brands: Record<string, TenantBrand> = {
	salvo: {
		mark: SolofyMark,
		tagline: m.common_brand_solofy_tagline,
		// From the partner deck: one DC with 20 assets, its customer pays €158 a month, Salvo pays
		// SOLOFY €79 (and its own licence).
		licences: {
			platform: "SOLOFY",
			partner: 79_500,
			perLocation: 2_900,
			perAsset: 250,
			advisedPerLocation: 5_900,
			advisedPerAsset: 495,
		},
	},
};

/** The brand of the tenant with `slug`, or none for the standard look. */
export const tenantBrand = (slug: string): TenantBrand | undefined => brands[slug];

/**
 * The recurring revenue of `assets` connected assets at `locations` locations, in cents a month
 * (`arr` a year): what the partner pays the platform (`mrr`), what its customers pay at the advised
 * prices, and the partner's gross margin on that (before its own licence).
 */
export function licenceRevenue(
	model: LicenceModel,
	{ assets, locations }: { assets: number; locations: number },
) {
	const usage = model.perLocation * locations + model.perAsset * assets;
	const mrr = model.partner + usage;
	const customers = model.advisedPerLocation * locations + model.advisedPerAsset * assets;
	// As the deck reckons it (a DC of 20 assets: €158 from the customer, €79 to the platform): on
	// the usage, before the partner's own licence.
	const margin = customers - usage;
	return {
		mrr,
		arr: 12 * mrr,
		customers,
		margin,
		/** The margin's share of what the customers pay, in basis points. */
		marginShare: customers > 0 ? Math.round((margin / customers) * 10_000) : 0,
	};
}
