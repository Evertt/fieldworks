<!--
	@component
	A signature drawn with a finger, pen or mouse on a canvas: `value` is the drawing as a PNG data
	URL once anything is drawn, `null` while it's empty or after "Wissen".
-->
<script lang="ts">
	let { value = $bindable(null) }: { value: string | null } = $props();

	let canvas: HTMLCanvasElement | undefined = $state();
	let drawing = false;

	function point(event: PointerEvent) {
		const box = canvas!.getBoundingClientRect();
		return {
			x: ((event.clientX - box.left) / box.width) * canvas!.width,
			y: ((event.clientY - box.top) / box.height) * canvas!.height,
		};
	}

	function start(event: PointerEvent) {
		const context = canvas!.getContext("2d")!;
		drawing = true;
		canvas!.setPointerCapture(event.pointerId);
		const { x, y } = point(event);
		context.lineWidth = 3;
		context.lineCap = "round";
		context.strokeStyle = getComputedStyle(canvas!).color;
		context.beginPath();
		context.moveTo(x, y);
	}

	function move(event: PointerEvent) {
		if (!drawing) return;
		const context = canvas!.getContext("2d")!;
		const { x, y } = point(event);
		context.lineTo(x, y);
		context.stroke();
	}

	function end() {
		if (!drawing) return;
		drawing = false;
		value = canvas!.toDataURL("image/png");
	}

	function clear() {
		canvas!.getContext("2d")!.clearRect(0, 0, canvas!.width, canvas!.height);
		value = null;
	}
</script>

<div class="flex flex-col gap-1">
	<canvas
		bind:this={canvas}
		width="600"
		height="200"
		class="h-32 w-full touch-none rounded-md border bg-background text-foreground"
		onpointerdown={start}
		onpointermove={move}
		onpointerup={end}
		onpointerleave={end}
		aria-label={m.transport_driver_signature()}
		data-signature
	></canvas>
	<Button variant="ghost" size="sm" class="self-end" onclick={clear}>
		{m.transport_driver_clear()}
	</Button>
</div>
