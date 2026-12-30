import { defineEnvVars } from "@sveltejs/kit/env";

const tenantIds = (value: string | undefined) =>
	(value ?? "")
		.split(",")
		.map((id) => id.trim())
		.filter(Boolean);

export const variables = defineEnvVars({
	DATABASE_URL: {
		description:
			"The database: a local file (`file:local.db`) or a Turso database (`libsql://<name>.turso.io`). Not on Cloudflare, where the database is the app's Durable Object's (`cloudflare/entry.ts`).",
		schema: (value) => value || undefined,
	},
	DATABASE_AUTH_TOKEN: {
		description: "Optional. The access token of a Turso database; a local file needs none.",
		schema: (value) => value || undefined,
	},
	ORIGIN: {
		description: "The app origin (base URL), e.g. `http://localhost:5173`.",
		schema: (value) => value || undefined,
	},
	BETTER_AUTH_SECRET: {
		description:
			"Secret used to sign tokens. For production use 32 characters generated with high entropy. See [Better Auth installation](https://www.better-auth.com/docs/installation).",
	},
	SMTP_URL: {
		description:
			"Optional. Where to send mail, e.g. `smtp://user:password@smtp.example.com:587` (STARTTLS; on Cloudflare only that works, not `smtps://` on port 465). Without it, mail (such as invitations) is logged to the server console.",
		schema: (value) => value || undefined,
	},
	MAIL_FROM: {
		description: "Optional. Mail sender. Defaults to the brand's name and address.",
		schema: (value) => value || undefined,
	},
	MAIL_REDIRECT_TO: {
		description:
			"Optional, for staging. Every mail goes to this address instead of to whom it's for, whose address the subject then names: a deployment with real customers' data can't mail them.",
		schema: (value) => value || undefined,
	},
	MAIL_OUTBOX: {
		description:
			"Optional, for tests. A file that mail is appended to (one JSON object per line) instead of being sent or logged.",
		schema: (value) => value || undefined,
	},
	PUSH_KEYS: {
		description:
			"Optional. The key pair that signs push messages (`node scripts/push-keys.ts` makes one; keep it, as another pair ends every subscription). Without it, nobody can turn on notifications on their phone or computer.",
		schema: (value) => value || undefined,
	},
	APPLE_PUSH_KEY: {
		description:
			"Optional. The key of the brand's Apple team that sends push messages to its iPhone app (`node scripts/apple-push-key.ts` makes the value of the file Apple gives). Without it, nobody can turn on notifications in the app.",
		schema: (value) => value || undefined,
	},
	OPS_TOKEN: {
		description:
			"Optional. The operations token a cron sends (`Authorization: Bearer <token>`) to start the daily jobs at `/_ops/daily` and the simulations' tick at `/_ops/tick` (on Cloudflare the Cron Trigger, `cloudflare/entry.ts`); on Cloudflare it also guards `/_ops/import`. Without it, nothing can start them.",
		schema: (value) => value || undefined,
	},
	DEMO_SIGN_IN: {
		description:
			"Optional, for local development and staging only, never in production. `true` shows the login page's demo buttons, which sign in as SHLTR's demo users without a password, and the user menus' 'View as' in SHLTR, which switches between them (`src/routes/demo.remote.ts`); anything else, or unset, hides them and refuses their sign-in.",
		schema: (value) => value === "true",
	},
	REFUSE_DEMO_PASSWORD: {
		description:
			"Optional, for staging. `true` refuses the demo users' password, which the README publishes, on the login page: for a deployment with real customers' data next to the demo's. The demo buttons (`DEMO_SIGN_IN`) keep working; another demo user needs a new password first (Forgot your password).",
		schema: (value) => value === "true",
	},
	BUG_REPORT_EMAIL: {
		description:
			"Optional. Who gets an email for each bug report a user records (the record button in the headers), with a link to its replay page. Without it, the mail is logged to the server console instead.",
		schema: (value) => value || undefined,
	},
	DEVELOPER_EMAILS: {
		description:
			"Optional. The developers, by their accounts' email addresses, comma-separated: only they may open customer service's pages (`/ops`), which are a 404 for everyone else. There they read the bug reports, and see, restore and delete for good the deleted records of every organization. Without it, no one may.",
		schema: (value) =>
			(value ?? "")
				.split(",")
				.map((email) => email.trim().toLowerCase())
				.filter(Boolean),
	},
	BUG_REPORTS_DIR: {
		description:
			"Optional, not on Cloudflare (whose bug reports go to the `BUG_REPORTS` R2 bucket). The folder the recorded bug reports are stored in; `.bug-reports` by default.",
		schema: (value) => value || ".bug-reports",
	},
	PHOTOS_DIR: {
		description:
			"Optional, not on Cloudflare (whose photos go to the `PHOTOS` R2 bucket). The folder the orders' photos (customers' reports, engineers on site, the office) and the units' documents are stored in; `.photos` by default.",
		schema: (value) => value || ".photos",
	},
	MAP_STYLE_URL: {
		description:
			"Optional. The background of the Map module: the URL of a MapLibre style, in which `{theme}` becomes `positron` in light mode and `dark` in dark mode. OpenFreeMap's by default (OpenStreetMap's data, no key): the browser asks it for the pieces of map in view, never for an address or a name. `none` draws no background.",
		schema: (value) =>
			value === "none" ? undefined : value || "https://tiles.openfreemap.org/styles/{theme}",
	},
	TIMING_LOGS: {
		description:
			"Optional. `1` logs a `timing` line per request (its time, transactions and statements) and per live query when it closes, as JSON (`src/lib/server/logs/timing.ts`). On in staging (`wrangler.jsonc`), off unless set.",
		schema: (value) => value === "1",
	},
	WORK_REPORT_PILOT_API_KEY: {
		description:
			"Optional. Anthropic key for field suggestions using explanations, language and shortlisted equipment and materials. Requires WORK_REPORT_PILOT_SLUGS.",
		schema: (value) => value?.trim() || undefined,
	},
	WORK_REPORT_PILOT_SLUGS: {
		description:
			"Optional. Comma-separated organization slugs approved for the full Haiku field workflow. All assigned engineers in each listed tenant. Empty disables the pilot.",
		schema: tenantIds,
	},
	WORK_DRAFT_TENANTS: {
		description:
			"Optional. Comma-separated organization IDs allowed to test work drafts with synthetic data. Off by default. A provider must also be registered.",
		schema: tenantIds,
	},
	WORK_DRAFT_HAIKU_DEMO: {
		description:
			"Optional. Set to true only for the local SHLTR demo with fictional visits. Requires DEMO_SIGN_IN, org-shltr in WORK_DRAFT_TENANTS, a local database, localhost origin and ANTHROPIC_API_KEY. Each request can spend Anthropic credits.",
		schema: (value) => value === "true",
	},
	VALHALLA_URL: {
		description:
			"Optional. Full route URL for a private Valhalla instance. Only approved business pins for organizations in VALHALLA_TENANTS are sent.",
		schema: (value) => value || undefined,
	},
	VALHALLA_TENANTS: {
		description: "Optional. Organization IDs allowed to request road estimates, comma-separated.",
		schema: tenantIds,
	},
	TRAVEL_HISTORY_TENANTS: {
		description:
			"Optional. Organization IDs allowed to collect and suggest manual business distances for 90 days, comma-separated.",
		schema: tenantIds,
	},
	ANTHROPIC_API_KEY: {
		description:
			"Optional. The Claude API key of the dispatch assistant, which judges a reported breakdown's urgency and writes its reason and the engineer's briefing (`src/lib/orders/server/triage.ts`). Without it, keyword rules judge the urgency alone.",
		schema: (value) => value || undefined,
	},
	DEV_REMOTE_DELAY_MS: {
		description:
			"Optional, in development only. Milliseconds to hold up each remote function call, to try navigations under a slow server.",
		schema: (value) => (value ? Number(value) : undefined),
	},
});
