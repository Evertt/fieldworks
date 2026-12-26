import { renderComponent } from "@tanstack/svelte-table";

import { withListColumns } from "#lib/components/data-table/list-definition.ts";
import { customerCode } from "#lib/components/data-table/sheet.ts";
import { createAppColumnHelper } from "#lib/components/data-table/table.svelte.ts";
import { CustomerLink } from "#lib/customers/components.ts";

import { stateNames } from "../display.ts";
import QuotationLink from "./quotation-link.svelte";
import type { getQuotationList } from "./quotations-list.remote.ts";
import { quotationsList, listStates } from "./quotations-list.ts";
type Row = Awaited<ReturnType<typeof getQuotationList>>["rows"][number];
const column = createAppColumnHelper<Row>();
export const columns = withListColumns(quotationsList, {
	number: column.accessor("number", {
		cell: ({ getValue }) => renderComponent(QuotationLink, { number: getValue() }),
		enableHiding: false,
		meta: { label: m.quotations_offer },
	}),
	title: column.accessor("title", { meta: { card: "plain", label: m.quotations_name } }),
	customer: column.accessor((row) => row.customer.name, {
		id: "customer",
		getGroupingValue: (row) => row.customer.code,
		cell: ({ row }) => renderComponent(CustomerLink, { ...row.original.customer, withCode: true }),
		meta: { sheet: [customerCode], card: "plain", label: m.orders_customer },
	}),
	state: column.enum("state", {
		id: "state",
		values: listStates,
		label: (value) => stateNames[value](),
		sortByOrder: true,
		meta: { card: "corner", label: m.quotations_state },
	}),
	expires: column.accessor("expires", {
		cell: ({ cell }) => renderComponent(cell.DateCell),
		enableGlobalFilter: false,
		meta: { label: m.quotations_expires },
	}),
	total: column.accessor("total", {
		cell: ({ cell }) => renderComponent(cell.CurrencyCell),
		enableGlobalFilter: false,
		meta: { money: true, label: m.quotations_total, align: "end" },
	}),
});
