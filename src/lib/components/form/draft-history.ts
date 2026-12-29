import * as v from "valibot";

const filledSchema = v.object({ id: v.number(), version: v.number() });

/** A draft as it's stored; an earlier version of the app may have stored something else. */
const draftSchema = v.object({
	/** The submission that sent exactly this, if any. */
	sent: v.nullable(v.string()),
	filled: v.nullable(filledSchema),
	input: v.nullable(v.record(v.string(), v.unknown())),
	parts: v.record(v.string(), v.unknown()),
});
export type Draft = v.InferOutput<typeof draftSchema>;

type Content = Omit<Draft, "sent">;

/** Persist sent ids across reloads. Only this page knows which answers are still on their way. */
export function draftHistory(initial: string[], store: (ids: string[]) => void) {
	const submissions = new Set(initial);
	const pending = new Set<string>();

	/** A form opened again while saving carries the original submission id forward. */
	function open() {
		let sent: { id: string; content: string } | undefined;
		return {
			restore(stored: unknown, recordId?: number, allow?: (draft: Draft) => boolean) {
				if (!v.is(draftSchema, stored) || stored.filled?.id !== recordId) return;
				const { sent: id, ...content } = stored;
				if (id && submissions.has(id) && !pending.has(id)) return;
				if (allow && !allow(stored)) return;
				sent = id ? { id, content: JSON.stringify(content) } : undefined;
				return content;
			},
			capture(content: Content): Draft {
				return { ...content, sent: sent?.content === JSON.stringify(content) ? sent.id : null };
			},
			submit(content: Content | null) {
				const id = crypto.randomUUID();
				sent = { id, content: JSON.stringify(content) };
				submissions.add(id);
				pending.add(id);
				store([...submissions]);
				return (accepted: boolean) => {
					pending.delete(id);
					if (!accepted) {
						submissions.delete(id);
						store([...submissions]);
					}
				};
			},
		};
	}
	return { open };
}
