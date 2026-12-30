import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-svelte";

import Harness from "./suggested-finding.test-harness.svelte";

const { answer, remarkOn } = vi.hoisted(() => ({ answer: vi.fn(), remarkOn: vi.fn() }));
vi.mock("#lib/auth/session.remote.ts", () => ({ getTenantModules: () => [] }));
vi.mock("#modules/checklists/portal/field-checklists.remote.ts", () => ({
	answer,
	remarkOn,
	complete: vi.fn(),
	remarkForCustomer: vi.fn(),
}));

test("the engineer rejects the point and confirms the matching finding before its remark can be saved", async () => {
	const saved = Promise.withResolvers<void>();
	answer.mockReturnValueOnce(saved.promise);
	render(Harness);
	const reject = page.getByRole("button", { name: "Reject" });
	const reason = page.getByRole("button", {
		name: "Save as reason for rejection — Worn seal",
		exact: true,
	});
	await expect.element(reject).toBeVisible();
	await expect.element(reason).not.toBeInTheDocument();
	expect(answer).not.toHaveBeenCalled();
	await reject.click();
	await expect.element(reason).not.toBeInTheDocument();
	saved.resolve();
	await expect.element(reason).toBeVisible();
	await expect.element(page.getByText(/the seal is worn/i)).not.toBeInTheDocument();
	await expect.element(page.getByText(/Loose bolt|Unsure/)).not.toBeInTheDocument();
	expect(remarkOn).not.toHaveBeenCalled();
	await reason.click();
	await expect.element(reason).not.toBeInTheDocument();
	expect(answer).toHaveBeenCalledExactlyOnceWith({ id: 42, result: "nok" });
	expect(remarkOn).toHaveBeenCalledExactlyOnceWith({ id: 42, remark: "Worn seal" });
});
