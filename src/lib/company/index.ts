import type { letterhead } from "./server/index.ts";
export type Letterhead = Awaited<ReturnType<typeof letterhead>>;
export function companyLines(details: Letterhead) {
	const { address, phone, email, website, registration, vatNumber } = details;
	return [
		address,
		[phone, email, website].filter(Boolean).join(" · "),
		[
			registration && m.settings_company_registered({ number: registration }),
			vatNumber && m.settings_company_tax({ number: vatNumber }),
		]
			.filter(Boolean)
			.join(" · "),
	].filter((line): line is string => !!line);
}
