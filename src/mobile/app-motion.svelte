<!--
	@component
	Has what opens over a page in the mobile app do so from its first frame (docs/agents/mobile.md). An animation's
	clock starts when a menu or sheet is put in the page, and drawing it for the first time takes a phone
	a good part of that animation: it would show up nearly full size. So it waits at its start until
	frames come regularly again, and then plays. Only the app has it (`src/routes/+layout.svelte`).
-->
<script lang="ts">
	const openings = new Set(["menu-in", "sheet-up"]);

	/** Two frames this close (in ms) mean the drawing is done; it's not waited for longer than `atMost`. */
	const regular = 24;
	const atMost = 250;

	function waitForFrames({ target, animationName }: AnimationEvent) {
		if (!(target instanceof Element) || !openings.has(animationName)) return;
		const animation = target
			.getAnimations()
			.find((each) => each instanceof CSSAnimation && each.animationName === animationName);
		if (!animation) return;
		animation.pause();
		animation.currentTime = 0;
		const start = performance.now();
		let before = start;
		let steady = 0;
		const frame = () => {
			const now = performance.now();
			steady = now - before < regular ? steady + 1 : 0;
			before = now;
			if (steady >= 2 || now - start > atMost) animation.play();
			else requestAnimationFrame(frame);
		};
		requestAnimationFrame(frame);
	}
</script>

<svelte:document onanimationstart={waitForFrames} />
