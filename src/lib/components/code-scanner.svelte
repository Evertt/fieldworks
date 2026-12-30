<!--
	@component
	The phone scanner. Each caller chooses the formats and interprets a value.
	Only an accepted value ends scanning. Use the packaged reader if the browser lacks a format.
-->
<script lang="ts">
	import CameraOffIcon from "@lucide/svelte/icons/camera-off";
	import ScanLineIcon from "@lucide/svelte/icons/scan-line";
	import XIcon from "@lucide/svelte/icons/x";
	import type {
		BarcodeDetector as Detector,
		BarcodeFormat,
		DetectedBarcode,
	} from "barcode-detector/ponyfill";
	import { AnimationFrames } from "runed";
	import type { Snippet } from "svelte";

	let {
		formats,
		title,
		heading = "h2",
		hint,
		foreignHint,
		denied,
		unavailable,
		onread,
		onclose,
		action,
		children,
	}: {
		formats: BarcodeFormat[];
		title: string;
		heading?: "h1" | "h2";
		hint: string;
		foreignHint: string;
		denied: string;
		unavailable: string;
		onread: (codes: DetectedBarcode[]) => boolean;
		onclose: () => void;
		/** A button at the end of the header. */
		action?: Snippet;
		children: Snippet<[blocked: boolean, stop: () => void]>;
	} = $props();

	type Camera = "starting" | "scanning" | "denied" | "unavailable";
	let camera = $state<Camera>("starting");
	/** Whether the last code read isn't one of ours. */
	let foreign = $state(false);
	let video: HTMLVideoElement;

	let stream: MediaStream | null = null;
	let detector: Detector | null = null;
	let reading = false;
	let leaving = false;

	/** The browser's own detector where it reads all requested formats, else the ponyfill's, served from here. */
	async function makeDetector(): Promise<Detector> {
		const native = (globalThis as { BarcodeDetector?: typeof Detector }).BarcodeDetector;
		if (native) {
			const supported = await native.getSupportedFormats();
			if (formats.every((format) => supported.includes(format))) return new native({ formats });
		}
		const [{ BarcodeDetector, prepareZXingModule }, { default: wasm }] = await Promise.all([
			import("barcode-detector/ponyfill"),
			import("zxing-wasm/reader/zxing_reader.wasm?url"),
		]);
		prepareZXingModule({
			overrides: {
				locateFile: (path: string, prefix: string) =>
					path.endsWith(".wasm") ? wasm : prefix + path,
			},
		});
		return new BarcodeDetector({ formats });
	}

	function stop() {
		leaving = true;
		stopCamera();
	}

	function stopCamera() {
		frames.stop();
		for (const track of stream?.getTracks() ?? []) track.stop();
		stream = null;
	}

	async function startCamera() {
		camera = "starting";
		if (!navigator.mediaDevices?.getUserMedia) {
			camera = "unavailable";
			return;
		}
		try {
			stream = await navigator.mediaDevices.getUserMedia({
				video: { facingMode: { ideal: "environment" } },
				audio: false,
			});
		} catch (error) {
			const refused =
				error instanceof DOMException &&
				(error.name === "NotAllowedError" || error.name === "SecurityError");
			camera = refused ? "denied" : "unavailable";
			return;
		}
		if (leaving) return stopCamera();
		try {
			video.srcObject = stream;
			await video.play();
			if (leaving) return;
			detector ??= await makeDetector();
			if (leaving) return;
			camera = "scanning";
			frames.start();
		} catch {
			stopCamera();
			camera = "unavailable";
		}
	}

	// About eight looks a second, one at a time.
	const frames = new AnimationFrames(
		async () => {
			if (reading || !detector || video.readyState < 2) return;
			reading = true;
			try {
				const codes = await detector.detect(video);
				if (codes.length && !leaving) {
					if (onread(codes)) stop();
					else foreign = true;
				}
			} catch {
				// A frame it couldn't read: the next one.
			} finally {
				reading = false;
			}
		},
		{ immediate: false, fpsLimit: 8 },
	);

	function cameraView(node: HTMLVideoElement) {
		video = node;
		void startCamera();
		return stop;
	}

	function close() {
		stop();
		onclose();
	}

	const blocked = $derived(camera === "denied" || camera === "unavailable");
</script>

<svelte:window
	onkeydown={(event) => {
		if (event.key === "Escape") close();
	}}
/>

<div
	class="qr-scanner fixed inset-0 z-50 flex flex-col bg-black text-white"
	role="dialog"
	aria-modal="true"
	aria-label={title}
	data-qr-scanner={camera}
>
	<video
		{@attach cameraView}
		class={["absolute inset-0 size-full object-cover", camera !== "scanning" && "invisible"]}
		playsinline
		muted
	></video>

	<!-- Over the viewfinder, whose shadow dims all around it. -->
	<header class="relative z-20 flex items-center gap-2 px-2 pt-[calc(var(--safe-area-top)+0.5rem)]">
		<Button
			type="button"
			variant="ghost"
			size="icon"
			class="rounded-full text-white hover:bg-white/15 hover:text-white"
			aria-label={m.common_scan_close()}
			onclick={close}
		>
			<XIcon class="size-6" />
		</Button>
		<svelte:element this={heading} class="flex-1 text-[1.0625rem] font-semibold"
			>{title}</svelte:element
		>
		{@render action?.()}
	</header>

	{#if blocked}
		<div
			class="relative z-10 flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center"
		>
			<span class="flex size-16 items-center justify-center rounded-full bg-white/10">
				<CameraOffIcon class="size-8" />
			</span>
			<h2 class="text-xl font-semibold" data-scan-blocked={camera}>
				{camera === "denied" ? m.common_scan_denied_title() : m.common_scan_unavailable_title()}
			</h2>
			<p class="text-[0.9375rem] text-white/75">
				{camera === "denied" ? denied : unavailable}
			</p>
			{#if camera === "denied"}
				<Button
					type="button"
					variant="ghost"
					class="text-white underline-offset-4 hover:bg-white/10 hover:text-white"
					onclick={() => startCamera()}
				>
					{m.common_scan_retry()}
				</Button>
			{/if}
		</div>
	{:else}
		<div class="relative z-10 flex flex-1 items-center justify-center">
			<div
				class={[
					"viewfinder rounded-3xl",
					formats.length === 1 ? "aspect-square w-[70%] max-w-72" : "aspect-2/1 w-[85%] max-w-96",
				]}
				aria-hidden="true"
			></div>
			{#if camera === "starting"}
				<p class="absolute text-[0.9375rem] text-white/80" role="status">
					{m.common_scan_starting()}
				</p>
			{/if}
		</div>
	{/if}

	<div
		class="relative z-10 flex flex-col gap-3 bg-gradient-to-t from-black/80 to-transparent px-4 pt-6 pb-[calc(var(--safe-area-bottom)+1rem)]"
	>
		{#if !blocked}
			<p
				class={[
					"flex items-center justify-center gap-2 text-center text-[0.9375rem]",
					foreign ? "font-semibold text-white" : "text-white/80",
				]}
				role="status"
				data-scan-foreign={foreign ? "" : undefined}
			>
				<ScanLineIcon class="size-4 shrink-0" />
				{foreign ? foreignHint : hint}
			</p>
		{/if}
		{@render children(blocked, stop)}
	</div>
</div>

<style>
	/* The viewfinder: a clear centre, the rest of the picture dimmed around it. */
	.viewfinder {
		box-shadow:
			0 0 0 2px rgb(255 255 255 / 0.9),
			0 0 0 100vmax rgb(0 0 0 / 0.45);
	}
</style>
