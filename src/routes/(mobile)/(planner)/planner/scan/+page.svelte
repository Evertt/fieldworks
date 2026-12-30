<!--
	The planner's QR scanner, full screen (`qr-scanner.svelte`): a unit's or location's code opens its
	page in the office, and so does a unit's serial number typed in its place.
-->
<script lang="ts">
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";

	import QrScanner from "../../../../qr-scanner.svelte";

	/** Back where the scanner was opened from, or to More when it was opened by its link. */
	function leave() {
		if (history.length > 1) history.back();
		else void goto(resolve("/(mobile)/(planner)/planner/more"));
	}
</script>

<svelte:head>
	<title>{m.common_scan_title()}</title>
</svelte:head>

<QrScanner
	unitPath={(serial) => resolve("/(app)/equipment/[serial]", { serial })}
	onclose={leave}
	reports
/>
