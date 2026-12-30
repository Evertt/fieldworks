<script lang="ts">
	import { resolve } from "$app/paths";
	import type { RouteParams } from "$app/types";

	import { refreshOnActivity } from "#lib/components/activity/live-activity.svelte.ts";
	import AppBar from "#lib/shells/app-bar.svelte";
	import PortalSheet from "#modules/quotations/portal-sheet.svelte";
	import { getMyQuotation } from "#modules/quotations/quotations.remote.ts";
	let { params }: { params: RouteParams<"/(mobile)/(customer)/(modules)/quotations/portal/[id]"> } =
		$props();
	const id = $derived(Number(params.id));
	const offer = $derived(await getMyQuotation(id));
	refreshOnActivity(() => getMyQuotation(id).refresh(), { types: ["quotation"] });
</script>

<AppBar
	title={offer.number}
	back={{
		href: resolve("/(mobile)/(customer)/(modules)/quotations/portal"),
		label: m.quotations_title(),
	}}
/>
<PortalSheet {offer} />
