/**
 * Opens the page of a tapped notification (`src-tauri/src/notifications.rs`): the one that started the
 * app, and those tapped later.
 */
import { goto } from "$app/navigation";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

async function open() {
	const path = await invoke<string | null>("opened_notification");
	if (path) await goto(path);
}

export async function openNotifications() {
	await listen("notification-opened", () => void open());
	await open();
}
