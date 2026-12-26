<!--
	@component
	Has what opens over a page in the mobile app, a menu or a sheet, do so from its first frame
	(docs/agents/mobile.md; why it wouldn't: `frames.ts`). Only the app has it (`src/routes/+layout.svelte`).
-->
<script lang="ts">
	import { playOnceDrawn } from "./frames.ts";

	const openings = new Set(["menu-in", "sheet-up"]);

	function open({ target, animationName }: AnimationEvent) {
		if (!(target instanceof Element) || !openings.has(animationName)) return;
		playOnceDrawn(
			target
				.getAnimations()
				.filter((each) => each instanceof CSSAnimation && each.animationName === animationName),
		);
	}
</script>

<svelte:document onanimationstart={open} />
