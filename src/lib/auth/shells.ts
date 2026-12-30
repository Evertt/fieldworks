/**
 * The app's three shells, and which one a member works in: the office app, the engineer portal and
 * the customer portal. The one place that knows where a role lands (its shell's `home`) and which
 * pages are its shell's (`owns(routeId)`): the guard (`handleGuard` in `hooks.server.ts`), the
 * office shell's tenant query, the invitations, the demo's sign-in and the QR codes go by it. And
 * the one way to link to the login page and back (`loginUrl()`). Kept out of `$lib/server`, like
 * `roles.ts`, so client code can import it.
 */
import { isCustomerContact, isFieldEngineer } from "./roles.ts";

export type ShellName = "office" | "engineer" | "customer";

export interface Shell {
	name: ShellName;
	/** Where its members start, and where the guard sends them back to from a page not theirs. */
	home: string;
	/** Whether the page of `routeId` (SvelteKit's, `null` for a path no route has) is this shell's. */
	owns(routeId: string | null): boolean;
}

/** Portal pages and module routes share this prefix. The planner uses office permissions. */
export function portalOf(routeId: string | null | undefined) {
	if (routeId?.startsWith("/(mobile)/(engineer)/")) return "engineer";
	if (routeId?.startsWith("/(mobile)/(customer)/")) return "customer";
	return undefined;
}

/** The QR codes' links (`/q/<token>`), which lead an engineer or a customer's contact into theirs. */
const qrCode = (routeId: string | null) => routeId === "/q/[token]";

export const shells = {
	// Everything but the customer portal: an office member may open the engineer portal too (to see
	// what an engineer sees), and a path no route has is a 404 for them.
	office: { name: "office", home: "/", owns: (routeId) => portalOf(routeId) !== "customer" },
	engineer: {
		name: "engineer",
		home: "/my",
		owns: (routeId) => portalOf(routeId) === "engineer" || qrCode(routeId),
	},
	customer: {
		name: "customer",
		home: "/portal",
		owns: (routeId) => portalOf(routeId) === "customer" || qrCode(routeId),
	},
} as const satisfies Record<ShellName, Shell>;

/** Where the office's pages for a phone start (`(planner)`): what the mobile app opens for them. */
export const PLANNER_HOME = "/planner";

/**
 * The shell a member with these roles (in their current organization) works in: a field engineer
 * only in the engineer portal, a customer's contact only in the customer portal, anyone else (an
 * office role, also beside another, or no organization yet) in the office.
 */
export function shellOf(roles: readonly string[]): Shell {
	if (isFieldEngineer(roles)) return shells.engineer;
	if (isCustomerContact(roles)) return shells.customer;
	return shells.office;
}

/**
 * Whether `path` is under the home of the portal that someone who works in `shell` isn't let into:
 * the engineer's for a customer's contact, and the customer's for anyone else.
 */
export const isOtherPortal = (path: string, shell: Shell) =>
	[shells.engineer, shells.customer].some(
		({ name, home }) =>
			name !== shell.name &&
			!(shell.name === "office" && name === "engineer") &&
			new RegExp(`^${home}(?![^/?#])`).test(path),
	);

/** The login page, which leads back to `target` (a path, with its search) after signing in. */
export const loginUrl = (target?: string) =>
	!target || target === "/" ? "/login" : `/login?redirectTo=${encodeURIComponent(target)}`;
