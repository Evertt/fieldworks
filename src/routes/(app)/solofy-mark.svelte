<!--
	@component
	SOLOFY's mark, three overlapping circles in blue, magenta and teal (the client's own icon), in
	place of the tenant's tile for a tenant powered by SOLOFY Connect (`tenant-brands.ts`).
-->
<script lang="ts">
	let { class: className = "size-8" }: { class?: string } = $props();

	// Two of them on a page (the sidebar's and its menu's) mustn't share gradients.
	const id = $props.id();
</script>

<!-- The svg fills the span (`!`: a sidebar's menu button would shrink it to an icon's size). -->
<span class={["flex shrink-0", className]}>
	<svg viewBox="0 0 150 150" class="size-full!" aria-hidden="true" opacity="0.95">
		<defs>
			<linearGradient id="{id}-a" x1="0" y1="0" x2="1" y2="1">
				<stop offset="0" stop-color="#5b8cff" />
				<stop offset="1" stop-color="#22d3ee" />
			</linearGradient>
			<linearGradient id="{id}-b" x1="0" y1="0" x2="1" y2="1">
				<stop offset="0" stop-color="#a855f7" />
				<stop offset="1" stop-color="#ec4899" />
			</linearGradient>
			<linearGradient id="{id}-c" x1="0" y1="1" x2="1" y2="0">
				<stop offset="0" stop-color="#6366f1" />
				<stop offset="1" stop-color="#14b8a6" />
			</linearGradient>
		</defs>
		<g style="isolation: isolate">
			<circle cx="58" cy="52" r="36" fill="url(#{id}-a)" style="mix-blend-mode: multiply" />
			<circle cx="94" cy="62" r="36" fill="url(#{id}-b)" style="mix-blend-mode: multiply" />
			<circle cx="75" cy="96" r="36" fill="url(#{id}-c)" style="mix-blend-mode: multiply" />
		</g>
	</svg>
</span>
