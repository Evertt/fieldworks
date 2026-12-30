/**
 * Live progress on this job only. The contributor knows which exact control needs
 * attention, including edits that aren't in the last query response yet. The page
 * owns navigation. The server still decides whether completion may go through.
 */
import { createContext, onMount } from "svelte";
import { SvelteSet } from "svelte/reactivity";

export interface VisitSection {
	id: string;
	title: string;
	detail: string;
	/** A recorded answer can still require an explanation. Keep it separate from counts. */
	warning?: string;
	/** Optional jumps within the section. Its main button still takes you to the next required field. */
	shortcuts?: { id: string; label: string; focus: () => HTMLElement | null }[];
	state: "required" | "ready" | "saving" | "failed" | "optional" | "not-applicable";
	focus: () => HTMLElement | null;
}

type ReadSection = () => VisitSection;
const [current, provide] = createContext<SvelteSet<ReadSection>>();

export function provideVisitProgress() {
	const sections = new SvelteSet<ReadSection>();
	provide(sections);
	const items = $derived(
		[...sections].map((read) => read()).filter((item) => item.state !== "not-applicable"),
	);
	const outstanding = $derived(
		items.filter(
			(item) => item.state === "required" || item.state === "saving" || item.state === "failed",
		),
	);
	return {
		get items() {
			return items;
		},
		get outstanding() {
			return outstanding;
		},
		/** A failed contribution must never disappear into the list of optional sections. */
		failed(id: string, label: string, retry: () => void) {
			const read: ReadSection = () => ({
				id,
				title: label,
				detail: m.common_error_module_part({ module: label }),
				state: "failed",
				focus: () => {
					retry();
					return null;
				},
			});
			sections.add(read);
			return () => {
				sections.delete(read);
			};
		},
	};
}

/** Call once as a contributor initializes, before any async work. */
export function visitSection(read: ReadSection) {
	const sections = current();
	onMount(() => {
		sections.add(read);
		return () => {
			sections.delete(read);
		};
	});
}
