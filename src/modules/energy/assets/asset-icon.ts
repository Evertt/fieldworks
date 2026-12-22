/** Each asset category's icon, as the mockup draws them. */
import CpuIcon from "@lucide/svelte/icons/cpu";
import DoorOpenIcon from "@lucide/svelte/icons/door-open";
import FactoryIcon from "@lucide/svelte/icons/factory";
import GaugeIcon from "@lucide/svelte/icons/gauge";
import LightbulbIcon from "@lucide/svelte/icons/lightbulb";
import SnowflakeIcon from "@lucide/svelte/icons/snowflake";
import ThermometerIcon from "@lucide/svelte/icons/thermometer";
import WindIcon from "@lucide/svelte/icons/wind";
import type { Component } from "svelte";

import type { AssetCategory } from "../model.ts";

export const assetIcons: Record<AssetCategory, Component> = {
	heating: ThermometerIcon,
	cooling: SnowflakeIcon,
	ventilation: WindIcon,
	lighting: LightbulbIcon,
	compressor: GaugeIcon,
	door_heater: DoorOpenIcon,
	process: FactoryIcon,
	it: CpuIcon,
};
