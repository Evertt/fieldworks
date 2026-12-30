import CameraIcon from "@lucide/svelte/icons/camera";
import ClockIcon from "@lucide/svelte/icons/clock";
import MessageSquareIcon from "@lucide/svelte/icons/message-square";
import PackageIcon from "@lucide/svelte/icons/package";
import StickyNoteIcon from "@lucide/svelte/icons/sticky-note";

import { formatHours, formatMinutes, formatNumber } from "#lib/i18n/index.ts";
import { timeTotals } from "#lib/orders/index.ts";
import { m } from "#lib/paraglide/messages.js";

/** Only the totals displayed beside the section links. */
interface Visit {
	order: { laborHours: number };
	time: Parameters<typeof timeTotals>[0];
	photos: readonly unknown[];
	/** Photos the customer does not see. */
	internalPhotos?: readonly unknown[];
	notes: readonly unknown[];
}

/**
 * The installed app treats each ?part= link as a separate screen in its Back stack.
 * A missing or unrecognised part opens the overview. On the web (no search params
 * supplied here) every section is visible and the completion link scrolls to the form.
 */
export function visitNavigation(
	visit: Visit,
	href: string,
	search: Pick<URLSearchParams, "get"> | null,
) {
	const minutes = timeTotals(visit.time).payable;
	const photos = visit.photos.length + (visit.internalPhotos?.length ?? 0);
	const parts = [
		{
			id: "time",
			label: m.orders_time_title(),
			icon: ClockIcon,
			value: minutes
				? formatMinutes(minutes)
				: visit.order.laborHours
					? formatHours(visit.order.laborHours)
					: undefined,
		},
		{ id: "work", label: m.portal_part_work(), icon: PackageIcon },
		{
			id: "photos",
			label: m.orders_photos(),
			icon: CameraIcon,
			value: photos ? formatNumber(photos) : undefined,
		},
		{ id: "chat", label: m.orders_chat_title(), icon: MessageSquareIcon },
		{
			id: "notes",
			label: m.portal_notes(),
			icon: StickyNoteIcon,
			value: visit.notes.length ? formatNumber(visit.notes.length) : undefined,
		},
	] as const;

	const partHref = (id: string) => `${href}?part=${id}`;
	const part = search?.get("part");
	const selected = parts.find(({ id }) => id === part);
	return {
		current: !search ? null : part === "complete" ? "complete" : (selected?.id ?? "overview"),
		partTitle: part === "complete" ? m.portal_complete_title() : selected?.label,
		rows: parts.map((row) => ({ ...row, href: partHref(row.id) })),
		partHref,
		completeHref: search ? partHref("complete") : "#complete",
	};
}
