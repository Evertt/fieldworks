/**
 * SHLTR's demo site, "Riedel Ede — Productielocatie" (`docs/plans/shltr-domain.md` §2.5): its
 * contract, eight zones, sixteen consumers (its assets) and five doors, with how the simulation runs them (a
 * zone's typical working day: its peak and consumption, the mockup's `piekKw` and `kwhVandaag`).
 * The seed makes the site from it, and the simulator posts its readings. Plain data, plain Node.
 */
import type { AssetCategory, AssetControl, AssetMedium, DoorKind, ZoneTone } from "../model.ts";
import type { SimulatedDoor, SimulatedZone } from "../simulation.ts";

/**
 * The integration token the seed gives SHLTR's energy module, which the simulator posts with. It's
 * in the code, so it's for the demo data only: a real tenant's tokens are made on the module's
 * settings page.
 */
export const DEMO_ENERGY_TOKEN = "fwi_shltr-energy-simulator-demo-token-do-not-use";

/** The seed's and the simulator's seed: the same readings for the same day. */
export const SIMULATION_SEED = 20261017;

export const riedelSite = {
	customer: "Riedel B.V.",
	site: "Ede",
	name: "Riedel Ede — Productielocatie",
	meterName: "Hoofdaansluiting",
	contractedPeakKw: 320,
	contractedKwhPerYear: 1_000_000,
	pvCapacityKw: 18.2,
	tariff: 0.28,
	co2Factor: 0.375,
	timeZone: "Europe/Amsterdam",
};

/** A zone with its typical day and how it typically runs (which sets its default thresholds). */
interface RiedelZone extends SimulatedZone {
	name: string;
	floor: string | null;
	areaM2: number;
	tone: ZoneTone;
}

export const riedelZones: RiedelZone[] = [
	{
		code: "Z-R61",
		name: "Vul- en inpakafdeling",
		floor: "Begane grond",
		areaM2: 1240,
		peakKw: 212,
		kwhPerDay: 1482,
		tone: "peak",
	},
	{
		code: "Z-R62",
		name: "Verpakkingshal",
		floor: "Begane grond",
		areaM2: 880,
		peakKw: 118,
		kwhPerDay: 742,
		tone: "elevated",
	},
	{
		code: "Z-TECH",
		name: "Technische Dienst",
		floor: "Begane grond",
		areaM2: 420,
		peakKw: 44,
		kwhPerDay: 312,
		tone: "nominal",
	},
	{
		code: "Z-LAB",
		name: "Laboratorium",
		floor: "1e verdieping",
		areaM2: 360,
		peakKw: 31,
		kwhPerDay: 198,
		tone: "nominal",
	},
	{
		code: "Z-KV",
		name: "Kantoorvoorzieningen",
		floor: "1e verdieping",
		areaM2: 540,
		peakKw: 24,
		kwhPerDay: 156,
		tone: "nominal",
	},
	{
		code: "Z-DOCK",
		name: "Expeditie & Docks",
		floor: "Begane grond",
		areaM2: 690,
		peakKw: 62,
		kwhPerDay: 408,
		tone: "elevated",
	},
	{
		code: "Z-IT",
		name: "Serverruimte",
		floor: "Kelder",
		areaM2: 110,
		peakKw: 45,
		kwhPerDay: 512,
		tone: "elevated",
	},
	{
		code: "Z-EXP",
		name: "Externe unit",
		floor: null,
		areaM2: 0,
		peakKw: 0,
		kwhPerDay: 0,
		tone: "offline",
		offline: true,
	},
];

/** A consumer and the asset it is in the register: its meter and how it may be controlled. */
interface RiedelConsumer {
	zone: string;
	name: string;
	ratedKw: number;
	/** One of Riedel's units, if it's one. */
	unit?: string;
	code: string;
	category: AssetCategory;
	meterId: string;
	protocol: string;
	medium?: AssetMedium;
	location: string;
	control?: AssetControl;
	setpoint?: number;
	setpointMin?: number;
	setpointMax?: number;
	online?: boolean;
}

/** A setpoint in °C within a range. */
const degrees = (setpoint: number, setpointMin: number, setpointMax: number) => ({
	control: "setpoint" as const,
	setpoint,
	setpointMin,
	setpointMax,
});

