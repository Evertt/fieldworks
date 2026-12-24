<script lang="ts">
	import { getCompany } from "./company.remote.ts";
	import { companyLines } from "./index.ts";
	const details = $derived(await getCompany());
</script>

{#if details.logo || companyLines(details).length}
	<div class="flex flex-wrap items-center gap-3 text-xs">
		{#if details.logo}<img
				src={details.logo}
				alt={m.settings_company_logo()}
				class="max-h-16 max-w-36 object-contain"
			/>{/if}
		<div class="min-w-0 break-words">
			{#each companyLines(details) as line, i (i)}<p class="whitespace-pre-line">{line}</p>{/each}
		</div>
	</div>
{/if}
