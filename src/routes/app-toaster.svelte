<!--
	@component
	Where the app's notifications (`toast()`) show: once per page, in the root layout, except in the
	engineer portal, whose shell has its own inside the phone it's shown in on a desk's screen. Never
	on paper. Above a form's buttons where they're at the foot of the screen (`FormActions`).
-->
<script lang="ts">
	const bottom = (gap: number) => ({ bottom: `calc(${gap}px + var(--form-actions-height, 0px))` });
</script>

<div class="contents print:hidden">
	<Toaster
		richColors
		closeButton
		offset={bottom(24)}
		mobileOffset={bottom(16)}
		containerAriaLabel={m.common_notifications()}
		closeButtonAriaLabel={m.common_close_notification()}
	/>
</div>
