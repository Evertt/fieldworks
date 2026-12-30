<!--
	@component
	The organizations the user can switch to (`switchOrganization`), the current one marked: a group
	to put in a dropdown menu, in every shell (the office's sidebar, the phone pages' menus).

	Plain form submissions, not enhanced: everything on the page belongs to the previous
	organization, so the redirect should load the app afresh.
-->
<script lang="ts">
	import CheckIcon from "@lucide/svelte/icons/check";
	import FactoryIcon from "@lucide/svelte/icons/factory";

	import { switchOrganization } from "#lib/auth/session.remote.ts";

	let {
		current,
		organizations,
	}: { current: string; organizations: { id: string; name: string }[] } = $props();
</script>

<DropdownMenu.Group>
	<!-- (A menu's `align` lands on its element too, where HTML aligns the text by it.) -->
	<DropdownMenu.Label class="text-start">{m.common_organizations()}</DropdownMenu.Label>
	{#each organizations as organization (organization.id)}
		{const selected = $derived(organization.id === current)}
		{const choose = $derived(switchOrganization.for(organization.id))}
		<form method={choose.method} action={choose.action}>
			<input {...choose.fields.organizationId.as("hidden", organization.id)} />
			<!-- Keep the menu open while switching, so the form stays mounted until the browser leaves. -->
			<DropdownMenu.Item disabled={selected} onSelect={(event) => event.preventDefault()}>
				{#snippet child({ props })}
					<button {...props} type="submit" class={[props.class, "w-full"]}>
						<FactoryIcon />
						<span class="truncate">{organization.name}</span>
						{#if selected}
							<CheckIcon class="ml-auto" />
						{/if}
					</button>
				{/snippet}
			</DropdownMenu.Item>
		</form>
	{/each}
</DropdownMenu.Group>
