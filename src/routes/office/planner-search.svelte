<!--
	@component
	The office's search (`./search.svelte`) in the header made for a phone: an order and a
	customer it finds open on their pages for a phone.
-->
<script lang="ts">
	import { resolve } from "$app/paths";

	import { subjectHref } from "#lib/activity/index.ts";

	import Search from "./search.svelte";
</script>

<Search
	compact
	href={(subject, key) => {
		if (subject === "order")
			return resolve("/(mobile)/(planner)/planner/[number]", { number: key });
		if (subject === "customer")
			return resolve("/(mobile)/(planner)/planner/customers/[code]", { code: key });
		return subjectHref(subject, { id: key, label: key });
	}}
/>
