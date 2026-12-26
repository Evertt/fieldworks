/**
 * Push messages in a real browser: turned on and off on the account page, and shown by the service
 * worker. What they say, and who gets them, is the server spec's
 * (`src/tests/unit/lib/server/push/`). The browser's subscription is made up: a real one needs
 * Google's push service, and the message is handed to the worker as the browser would.
 */
import { afterAll, beforeAll, expect, test } from "vite-plus/test";

import { mobileViewport, rows, useApp, users } from "./app.ts";

const app = useApp({
	user: users.engineer,
	channel: "chromium",
	serviceWorkers: "allow",
	viewport: mobileViewport,
});
const endpoint = "https://web.push.apple.com/e2e";
const kept = () => rows("select endpoint from push_subscription where endpoint = ?", [endpoint]);

beforeAll(async () => {
	const context = app.page.context();
	await context.grantPermissions(["notifications"]);
	await context.addInitScript((address) => {
		const key = "test:subscribed";
		const subscription = {
			endpoint: address,
			toJSON: () => ({
				endpoint: address,
				keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) },
			}),
			unsubscribe: async () => {
				localStorage.removeItem(key);
				return true;
			},
		};
		Notification.requestPermission = async () => "granted";
		Object.assign(PushManager.prototype, {
			getSubscription: async () => (localStorage.getItem(key) ? subscription : null),
			subscribe: async () => {
				localStorage.setItem(key, "yes");
				return subscription;
			},
		});
	}, endpoint);
});

afterAll(async () => {
	await rows("delete from push_subscription where endpoint = ?", [endpoint]);
});

test("they're off until someone turns them on, and stay on", async () => {
	await app.go("/account");
	const toggle = app.page.getByRole("switch", { name: "Show notifications" });
	await app.page.locator('[data-push="off"]').waitFor();
	expect(await kept()).toHaveLength(0);

	await toggle.click();
	await app.page.locator('[data-push="on"]').waitFor();
	expect(await kept()).toHaveLength(1);

	await app.go("/account");
	await app.page.locator('[data-push="on"]').waitFor();
});

test("the service worker shows a message", async () => {
	const { page } = app;
	const origin = new URL(page.url()).origin;
	const devtools = await page.context().newCDPSession(page);
	const registration = new Promise<string>((resolve) => {
		devtools.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
			if (registrations[0]) resolve(registrations[0].registrationId);
		});
	});
	await devtools.send("ServiceWorker.enable");
	const notification = {
		title: "Assigned to you",
		body: "Marloes updated order ORD-1",
		navigate: `${origin}/my`,
		tag: "notification-1",
		lang: "en",
	};
	await devtools.send("ServiceWorker.deliverPushMessage", {
		// (Without the slash it reaches no worker, and says nothing.)
		origin: `${origin}/`,
		registrationId: await registration,
		data: JSON.stringify({ web_push: 8030, notification }),
	});
	await expect
		.poll(() =>
			page.evaluate(async () => {
				const { getNotifications } = await navigator.serviceWorker.ready.then((ready) => ({
					getNotifications: () => ready.getNotifications(),
				}));
				return (await getNotifications()).map(({ title, body, data }) => ({ title, body, data }));
			}),
		)
		.toEqual([
			{ title: notification.title, body: notification.body, data: { navigate: `${origin}/my` } },
		]);
	await devtools.detach();
});

test("turning them off forgets the browser", async () => {
	await app.page.getByRole("switch", { name: "Show notifications" }).click();
	await app.page.locator('[data-push="off"]').waitFor();
	expect(await kept()).toHaveLength(0);
});
