<!--
	@component
	Has what opens over a page in the mobile app do so from its first frame (docs/agents/mobile.md). An animation's
	clock starts when a menu or sheet is put in the page, and the first time it's drawn takes a phone
	a good part of that animation: it would show up nearly full size. So once it's drawn, it starts
	over. Only the app has it (`src/routes/+layout.svelte`).
-->
<script lang="ts">
	const openings = new Set(["menu-in", "sheet-up"]);

	/** Comes with the first frame after the one that took long, before that is drawn. */
	function startOver({ target, animationName }: AnimationEvent) {
		if (!(target instanceof Element) || !openings.has(animationName)) return;
		for (const animation of target.getAnimations()) {
			if (animation instanceof CSSAnimation && animation.animationName === animationName)
				animation.currentTime = 0;
		}
	}
</script>

<svelte:document onanimationstart={startOver} />
