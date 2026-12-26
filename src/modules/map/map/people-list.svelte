<!--
	@component
	The engineers who share where they are, beside the map: each with when they were last seen. Two at
	one place cover each other on the map; here each has a button of their own.
-->
<script lang="ts">
	let {
		people,
		selected,
		onchoose,
	}: {
		people: { key: string; name: string; when: string }[];
		/** The chosen one's key. */
		selected: string | null;
		onchoose: (key: string) => void;
	} = $props();
</script>

<section class="flex flex-col gap-2">
	<h2 class="text-sm font-medium">{m.map_people()}</h2>
	<ul class="divide-y rounded-lg border">
		{#each people as person (person.key)}
			<li>
				<button
					type="button"
					class="flex w-full cursor-pointer items-center justify-between gap-3 p-3 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring aria-[current=true]:bg-accent"
					aria-label={m.map_show_engineer({ name: person.name })}
					aria-current={person.key === selected}
					onclick={() => onchoose(person.key)}
				>
					<span class="font-medium">{person.name}</span>
					<span class="text-muted-foreground">{person.when}</span>
				</button>
			</li>
		{/each}
	</ul>
</section>
