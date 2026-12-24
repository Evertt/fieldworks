import { expect, test } from "vite-plus/test";

import { DEMO_PASSWORD } from "#lib/server/db/demo.ts";

import { baseURL, hydrated, useApp, users } from "./app.ts";
import { linkInMail, sentMail } from "./mail.ts";

const app = useApp({ user: null });

test("a forgotten password is replaced by the mailed link, and changed on the account page", async () => {
	const { page } = app;
	await app.go("/login");
	await page.getByRole("link", { name: "Forgot your password?" }).click();
	// Not before: the sign-in page has an "Email" too.
	await page.waitForURL(`${baseURL}/password`);
	await page.getByLabel("Email").fill(users.planner);
	await page.getByRole("button", { name: "Mail me a link" }).click();
	await page.getByText("Check your mail").waitFor();
	// The answer doesn't wait for the mail, which would tell whether the address has an account.
	await expect.poll(() => sentMail(users.planner).length).toBeGreaterThan(0);

	await page.goto(linkInMail(users.planner).replace(/^https?:\/\/[^/]+/, baseURL));
	await hydrated(page);
	await page.getByLabel("New password").fill("a brand new one");
	await page.getByLabel("Repeat the password").fill("a brand new one");
	await page.getByRole("button", { name: "Save password" }).click();
	await page.getByText("Your password is changed").waitFor();

	await page.getByRole("link", { name: "To sign in" }).click();
	await page.getByLabel("Email").fill(users.planner);
	await page.getByLabel("Password").fill("a brand new one");
	await page.getByRole("button", { name: "Sign in" }).click();
	await page.waitForURL(`${baseURL}/`);

	await app.go("/account");
	await page.getByLabel("Current password").fill("not this");
	await page.getByLabel("New password").fill(DEMO_PASSWORD);
	await page.getByLabel("Repeat the password").fill(DEMO_PASSWORD);
	await page.getByRole("button", { name: "Save password" }).click();
	await page.getByText("That's not your current password.").waitFor();
	await page.getByLabel("Current password").fill("a brand new one");
	await page.getByLabel("New password").fill(DEMO_PASSWORD);
	await page.getByLabel("Repeat the password").fill(DEMO_PASSWORD);
	await page.getByRole("button", { name: "Save password" }).click();
	await page.getByText("Password changed", { exact: true }).waitFor();
	// Still signed in here.
	await app.go("/orders");
	expect(app.path()).toBe("/orders");
});
