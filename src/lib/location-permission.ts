type Access = "precise" | "approximate" | "denied";
let pending: Promise<Access> | undefined;

/** Android has one permission callback. Share the question, never a reading.
 * Web and iOS ask directly in the initiating gesture. */
export function locationPermission() {
	if (!__MOBILE_BACKEND__ || document.documentElement.dataset.app !== "android") return;
	return (pending ??= import("@tauri-apps/api/core")
		.then(({ invoke }) => invoke<Access>("location_permission"))
		.finally(() => {
			pending = undefined;
		}));
}
