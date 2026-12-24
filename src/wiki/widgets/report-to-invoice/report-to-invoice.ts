/** From a customer's report to the invoice, for `<ReportToInvoice>`: who does what, in order. */
import { m } from "#lib/paraglide/messages.js";
import type { Lane, Step } from "#wiki/parts/sequence.ts";

export const lanes: readonly Lane[] = [
	{ name: m.wiki_flow_customer, term: "custportal" },
	{ name: m.wiki_term_server, term: "server", accent: true },
	{ name: m.wiki_flow_office, term: "office" },
	{ name: m.wiki_flow_engineer, term: "engportal" },
];

export const steps: readonly Step[] = [
	{ from: 0, to: 1, text: m.wiki_flow_report },
	{ from: 1, to: 1, text: m.wiki_flow_propose },
	{ from: 1, to: 2, text: m.wiki_flow_badge, dashed: true },
	{ from: 2, to: 1, text: m.wiki_flow_accept },
	{ from: 1, to: 0, text: m.wiki_flow_planned, dashed: true },
	{ from: 1, to: 3, text: m.wiki_flow_job, dashed: true },
	{ from: 3, to: 1, text: m.wiki_flow_depart },
	{ from: 1, to: 0, text: m.wiki_flow_coming, dashed: true },
	{ from: 3, to: 1, text: m.wiki_flow_start },
	{ from: 3, to: 3, text: m.wiki_flow_work },
	{ from: 3, to: 1, text: m.wiki_flow_complete },
	{ from: 1, to: 1, text: m.wiki_flow_record },
	{ from: 1, to: 0, text: m.wiki_flow_done, dashed: true },
	{ from: 1, to: 2, text: m.wiki_flow_shows, dashed: true },
	{ from: 2, to: 2, text: m.wiki_flow_check },
	{ from: 2, to: 1, text: m.wiki_flow_invoice },
	{ from: 1, to: 0, text: m.wiki_flow_mail, dashed: true },
];
