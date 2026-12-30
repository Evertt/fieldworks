<!--
	@component
	Moves a row one place in either direction. Each direction has its own form and pending state.
	The row supplies its identifying fields and both accessible names.
-->
<script lang="ts" generics="Key extends string">
	import type { RemoteFormField } from "$app/server";
	import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
	import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
	import { toast } from "svelte-sonner";

	import type { MoveDirection } from "#lib/schema.ts";

	import type { DialogForm } from "./dialogs.svelte.ts";
	import { submitted } from "./submitted.ts";

	// Infer the row's keys from its hidden values. A remote form also has methods on fields.
	type MoveForm = DialogForm & {
		fields: Record<NoInfer<Key>, RemoteFormField<string>> & {
			direction: RemoteFormField<MoveDirection>;
		};
	};

	let {
		form,
		hidden,
		first,
		last,
		up,
		down,
	}: {
		form: (direction: MoveDirection) => MoveForm;
		hidden: Record<Key, string>;
		first: boolean;
		last: boolean;
		up: string;
		down: string;
	} = $props();

	const names = $derived(Object.keys(hidden) as Key[]);
	const moves = $derived([
		{ direction: "up" as const, label: up, disabled: first, icon: ArrowUpIcon },
		{ direction: "down" as const, label: down, disabled: last, icon: ArrowDownIcon },
	]);
</script>

{#each moves as move (move.direction)}
	{const instance = $derived(form(move.direction))}
	<form
		{...instance.enhance(async ({ submit }) => {
			if (!(await submitted(submit))) {
				for (const { message } of instance.fields.allIssues() ?? []) toast.error(message);
			}
		})}
	>
		{#each names as name (name)}
			<input {...instance.fields[name].as("hidden", hidden[name])} />
		{/each}
		<input {...instance.fields.direction.as("hidden", move.direction)} />
		<Button
			type="submit"
			variant="ghost"
			size="icon-sm"
			aria-label={move.label}
			title={move.label}
			disabled={move.disabled || !!instance.pending}
		>
			<move.icon />
		</Button>
	</form>
{/each}
