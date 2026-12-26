<!--
	@component
	Has what opens over a page in the mobile app, a menu or a sheet, do so from its first frame
	(docs/agents/mobile.md; why it wouldn't: `frames.ts`). Only the app has it (`src/routes/+layout.svelte`).
-->
<script lang="ts">
	import { onMount } from "svelte";

	import { playOnceDrawn } from "./frames.ts";

	const openings = new Set(["menu-in", "sheet-up"]);

	const isOpening = (animation: Animation) =>
		animation instanceof CSSAnimation && openings.has(animation.animationName);

	function open({ target, animationName }: AnimationEvent) {
		if (target instanceof Element && openings.has(animationName))
			playOnceDrawn(target.getAnimations().filter(isOpening));
	}

	// They're put at the end of the page. Held from there: on Android an animation is on its way before
	// it says it started, and starting over would flash.
	onMount(() => {
		const observer = new MutationObserver((changes) => {
			for (const { addedNodes } of changes)
				for (const node of addedNodes)
					if (node instanceof Element)
						playOnceDrawn(node.getAnimations({ subtree: true }).filter(isOpening));
		});
		observer.observe(document.body, { childList: true });
		return () => observer.disconnect();
	});
</script>

<svelte:document onanimationstart={open} />
