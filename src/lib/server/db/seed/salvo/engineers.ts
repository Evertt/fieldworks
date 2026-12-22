import type { Faker } from "@faker-js/faker";

import type { EngineerSpecialty } from "#lib/models.ts";

import { addDays, now } from "../clock.ts";

/**
 * SHLTR's Salvo service engineers, who work in Salvo Connect: Martijn first, whom the demo
 * engineer's account is linked to (the organization's first engineer, see `linkDemoEngineer`);
 * electricians for the control cabinets and dock lights, a mechanic for the Wheel-Loks and a
 * controls engineer for the key-exchange interlocks.
 */
const team: [name: string, specialty: EngineerSpecialty, region: string][] = [
	["Martijn Vos", "electrical", "Central"],
	["Joost van der Linden", "mechanical", "South"],
	["Ahmed El Amrani", "controls", "West"],
	["Sven de Graaf", "electrical", "South"],
];

/** Salvo Connect's engineers, with ids from 1 (like `generateEngineers`). */
export function generateSalvoEngineers(faker: Faker) {
	return team.map(([name, specialty, region], i) => {
		const [first, ...rest] = name.toLowerCase().split(" ");
		return {
			id: i + 1,
			name,
			email: `${first}.${rest.join("")}@shltr.example`,
			phone: `06 ${faker.string.numeric(8)}`,
			specialty,
			region,
			hourlyRate: faker.number.int({ min: 68, max: 89 }) * 100,
			active: true,
			hiredAt: faker.date.between({ from: addDays(now, -8 * 365), to: addDays(now, -500) }),
		};
	});
}
