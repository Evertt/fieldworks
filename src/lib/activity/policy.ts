/**
 * What a logged action means to those who follow its record, declared once per action: the feeds'
 * batches and audiences (`#lib/server/changes.ts`, `#lib/server/live.ts`), the tab that tells its
 * components (`#lib/components/activity/change-feed.ts`) and the versions that edit forms check
 * (`#lib/server/activity/version.ts`) all read it here, and name no action themselves.
 *
 * An action without an entry is an ordinary change: told to everyone who may read the record, and
 * one that an open edit form was filled without.
 */
import type { ActivityAction } from "#lib/models.ts";
import { isOneOf } from "#lib/one-of.ts";

/** Who can be told of a change: the shells' audiences, and the system, which hears everything. */
type Hearer = "office" | "engineer" | "customer" | "system";

/**
 * What a record's changes are told apart by. In a burst the latest change of each stream is told, so
 * one never stands in for another's; therefore who hears of it belongs to the stream, not the action.
 */
const streams = {
	/** The record itself: everyone who may read it. */
	record: ["office", "engineer", "customer", "system"],
	/** The office's and the engineer's private conversation about it (an order's messages). */
	thread: ["office", "engineer", "system"],
} as const satisfies Record<string, readonly Hearer[]>;

export type ChangeStream = keyof typeof streams;
export const changeStreams = Object.keys(streams) as ChangeStream[];

/** Whether an audience that may read a record is told of the changes in `stream`. */
export const hearsStream = (audience: Hearer, stream: ChangeStream) =>
	isOneOf<Hearer>(streams[stream], audience);

interface ActionPolicy {
	stream: ChangeStream;
	/** Whether it changes what an edit form holds, so a form filled before it is outdated. */
	edits: boolean;
}

const ordinary: ActionPolicy = { stream: "record", edits: true };

/** The actions that aren't ordinary changes. */
const policies: Partial<Record<ActivityAction, ActionPolicy>> = {
	// No form shows an order's notes.
	note_added: { stream: "record", edits: false },
	field_message: { stream: "thread", edits: false },
	office_message: { stream: "thread", edits: false },
};

/** What `action` means to those who follow its record; none (a change of a type only) is ordinary. */
export const actionPolicy = (action: string | undefined): ActionPolicy =>
	(action !== undefined && Object.hasOwn(policies, action)
		? policies[action as ActivityAction]
		: undefined) ?? ordinary;

/** The actions that leave an open edit form as good as it was. */
export const actionsWithoutEdit = (Object.keys(policies) as ActivityAction[]).filter(
	(action) => !actionPolicy(action).edits,
);
