import type { Visit } from "./work-draft-v1.test-support.ts";

// Keep the original benchmark (including its locked holdout) reproducible. Only
// the wording of the next order changes. The evidence still quotes the request.
const orders: Record<string, { nl: RegExp; en: RegExp }> = {
	visit: {
		nl: /(?:de )?onderste afdichting(?: (?:van|bij) deur 17)? vervangen/,
		en: /replace the lower seal(?: (?:on|of|at) door 17)?/,
	},
	"denied-then-bring": {
		nl: /(?:twee|2) looprollen (?:meenemen(?: voor D-18)?|voor D-18 meenemen)/,
		en: /bring (?:two|2) rollers(?: for D-18)?/,
	},
	"future-length": {
		nl: /(?:neem 4 m kabel mee|4 m kabel meenemen)(?: voor D-17)?/,
		en: /bring 4 ?m (?:of )?cable(?: for D-17)?/,
	},
	"next-visit": {
		nl: /(?:3|drie) sensoren meenemen(?: voor deur 17)?/,
		en: /bring (?:3|three) sensors(?: for door 17)?/,
	},
	"no-modules": {
		nl: /(?:(?:bij )?D-17[,:]? (?:de )?motor testen|(?:de )?motor (?:van|bij) D-17 testen)/,
		en: /(?:(?:at )?D-17[,:]? test the motor|test the motor (?:on|at|of) D-17)/,
	},
	inspection: {
		nl: /(?:de )?kabel(?: (?:van|bij) D-18)? vervangen/,
		en: /replace the cable(?: (?:on|at|of) D-18)?/,
	},
	"bolt-restock": {
		nl: /(?:zes|6) ankerbouten meenemen(?: (?:voor|naar) dock 3)?/,
		en: /bring (?:six|6) anchor bolts(?: (?:for|to) dock 3)?/,
	},
	"used-and-requested": {
		nl: /(?:twee|2) stootrubbers meenemen(?: (?:voor|naar) dock 6)?/,
		en: /bring (?:two|2) (?:dock )?bumpers(?: (?:for|to) dock 6)?/,
	},
	"slack-chain": {
		nl: /(?:de )?ketting(?: (?:van|bij) dock 6)? (?:na)?spannen/,
		en: /(?:tighten|tension|adjust the tension on) (?:the )?chain(?: (?:at|on) dock 6)?/,
	},
	"manual-adjustment": {
		nl: /(?:(?:bij )?dock 3[,:]? (?:de )?noodstop testen|(?:de )?noodstop (?:bij|van) dock 3 testen)/,
		en: /(?:(?:at )?dock 3[,:]? test (?:the )?emergency stop|test (?:the )?emergency stop at dock 3)/,
	},
};

export function standaloneFollowUps(visits: Visit[]): Visit[] {
	return visits.map((visit) => {
		const { expected, key, input } = visit;
		if (!expected.followUp) return visit;
		const phrasing = orders[key]?.[input.language];
		if (!phrasing || expected.followUp.length !== 1) throw new Error("Missing order for " + key);
		const followUp = [{ ...expected.followUp[0], phrasing }];
		return { ...visit, expected: { ...expected, followUp } };
	});
}
