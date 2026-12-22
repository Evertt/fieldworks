<!--
	@component
	The link to a record an undo brought back, in the undo's toast (`undo-toast.ts`), drawn as
	svelte-sonner draws its action button (`data-button`). Nobody is taken there by itself.
-->
<script lang="ts">
	let {
		href,
		label,
		onopen,
	}: {
		href: string;
		/** The record's label, e.g. an order's number. */
		label: string;
		onopen: () => void;
	} = $props();
</script>

<a {href} data-button="" onclick={onopen}>{m.common_undo_open({ label })}</a>
