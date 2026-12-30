<!-- The QR routes alone can navigate. A scanned URL has to be one of our labels. -->
<script lang="ts">
	import KeyboardIcon from "@lucide/svelte/icons/keyboard";
	import type { DetectedBarcode } from "barcode-detector/ponyfill";

	import BugReportButton from "#lib/bug-reports/bug-report-button.svelte";
	import CodeScanner from "#lib/components/code-scanner.svelte";
	import { serverOrigin } from "#lib/server-origin.ts";

	import { scannedPath, typedPath } from "./qr-scanner.ts";

	let {
		unitPath,
		onclose,
		reports = false,
	}: {
		/** The page of the unit of a typed serial number, in the portal that scans. */
		unitPath: (serialNumber: string) => string;
		/** Leaves the scanner. */
		onclose: () => void;
		/** Whether a recording of a problem can be running: the app bar with its button isn't here. */
		reports?: boolean;
	} = $props();

	let typing = $state(false);
	let typed = $state("");
	let typedWrong = $state(false);
	const origin = serverOrigin();

	function scan(codes: DetectedBarcode[]) {
		for (const { rawValue } of codes) {
			const path = scannedPath(rawValue, origin);
			if (!path) continue;
			window.location.assign(path);
			return true;
		}
		return false;
	}

	function submitTyped(event: SubmitEvent, stop: () => void) {
		event.preventDefault();
		const path = typedPath(typed, origin, unitPath);
		typedWrong = !path;
		if (path) {
			stop();
			window.location.assign(path);
		}
	}
</script>

<CodeScanner
	formats={["qr_code"]}
	heading="h1"
	title={m.common_scan_title()}
	hint={m.common_scan_hint()}
	foreignHint={m.common_scan_foreign()}
	denied={m.common_scan_denied()}
	unavailable={m.common_scan_unavailable()}
	onread={scan}
	{onclose}
>
	<!-- It also keeps the recording when a code's page is loaded. -->
	{#snippet action()}
		{#if reports && !__MOBILE_BACKEND__}
			<BugReportButton compact whileActive />
		{/if}
	{/snippet}
	{#snippet children(blocked, stop)}
		{#if typing || blocked}
			<form
				class="flex flex-col gap-2 rounded-2xl bg-card p-3 text-card-foreground"
				onsubmit={(event) => submitTyped(event, stop)}
				data-scan-typed
			>
				<label for="scan-code" class="section-label">{m.common_scan_code_label()}</label>
				<div class="flex gap-2">
					<Input
						id="scan-code"
						bind:value={typed}
						autocomplete="off"
						autocapitalize="characters"
						spellcheck={false}
						placeholder={m.common_scan_code_placeholder()}
						aria-invalid={typedWrong || undefined}
						aria-describedby={typedWrong ? "scan-code-wrong" : undefined}
					/>
					<Button type="submit">{m.common_scan_open()}</Button>
				</div>
				{#if typedWrong}
					<p id="scan-code-wrong" class="text-sm text-destructive">{m.common_scan_foreign()}</p>
				{/if}
			</form>
		{:else}
			<Button
				variant="secondary"
				class="primary-action"
				onclick={() => (typing = true)}
				data-scan-type
			>
				<KeyboardIcon data-icon="inline-start" />
				{m.common_scan_type()}
			</Button>
		{/if}
	{/snippet}
</CodeScanner>