/**
 * The consumers ("installaties"), by zone, each an asset of the register ("Per asset", the
 * handbook's asset register): the machines, the critical cooling, IT and the docks are monitored
 * only; heating, airco and lighting may be controlled (in the demo); two gateways are offline.
 */
export const riedelConsumers: RiedelConsumer[] = [
	{
		zone: "Z-R61",
		name: "Vulautomaat R61",
		ratedKw: 78,
		code: "PR-R61-1",
		category: "process",
		meterId: "EM-R61-1",
		protocol: "Modbus TCP",
		location: "Vullijn 1",
	},
	{
		zone: "Z-R61",
		name: "Inpakrobot R61",
		ratedKw: 42.5,
		code: "PR-R61-2",
		category: "process",
		meterId: "EM-R61-2",
		protocol: "Modbus TCP",
		location: "Vullijn 1",
	},
	{
		zone: "Z-R62",
		name: "Etiketteermachine PL1",
		ratedKw: 18.5,
		code: "PR-PL1",
		category: "process",
		meterId: "EM-R62-1",
		protocol: "Modbus RTU via gateway",
		location: "Verpaklijn PL1",
	},
	{
		zone: "Z-R62",
		name: "Lopend transport",
		ratedKw: 22,
		code: "PR-TR1",
		category: "process",
		meterId: "EM-R62-2",
		protocol: "Modbus RTU via gateway",
		location: "Verpakkingshal",
	},
	{
		zone: "Z-R62",
		name: "Halverlichting LED",
		ratedKw: 9.6,
		code: "LI-R62",
		category: "lighting",
		meterId: "EM-R62-L",
		protocol: "Modbus RTU + DALI-gateway",
		location: "Verpakkingshal",
		control: "switch",
	},
	{
		zone: "Z-TECH",
		name: "CO₂-compressor 1",
		ratedKw: 24.6,
		code: "CP-01",
		category: "compressor",
		meterId: "EM-TD-1",
		protocol: "Modbus TCP",
		location: "Compressorruimte",
	},
	{
		zone: "Z-TECH",
		name: "HVAC-centrale",
		ratedKw: 18.2,
		code: "HV-01",
		category: "heating",
		meterId: "EM-TD-2",
		protocol: "BACnet/IP via gebouwgateway",
		location: "Technische ruimte",
		...degrees(20, 16, 24),
	},
	{
		zone: "Z-LAB",
		name: "Klimaatkast laboratorium",
		ratedKw: 8.4,
		code: "AC-LAB",
		category: "cooling",
		meterId: "EM-LAB-1",
		protocol: "Fabrikantgateway",
		location: "Lab 1.01",
		...degrees(21, 18, 24),
		online: false,
	},
	{
		zone: "Z-KV",
		name: "Werkplek & cafetaria",
		ratedKw: 14.2,
		code: "PR-KV",
		category: "process",
		meterId: "EM-KV-1",
		protocol: "P1 (slimme meter)",
		location: "Cafetaria 1.10",
	},
	{
		zone: "Z-KV",
		name: "Airco kantoor 1.04",
		ratedKw: 2.4,
		code: "AC-104",
		category: "cooling",
		meterId: "EM-104",
		protocol: "Modbus TCP + fabrikantgateway",
		location: "Kantoor 1.04",
		...degrees(22, 18, 26),
	},
	{
		zone: "Z-KV",
		name: "Airco vergaderruimte 1.06",
		ratedKw: 2.1,
		code: "AC-106",
		category: "cooling",
		meterId: "EM-106",
		protocol: "Fabrikantgateway",
		location: "Vergaderruimte 1.06",
		...degrees(22, 18, 26),
		online: false,
	},
	{
		zone: "Z-KV",
		name: "Radiatoren kantine",
		ratedKw: 6,
		code: "HT-KV",
		category: "heating",
		meterId: "WM-KV-1",
		protocol: "M-Bus + regelgateway",
		medium: "heat",
		location: "Kantine 1.08",
		...degrees(21, 16, 24),
	},
	{
		zone: "Z-KV",
		name: "Verlichting kantoren 1e",
		ratedKw: 1.8,
		code: "LI-1E",
		category: "lighting",
		meterId: "EM-1E-L",
		protocol: "Modbus RTU + DALI-gateway",
		location: "Gang 1e verdieping",
		control: "switch",
	},
	{
		zone: "Z-DOCK",
		name: "Dock-lift & deuren",
		ratedKw: 16.8,
		unit: "Leveller L-03",
		code: "DO-LIFT",
		category: "process",
		meterId: "EM-D-1",
		protocol: "Modbus + statuscontacten",
		location: "Expeditie · Dock 03–07",
	},
	{
		zone: "Z-DOCK",
		name: "Deurluchtgordijn Dock 05",
		ratedKw: 9,
		code: "DH-D05",
		category: "door_heater",
		meterId: "EM-D05-H",
		protocol: "Modbus + statuscontacten",
		location: "Expeditie · Dock 05",
		control: "switch",
	},
	{
		zone: "Z-IT",
		name: "Serverrack A/B",
		ratedKw: 38.5,
		code: "IT-01",
		category: "it",
		meterId: "EM-IT-1",
		protocol: "Modbus TCP",
		location: "Serverruimte",
	},
];

