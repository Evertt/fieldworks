<!--
	@component
	The office's search, in its header (`<SearchDialog>`): the tenant's records by kind
	(`findRecords`, the modules' too), the sections to go to and what can be made
	(`office-nav.ts`), which come first: few are named as what's typed, and it's all there is before
	anything is.
-->
<script lang="ts">
	import { resolve } from "$app/paths";
	import ArrowRightIcon from "@lucide/svelte/icons/arrow-right";
	import CircleUserIcon from "@lucide/svelte/icons/circle-user";
	import PlusIcon from "@lucide/svelte/icons/plus";
	import SettingsIcon from "@lucide/svelte/icons/settings";

	import { type LoggedType, subjectHref } from "#lib/activity/index.ts";
	import { getCurrentTenant } from "#lib/auth/session.remote.ts";
	import { listLimits } from "#lib/components/data-table/list-definition.ts";
	import { searchWords } from "#lib/components/data-table/search-words.ts";
	import SearchDialog from "#lib/components/search-dialog.svelte";
	import { SearchWhileOpen } from "#lib/hooks/search-while-open.svelte.ts";
	import { cn } from "#lib/utils.ts";

	import { findRecords } from "../(app)/search.remote.ts";
	import { officeCreates, officeNav } from "./office-nav.ts";

	let {
		compact,
		href = (subject, key) => subjectHref(subject, { id: key, label: key }),
	}: {
		/** Only its icon (`SearchDialog`). */
		compact?: boolean;
		/** Where a record leads, if not to its office page. */
		href?: (subject: LoggedType, key: string) => string | null | undefined;
	} = $props();

	const tenant = $derived(await getCurrentTenant());

	const search = new SearchWhileOpen(async (term) =>
		term ? await findRecords(term.slice(0, listLimits.search)) : [],
	);
	const typed = $derived(search.text.trim().slice(0, listLimits.search));
	/** What was found; the last answer stays, dimmed, while the next is on its way. */
	const groups = $derived(typed && !search.failed ? (search.found ?? []) : []);

	const sections = $derived(officeNav(tenant.modules).flatMap((group) => group.items));
	const pages = $derived([
		...sections,
		{
			title: m.common_organization_settings(),
			href: resolve("/(app)/settings"),
			icon: SettingsIcon,
		},
		{ title: m.auth_account(), href: resolve("/account"), icon: CircleUserIcon },
	]);
	const creates = $derived(officeCreates(tenant.modules));

	/** Those whose name holds every word typed. */
	const named = <T>(items: T[], name: (item: T) => string) => {
		const words = searchWords(typed.toLowerCase());
		return items.filter((item) => words.every((word) => name(item).toLowerCase().includes(word)));
	};
	const shownPages = $derived(named(pages, (page) => page.title));
	const shownCreates = $derived(named(creates, (create) => create.label));
	const section = (id: string) => sections.find((item) => item.id === id);
	/** What it says when there are no records to show. */
	const status = $derived.by(() => {
		if (!typed || groups.length) return undefined;
		if (search.searching) return m.common_table_filter_searching();
		if (search.failed) return m.common_search_failed();
		if (shownPages.length || shownCreates.length) return undefined;
		return m.common_search_none({ query: typed });
	});
</script>

<SearchDialog
	bind:open={search.open}
	{compact}
	bind:text={search.text}
	label={m.common_search()}
	description={m.common_search_description()}
	placeholder={m.common_search_placeholder()}
>
	{#snippet children()}
		{#if shownCreates.length}
			<Command.Group heading={m.common_search_create()}>
				{#each shownCreates as create (create.href)}
					<Command.LinkItem href={create.href} value={create.href}>
						<PlusIcon class="text-muted-foreground" />
						{create.label}
					</Command.LinkItem>
				{/each}
			</Command.Group>
		{/if}
		{#if shownPages.length}
			<Command.Group heading={m.common_search_pages()}>
				{#each shownPages as page (page.href)}
					<Command.LinkItem href={page.href} value={page.href}>
						<page.icon class="text-muted-foreground" />
						{page.title}
					</Command.LinkItem>
				{/each}
			</Command.Group>
		{/if}
		{#if status}
			<p class="py-6 text-center text-sm text-muted-foreground" role="status">{status}</p>
		{/if}
		{#each groups as group (group.subject)}
			{const kind = $derived(section(group.section))}
			{#if kind}
				<Command.Group
					heading={kind.title}
					data-search-group={group.section}
					data-stale={search.searching || undefined}
					class={cn(search.searching && "opacity-60 transition-opacity")}
				>
					{#each group.hits as hit (hit.key)}
						{const to = $derived(href(group.subject, hit.key)!)}
						<Command.LinkItem href={to} value={to}>
							<kind.icon class="text-muted-foreground" />
							<span class="grid min-w-0">
								<span class="truncate">{hit.label}</span>
								{#if hit.detail}
									<span class="truncate text-xs text-muted-foreground">{hit.detail}</span>
								{/if}
							</span>
						</Command.LinkItem>
					{/each}
					{#if group.all}
						{const all = $derived(`${kind.href}${group.all}`)}
						<Command.LinkItem href={all} value={all} class="text-muted-foreground">
							<ArrowRightIcon />
							{m.common_search_all({ section: kind.title })}
						</Command.LinkItem>
					{/if}
				</Command.Group>
			{/if}
		{/each}
	{/snippet}
</SearchDialog>
