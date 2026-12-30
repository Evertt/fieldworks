import type { Session, User } from "better-auth";

import type { Brand } from "#lib/brand.ts";
import type { TableMemory } from "#lib/components/data-table/table-memory.remote.ts";
import type { ErrorKind } from "#lib/errors/classify.ts";
import type { Tenant } from "#lib/server/auth/index.ts";

// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	/** The commit the build was made from, for the wiki's links to the source (`vite.config.ts`). */
	const __WIKI_COMMIT__: string;
	/** The brand the build is for (`BRAND`, scripts/brand.ts); read it through `#lib/brand.ts`. */
	const __BRAND__: Brand;
	/** The origin of the server a mobile build's pages call (the brand's, or `MOBILE_BACKEND`), else null. */
	const __MOBILE_BACKEND__: string | null;

	namespace App {
		interface Locals {
			user?: User;
			session?: Session & { activeOrganizationId?: string | null };
			/** The organization the user works in; see `requireMember()`. */
			tenant?: Tenant;
			/** Set while a demo button signs in, which may use the demo password anywhere. */
			demoSignIn?: true;
		}

		interface Error {
			/**
			 * The error's id in the logs (`handleError` in both hooks), which the error pages show to
			 * quote. Optional only so that `error(404, message)` needs none: the hooks always set it.
			 */
			errorId?: string;
			/** What kind of error it was, when the browser's `handleError` saw it (`classify()`). */
			kind?: ErrorKind;
		}
		interface PageData {
			/** What's remembered of the page's data table, if it brings it back (`loadTableMemory`). */
			tableMemory?: Record<string, TableMemory | null>;
			/** Whose tables the page shows (organization and member), with `tableMemory`. */
			tableOwner?: string;
		}
		interface PageState {
			/** The dialog open in this history entry (`historyDialog()`), and what it's about. */
			dialog?: { key: string; value?: string };
			/** The steps of a form gone through to this history entry, the last one shown (`FormSteps`). */
			steps?: number[];
		}
		// interface Platform {}
	}
}

export {};
