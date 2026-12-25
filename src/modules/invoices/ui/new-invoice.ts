import { resolve } from "$app/paths";

/**
 * Where a new invoice for the customer `code` is made, with their completed orders to choose from:
 * all of them chosen to start with, or only `order` (its number).
 */
export function newInvoiceHref(code: string, order?: string) {
	const search = new URLSearchParams({ customer: code, ...(order && { order }) });
	return `${resolve("/(app)/(modules)/invoices/new")}?${search}`;
}
