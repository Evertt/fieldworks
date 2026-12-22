/** An asset of a site's register as its page gets it (`assets.remote.ts`). */
import type { getEnergyAssets } from "./assets.remote.ts";

export type Asset = Awaited<ReturnType<typeof getEnergyAssets>>[number];
