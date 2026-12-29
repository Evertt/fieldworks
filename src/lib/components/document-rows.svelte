<script lang="ts" generics="T extends DocumentInfo">
	import DownloadIcon from "@lucide/svelte/icons/download";
	import ExternalLinkIcon from "@lucide/svelte/icons/external-link";
	import FileIcon from "@lucide/svelte/icons/file";
	import FileImageIcon from "@lucide/svelte/icons/file-image";
	import FileSpreadsheetIcon from "@lucide/svelte/icons/file-spreadsheet";
	import FileTextIcon from "@lucide/svelte/icons/file-text";
	import type { Snippet } from "svelte";

	import { documentFormat, opensInline, type DocumentInfo } from "#lib/documents.ts";
	import { formatDate, formatFileSize } from "#lib/i18n/index.ts";
	let {
		documents,
		actions,
		href,
		size = "default",
	}: {
		documents: readonly T[];
		actions?: Snippet<[T]>;
		href: (id: number) => string;
		size?: "default" | "lg";
	} = $props();
	/** The icon of a document's format. */
	const iconOf = (type: string) =>
		type === "application/pdf"
			? FileTextIcon
			: type.startsWith("image/")
				? FileImageIcon
				: type.includes("spreadsheet")
					? FileSpreadsheetIcon
					: FileIcon;
</script>

<ul class="divide-y rounded-md border">
	{#each documents as document (document.id)}
		{const inline = $derived(opensInline(document.contentType))}
		{const Icon = $derived(iconOf(document.contentType))}
		{const OpenIcon = $derived(inline ? ExternalLinkIcon : DownloadIcon)}
		<li class="flex items-center gap-1 pr-1" data-document={document.id}>
			<a
				href={href(document.id)}
				target={inline ? "_blank" : undefined}
				rel={inline ? "noopener" : undefined}
				download={inline ? undefined : document.filename}
				class={[
					"flex min-w-0 flex-1 items-center gap-3 rounded-md px-3 transition-colors outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50",
					size === "lg" ? "py-3" : "py-2",
				]}
				aria-label={inline
					? m.equipment_documents_open({ title: document.title })
					: m.equipment_documents_download({ title: document.title })}
			>
				<Icon class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="truncate text-sm font-medium" data-document-title>
						{document.title}
					</span>
					{#if document.description}<span class="text-sm break-words whitespace-pre-wrap"
							>{document.description}</span
						>{/if}
					<span class="truncate text-xs text-muted-foreground" data-document-meta>
						{[
							documentFormat(document.contentType),
							formatFileSize(document.size),
							m.equipment_documents_added_on({ date: formatDate(document.createdAt) }),
						].join(" · ")}
					</span>
				</span>
				<OpenIcon class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
			</a>
			{@render actions?.(document)}
		</li>
	{/each}
</ul>
