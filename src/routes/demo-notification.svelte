<!--
	@component
	"Show a demo notification" in the mobile app's header menu, under the demo's "View as" and, like
	it, only where `getViewAs()` answers: the phone shows one by itself a few seconds later
	(`src-tauri/src/demo.rs`), about an open order, which tapping it opens. iPhones only.
-->
<script lang="ts" module>
	import { goto } from "$app/navigation";
	import { listen } from "@tauri-apps/api/event";

	import { brand } from "#lib/brand.ts";

	/** Where the last one leads. The menu is gone by the time it's tapped, so not in the component. */
	let page: string | undefined;
	let listening: Promise<unknown> | undefined;

	const followTaps = () =>
		(listening ??= listen("demo-notification", () => {
			if (page) void goto(page);
		}));
</script>

<script lang="ts">
	import { resolve } from "$app/paths";
	import BellRingIcon from "@lucide/svelte/icons/bell-ring";
	import { invoke } from "@tauri-apps/api/core";
	import { toast } from "svelte-sonner";

	import { ran } from "#lib/components/form/submitted.ts";
	import { formatNumber } from "#lib/i18n/index.ts";

	import { getDemoNotification } from "./demo.remote.ts";

	/** Long enough to lock the phone or go to its Home Screen. */
	const seconds = 8;
	const isIos = /iPhone|iPad|Macintosh/.test(navigator.userAgent);

	const show = () =>
		ran(async () => {
			const about = await getDemoNotification();
			if (!about) {
				toast.info(m.auth_demo_notification_none());
				return;
			}
			const { title, body, number, forEngineer } = about;
			page = forEngineer
				? resolve("/(mobile)/(engineer)/my/[number]", { number })
				: resolve("/(mobile)/(planner)/planner/[number]", { number });
			await followTaps();
			if (await invoke<boolean>("show_demo_notification", { title, body, seconds })) {
				toast.info(m.auth_demo_notification_coming({ count: formatNumber(seconds) }));
			} else toast.error(m.auth_demo_notification_refused({ app: brand.name }));
		});
</script>

{#if isIos}
	<DropdownMenu.Item onSelect={() => void show()}>
		<BellRingIcon />
		{m.auth_demo_notification()}
	</DropdownMenu.Item>
{/if}
