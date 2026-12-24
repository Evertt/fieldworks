import { resolve } from "$app/paths";

/** Where a new invoice for the customer `code` is made, with their completed orders to choose from. */
export const newInvoiceHref = (code: string) =>
	`${resolve("/(app)/(modules)/invoices/new")}?customer=${encodeURIComponent(code)}`;
