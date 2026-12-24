import { expect, test } from "vite-plus/test";

import { useApp, users, rows, value, organizations } from "#e2e/app.ts";

import { dayKey, seconds } from "./helpers.ts";
const app = useApp();
test("put a later appointment first and see it as the engineer", async () => {
	const { page } = app;
	const worker = await value<number>(
		"select e.id from engineer e join user u on e.user_id=u.id where e.organization_id=? and u.email=?",
		[organizations.north.id, users.engineer],
	);
	const jobs = await rows<{ id: number; number: string }>(
		'select id,number from "order" where organization_id=? and engineer_id=? and status=? order by id limit 2',
		[organizations.north.id, worker, "scheduled"],
	);
	const now = new Date();
	now.setHours(8, 0, 0, 0);
	for (const [i, job] of jobs.entries())
		await rows('update "order" set scheduled_for=? where id=?', [seconds(now) + i * 3600, job.id]);
	await app.go("/schedule?day=" + dayKey(now));
	const cell = page
		.getByRole("group")
		.filter({ has: page.locator('[data-order="' + jobs[0].number + '"]') })
		.filter({ has: page.locator('[data-order="' + jobs[1].number + '"]') })
		.last();
	await cell.getByRole("button", { name: "Stop order", exact: true }).click();
	const dialog = page.getByRole("dialog");
	const up = dialog.getByRole("button", { name: "Move " + jobs[1].number + " earlier" });
	for (let i = 0; i < 100 && (await up.isEnabled()); i++) await up.click();
	await app.submit(dialog.getByRole("button", { name: "Save", exact: true }));
	expect(
		await value("select position from schedule_stop where engineer_id=? and order_id=?", [
			worker,
			jobs[1].id,
		]),
	).toBe(1);
	await app.signIn(users.engineer);
	await app.go("/my");
	await page
		.getByText(/^Stop 1 · /)
		.first()
		.waitFor();
	expect(
		await page.getByRole("link").filter({ hasText: "Stop 1 · " }).first().innerText(),
	).toContain(jobs[1].number);
});
