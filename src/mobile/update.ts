/** An app too old for the server (`#lib/mobile-app.ts`): nothing in it works until it's updated. */
import { brand } from "#lib/brand.ts";
import { m } from "#lib/paraglide/messages.js";

let shown = false;

export function askForUpdate() {
	if (shown) return;
	shown = true;
	startupNotice(
		m.common_app_outdated_title(),
		m.common_app_outdated_description({ app: brand.name }),
		m.common_app_outdated_retry(),
	);
}

/** Recovery when the application shell itself is unavailable. */
export function startupNotice(heading: string, detail: string, action: string) {
	const dialog = document.createElement("dialog");
	dialog.className =
		"fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none flex-col items-center justify-center gap-4 bg-background p-8 text-center text-foreground";
	const title = document.createElement("h1");
	title.className = "text-xl font-semibold";
	title.textContent = heading;
	const description = document.createElement("p");
	description.className = "text-muted-foreground";
	description.textContent = detail;
	const retry = document.createElement("button");
	retry.type = "button";
	retry.className = "min-h-12 rounded-xl bg-primary px-6 font-medium text-primary-foreground";
	retry.textContent = action;
	retry.addEventListener("click", () => location.reload());
	dialog.append(title, description, retry);
	// Not to be closed: the page under it can't load.
	dialog.addEventListener("cancel", (event) => event.preventDefault());
	document.body.append(dialog);
	dialog.showModal();
	return () => {
		dialog.close();
		dialog.remove();
	};
}
