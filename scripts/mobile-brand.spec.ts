import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

import { ensureProject, mobileBuild } from "./mobile-brand.ts";

const root = join(import.meta.dirname, "..");
const build = (options: { brand: string; server?: string }, environment = {}) =>
	mobileBuild(root, options, environment);

test("gives Tauri the brand's name and identifier, and keeps the rest of the window", () => {
	const config = JSON.parse(build({ brand: "acme" }).config);
	expect(config).toMatchObject({
		productName: "Acme Service",
		identifier: "com.example.acme.service",
	});
	expect(config.app.windows).toEqual([
		expect.objectContaining({ title: "Acme Service", allowLinkPreview: false }),
	]);
});

test("a brand's own Info.ios.plist goes along, and never another brand's", () => {
	const iOS = (brand: string) => JSON.parse(build({ brand }).config).bundle.iOS;
	expect(iOS("fieldworks")).toEqual({ infoPlist: join(root, "brands/fieldworks/Info.ios.plist") });
	expect(iOS("acme")).toEqual({});
});

test("builds for the brand's own server, or the one asked for", () => {
	expect(build({ brand: "acme" }).env).toMatchObject({
		BRAND: "acme",
		MOBILE_BACKEND: "https://service.acme.example",
	});
	const local = build({ brand: "acme", server: "http://localhost:4311" });
	expect(local.env.MOBILE_BACKEND).toBe("http://localhost:4311");
	expect(() => build({ brand: "acme", server: "http://acme.example" })).toThrow("use https");
});

test("a leftover MOBILE_BACKEND can't pass unnoticed", () => {
	const environment = { MOBILE_BACKEND: "https://elsewhere.example" };
	expect(() => build({ brand: "acme" }, environment)).toThrow("pass --server");
});

let folder: string;
beforeEach(() => void (folder = join(mkdtempSync(join(tmpdir(), "project-")), "apple")));
afterEach(() => rmSync(join(folder, ".."), { recursive: true }));

test("a project is made once per brand, and anew for another", () => {
	const init = vi.fn(() => void mkdirSync(folder, { recursive: true }));

	// One from before projects had a brand.
	mkdirSync(folder);
	writeFileSync(join(folder, "old"), "");
	ensureProject(folder, "fieldworks", init);
	expect(existsSync(join(folder, "old"))).toBe(false);
	ensureProject(folder, "fieldworks", init);
	expect(init).toHaveBeenCalledTimes(1);

	ensureProject(folder, "acme", init);
	ensureProject(folder, "fieldworks", init);
	expect(init).toHaveBeenCalledTimes(3);
});

test("a project that was only half made is made again", () => {
	const fail = () => {
		mkdirSync(folder, { recursive: true });
		throw new Error("no Xcode");
	};
	expect(() => ensureProject(folder, "acme", fail)).toThrow("no Xcode");
	const init = vi.fn(() => void mkdirSync(folder, { recursive: true }));
	ensureProject(folder, "acme", init);
	expect(init).toHaveBeenCalledOnce();
});
