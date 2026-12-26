/**
 * The server's files (`/photos/<id>`, `/invoices/<number>/pdf`, …: a path of one of the routes of
 * `files.json`), which need the session and so can't load from the bundle's origin: the `backend:`
 * scheme fetches them natively, with the session (`src-tauri/src/backend.rs`, which lets the same
 * routes through). An image that fails to load is loaded again through it, and a link
 * to a file opens over the page, as the app has no other tab to open it in.
 */
import { convertFileSrc, invoke } from "@tauri-apps/api/core";

import { m } from "#lib/paraglide/messages.js";

import routes from "./files.json" with { type: "json" };

/**
 * What a route's parameter may be: a record's number for `[number]`, which may have letters, else an
 * id (`is_file()` in `backend.rs` too).
 */
const pattern = (parameter: string) => (parameter === "[number]" ? "[A-Za-z0-9_-]+" : "[0-9]+");
const files = routes.map((route) => new RegExp(`^${route.replaceAll(/\[\w+\]/g, pattern)}$`));

/** Whether `path` is a file of the server's. */
export const isFile = (path: string) => files.some((file) => file.test(path));

/** The path of a file of the server's that `href` names, or null. */
function fileOf(href: string) {
	const url = new URL(href, location.href);
	return url.origin === location.origin && isFile(url.pathname) ? url.pathname : null;
}

/** `convertFileSrc()` encodes the whole path; the native side reads it as one. */
const nativeUrl = (path: string) => convertFileSrc(path, "backend");

/** Whether the file at `path` is a document, not a picture. */
const isDocument = (path: string) => !path.includes("/photos/");

/** Opens the file at `path`: a document in the phone's own viewer, if it has one for it. */
async function openFile(path: string) {
	const shown =
		isDocument(path) &&
		(await invoke<boolean>("preview_file", { path }).catch((error: unknown) => {
			console.error(error);
			return false;
		}));
	if (!shown) showInPage(path);
}

function showInPage(path: string) {
	const dialog = document.createElement("dialog");
	dialog.className =
		"fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none flex-col bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]";
	const close = document.createElement("button");
	close.type = "button";
	close.className = "min-h-11 self-end px-4 font-medium text-white outline-none";
	close.textContent = m.common_close();
	close.addEventListener("click", () => dialog.close());
	const file = document.createElement(isDocument(path) ? "iframe" : "img");
	file.src = nativeUrl(path);
	file.className = "min-h-0 w-full flex-1 object-contain";
	dialog.append(close, file);
	dialog.addEventListener("close", () => dialog.remove());
	document.body.append(dialog);
	dialog.showModal();
}

export function showFiles() {
	// An error on an image doesn't bubble, but is captured.
	addEventListener(
		"error",
		(event) => {
			const image = event.target;
			if (!(image instanceof HTMLImageElement)) return;
			const path = fileOf(image.src);
			if (path) image.src = nativeUrl(path);
		},
		true,
	);
	addEventListener(
		"click",
		(event) => {
			const link = event.target instanceof Element ? event.target.closest("a") : null;
			const path = link && fileOf(link.href);
			if (!path) return;
			event.preventDefault();
			void openFile(path);
		},
		true,
	);
}
