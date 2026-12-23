/**
 * The cookies the app's own scripts write (the language, the time zone), which a webview doesn't
 * keep for a page of the app's own scheme: `document.cookie` is kept in local storage instead, and
 * each request to the server names them (`transport.ts`). The server's cookies, the session's among
 * them, never come here: the native side keeps those (`src-tauri/src/backend.rs`).
 */
import { runtimeTimeZone } from "#lib/dates.ts";
import { TIME_ZONE_COOKIE } from "#lib/time-zone.ts";

const storageKey = "cookies";

function read(): Record<string, string> {
	try {
		return JSON.parse(localStorage.getItem(storageKey) ?? "{}") as Record<string, string>;
	} catch {
		return {};
	}
}

/** Keeps one `name=value; attributes` as a browser does, or forgets it with `max-age=0`. */
function write(cookie: string) {
	const [pair, ...attributes] = cookie.split(";");
	const at = pair.indexOf("=");
	if (at < 1) return;
	const cookies = read();
	const name = pair.slice(0, at).trim();
	if (attributes.some((attribute) => /^\s*max-age\s*=\s*(0|-\d+)\s*$/i.test(attribute))) {
		delete cookies[name];
	} else {
		cookies[name] = pair.slice(at + 1).trim();
	}
	localStorage.setItem(storageKey, JSON.stringify(cookies));
}

/** The cookies the scripts wrote, as a request sends them. */
export const scriptCookies = () => Object.entries(read());

/** Puts local storage behind `document.cookie`, and tells the server the phone's time zone. */
export function keepCookies() {
	Object.defineProperty(document, "cookie", {
		configurable: true,
		get: () =>
			scriptCookies()
				.map(([name, value]) => `${name}=${value}`)
				.join("; "),
		set: write,
	});
	write(`${TIME_ZONE_COOKIE}=${encodeURIComponent(runtimeTimeZone)}`);
	// Nothing was rendered in another zone, so `keepTimeZone()` has nothing to reload.
	document.documentElement.dataset.timeZone = runtimeTimeZone;
}
