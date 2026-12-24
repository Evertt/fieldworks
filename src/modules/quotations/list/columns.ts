import { renderComponent } from "@tanstack/svelte-table";

import { withListColumns } from "#lib/components/data-table/list-definition.ts";
import { createAppColumnHelper } from "#lib/components/data-table/table.svelte.ts";
import { CustomerLink } from "#lib/customers/components.ts";

import type { getQuotationList } from "../quotations.remote.ts";
import QuotationLink from "./quotation-link.svelte";
import { quotationsList, listStates } from "./quotations-list.ts";
export type Row = Awaited<ReturnType<typeof getQuotationList>>["items"][number];
const column = createAppColumnHelper<Row>();
const names = {
	draft: m.quotations_draft,
	sent: m.quotations_sent,
	accepted: m.quotations_accepted,
	rejected: m.quotations_rejected,
	expired: m.quotations_expired,
};
export const columns = withListColumns(quotationsList, {
	number: column.accessor("number", {
		cell: ({ getValue }) => renderComponent(QuotationLink, { number: getValue() }),
		enableHiding: false,
		meta: { label: m.quotations_offer },
	}),
	title: column.accessor("title", { meta: { label: m.quotations_name } }),
	customer: column.accessor((row) => row.customer.name, {
		id: "customer",
		getGroupingValue: (row) => row.customer.code,
		cell: ({ row }) => renderComponent(CustomerLink, { ...row.original.customer, withCode: true }),
		meta: { label: m.orders_customer },
	}),
	state: column.enum("state", {
		id: "state",
		values: listStates,
		label: (value) => names[value](),
		meta: { label: m.quotations_state },
	}),
	expires: column.accessor("expires", {
		cell: ({ cell }) => renderComponent(cell.DateCell),
		enableGlobalFilter: false,
		meta: { label: m.quotations_expires },
	}),
	total: column.accessor("total", {
		cell: ({ cell }) => renderComponent(cell.CurrencyCell),
		enableGlobalFilter: false,
		meta: { label: m.quotations_total, align: "end" },
	}),
});