/** A door with its sensor's simulation; `unit` names one of Riedel's units, if it's one. */
interface RiedelDoor extends SimulatedDoor {
	zone: string;
	name: string;
	kind: DoorKind;
	lossKw: number;
	thresholdMinutes: number;
	insideC: number;
	outsideC: number;
	unit?: string;
}

/**
 * The five monitored doors. D-05 is Salvo's DOCK 05 (§2.5): the docks module can show the dock's
 * state next to it later; Riedel's units don't include docks 05 and 06, so those two have none.
 * D-07 is a unit of Riedel's, whose timeline shows its openings.
 */
export const riedelDoors: RiedelDoor[] = [
	{
		code: "D-05",
		name: "Sectionaaldeur Dock 05",
		zone: "Z-DOCK",
		kind: "sectional",
		lossKw: 11.4,
		thresholdMinutes: 10,
		insideC: 18,
		outsideC: 9,
		cycleMinutes: 40,
		openMinutes: 6,
		offsetMinutes: 0,
		fromHour: 6,
		toHour: 22,
		overrunChance: 0.1,
		overrunMinutes: 10,
	},
	{
		code: "D-06",
		name: "Sectionaaldeur Dock 06",
		zone: "Z-DOCK",
		kind: "sectional",
		lossKw: 10.2,
		thresholdMinutes: 10,
		insideC: 18,
		outsideC: 9,
		cycleMinutes: 55,
		openMinutes: 5,
		offsetMinutes: 20,
		fromHour: 6,
		toHour: 22,
		overrunChance: 0.08,
		overrunMinutes: 9,
	},
	{
		code: "D-VR1",
		name: "Vriescel A",
		zone: "Z-R62",
		kind: "freezer",
		lossKw: 18.6,
		thresholdMinutes: 4,
		insideC: -22,
		outsideC: 16,
		cycleMinutes: 30,
		openMinutes: 2,
		offsetMinutes: 10,
		fromHour: 6,
		toHour: 20,
		overrunChance: 0.06,
		overrunMinutes: 4,
		unit: "Vriessnelroldeur naar diepvriescel groot",
	},
	{
		code: "D-KO1",
		name: "Koelcel B",
		zone: "Z-R62",
		kind: "cold",
		lossKw: 7.8,
		thresholdMinutes: 6,
		insideC: 2,
		outsideC: 16,
		cycleMinutes: 40,
		openMinutes: 3,
		offsetMinutes: 25,
		fromHour: 6,
		toHour: 20,
		overrunChance: 0.06,
		overrunMinutes: 5,
	},
	// Riedel's "Sectionaaldeur laaddok 07", the mockup's Sectionaaldeur D-07: the unit whose
	// timeline the demo shows (its long opening of the day is the seed's, `STORY_DOOR`).
	{
		code: "D-07",
		name: "Sectionaaldeur laaddok 07",
		zone: "Z-DOCK",
		kind: "sectional",
		lossKw: 11.4,
		thresholdMinutes: 10,
		insideC: 18,
		outsideC: 9,
		cycleMinutes: 25,
		openMinutes: 3,
		offsetMinutes: 5,
		fromHour: 6,
		toHour: 22,
		overrunChance: 0,
		overrunMinutes: 0,
		unit: "Sectionaaldeur laaddok 07",
	},
];
