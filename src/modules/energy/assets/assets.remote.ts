/**
 * A site's asset register ("Per asset", `/energy/<site>/assets`): every office member reads it; only
 * a manager sends a demo command (a setpoint, or on and off), checked and logged on the server
 * (`../server/assets.ts`).
 */
import * as v from "valibot";

import { numberIn, recordId } from "#lib/schema.ts";

import { forManagers, query } from "../remote-functions.ts";
import { commandAsset, siteAssets } from "../server/assets.ts";

/** The site's assets with their meters and confirmed state. */
export const getEnergyAssets = query(recordId(), (site) => siteAssets(site));

/** Sends a demo command to one of the site's assets: a setpoint, or 1 (on) / 0 (off). */
export const commandEnergyAsset = forManagers.command(
	v.object({ site: recordId(), asset: recordId(), value: numberIn({ min: -50, max: 100 }) }),
	({ site, asset, value }) => commandAsset(site, asset, value),
);
