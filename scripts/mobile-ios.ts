/**
 * Builds the mobile app for iOS (docs/agents/mobile.md): `pnpm mobile:ios` for the simulator,
 * `pnpm mobile:ios --device` signed for the iPhone connected to this Mac, and installed on it, and
 * `pnpm mobile:ios --testflight` signed for App Store Connect, and uploaded to it. `--brand` and
 * `--server` choose the brand and the server (`mobile-brand.ts`).
 *
 * Tauri's own `ios build` can't do the second for a free team: Apple gives that a profile only for
 * a phone it knows, and Xcode registers one only when it builds for that very phone.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { brandOptions, ensureProject, mobileBuild, nativeIcons } from "./mobile-brand.ts";

const root = join(import.meta.dirname, "..");
const tauri = join(root, "src-tauri");
const project = join(tauri, "gen/apple");
// The Rust crate's name, which Tauri gives the project; nobody sees it on a phone.
const name = "fieldworks-mobile";

const { values } = parseArgs({
	options: {
		...brandOptions,
		device: { type: "boolean", default: false },
		testflight: { type: "boolean", default: false },
	},
});
if (values.device && values.testflight) throw new Error("Pass --device or --testflight, not both.");
const { brand, server, config, env: brandEnv } = mobileBuild(root, values);
console.log(`${brand.name} (${brand.identifier}), for ${server}`);

const run = (command: string, args: string[], cwd = root, env: NodeJS.ProcessEnv = {}) =>
	execFileSync(command, args, {
		cwd,
		stdio: "inherit",
		env: { ...process.env, ...brandEnv, ...env },
	});

const team = process.env.APPLE_DEVELOPMENT_TEAM;
if ((values.device || values.testflight) && !team) {
	throw new Error("Set APPLE_DEVELOPMENT_TEAM to your team's id (Xcode, Settings, Accounts).");
}
// Names Tauri reads as well, so Xcode signs with the same key.
const { APPLE_API_KEY: key, APPLE_API_ISSUER: issuer, APPLE_API_KEY_PATH: keyPath } = process.env;
if (values.testflight && !(key && issuer && keyPath)) {
	throw new Error(
		"Set APPLE_API_KEY, APPLE_API_ISSUER and APPLE_API_KEY_PATH (docs/agents/mobile.md).",
	);
}

const icons = nativeIcons(root, brand);
ensureProject(project, config, () =>
	run("pnpm", ["tauri", "ios", "init", "--config", config], root, { CI: undefined }),
);
// The project starts with Tauri's icon.
cpSync(join(icons, "ios"), join(project, "Assets.xcassets/AppIcon.appiconset"), {
	recursive: true,
});

allowPush(project);

if (values.device) installOnPhone(connectedPhone());
else if (values.testflight) uploadToTestFlight();
else {
	run("pnpm", ["tauri", "ios", "build", "--debug", "--target", "aarch64-sim", "--config", config]);
	const app = join(project, `build/arm64-sim/${brand.name}.app`);
	checkIdentity(app);
	console.log(`\n${app}`);
}

/** What the app may do on an iPhone besides the usual: get push notifications. XcodeGen empties it. */
function allowPush(folder: string) {
	cpSync(
		join(tauri, "Entitlements.ios.plist"),
		join(folder, `${name}_iOS/${name}_iOS.entitlements`),
	);
}

/** Builds a release for App Store Connect, has Apple check it, and uploads it. */
function uploadToTestFlight() {
	// Apple refuses a build number it has seen, so each build has the minute it was made in.
	const now = new Date().toISOString();
	const bundleVersion = `${now.slice(0, 10).replaceAll("-", "")}.${Number(now.slice(11, 16).replace(":", ""))}`;
	const versioned = JSON.stringify({ bundle: { iOS: { bundleVersion } } });
	run("pnpm", [
		"tauri",
		"ios",
		"build",
		"--export-method",
		"app-store-connect",
		"--config",
		config,
		"--config",
		versioned,
	]);
	checkIdentity(
		join(project, `build/${name}_iOS.xcarchive/Products/Applications/${brand.name}.app`),
	);
	const ipa = join(project, `build/arm64/${brand.name}.ipa`);
	for (const step of ["--validate-app", "--upload-package"]) {
		run("xcrun", ["altool", step, ipa, "--api-key", key!, "--api-issuer", issuer!]);
	}
	console.log(`\nUploaded build ${bundleVersion}. Apple takes some minutes to process it.`);
}

/** Stops before another brand's app is taken for this one's. */
function checkIdentity(app: string) {
	const built = execFileSync(
		"/usr/libexec/PlistBuddy",
		["-c", "Print CFBundleIdentifier", join(app, "Info.plist")],
		{ encoding: "utf8" },
	).trim();
	if (built !== brand.identifier) {
		throw new Error(`Built ${built} instead of ${brand.identifier}: remove ${project}.`);
	}
}

/** The id of the one iPhone or iPad connected to this Mac. */
function connectedPhone() {
	const report = join(tauri, "target/devices.json");
	mkdirSync(join(tauri, "target"), { recursive: true });
	execFileSync("xcrun", ["devicectl", "list", "devices", "--json-output", report]);
	const { result } = JSON.parse(readFileSync(report, "utf8")) as {
		result: {
			devices: {
				hardwareProperties: { udid: string; platform: string; reality: string };
				connectionProperties: { pairingState: string; transportType?: string };
			}[];
		};
	};
	const phones = result.devices.filter(
		({ hardwareProperties: { platform, reality }, connectionProperties }) =>
			platform === "iOS" &&
			reality === "physical" &&
			connectionProperties.pairingState === "paired" &&
			connectionProperties.transportType,
	);
	if (phones.length !== 1) {
		throw new Error(`Connect one unlocked iPhone to this Mac; it sees ${phones.length}.`);
	}
	return phones[0].hardwareProperties.udid;
}

/** Builds as Tauri does, but with Xcode aimed at `phone`, from a copy of the project. */
function installOnPhone(phone: string) {
	run("pnpm", ["run", "build:mobile"]);
	run(
		"cargo",
		[
			"build",
			"--lib",
			"--target",
			"aarch64-apple-ios",
			"--features",
			"tauri/custom-protocol",
			"--target-dir",
			join(tauri, "target"),
		],
		tauri,
		{ IPHONEOS_DEPLOYMENT_TARGET: "15.0" },
	);

	const copy = join(tauri, "target/iphone");
	rmSync(copy, { recursive: true, force: true });
	cpSync(project, copy, {
		recursive: true,
		filter: (path) => path !== join(project, "build"),
	});
	mkdirSync(join(copy, "Externals/arm64/debug"), { recursive: true });
	cpSync(
		join(tauri, "target/aarch64-apple-ios/debug/libfieldworks_mobile.a"),
		join(copy, "Externals/arm64/debug/libapp.a"),
	);
	// Without the step that has Tauri run cargo, and the Rust sources' folder, which isn't here.
	const spec = join(copy, "project.yml");
	const [kept] = readFileSync(spec, "utf8").split("    preBuildScripts:");
	writeFileSync(spec, kept.replace("fileGroups: [../../src]\n", ""));
	run("xcodegen", ["generate", "--quiet"], copy);
	allowPush(copy);
	run(
		"/usr/libexec/PlistBuddy",
		["-c", `Merge ${join(tauri, "Info.ios.plist")}`, `${name}_iOS/Info.plist`],
		copy,
	);

	const products = join(tauri, "target/iphone-build");
	run(
		"xcodebuild",
		[
			"-quiet",
			"-project",
			`${name}.xcodeproj`,
			"-scheme",
			`${name}_iOS`,
			"-configuration",
			"debug",
			"-destination",
			`id=${phone}`,
			"-derivedDataPath",
			products,
			"-allowProvisioningUpdates",
			"-allowProvisioningDeviceRegistration",
			`DEVELOPMENT_TEAM=${team}`,
			"CODE_SIGN_STYLE=Automatic",
			"CODE_SIGN_IDENTITY=Apple Development",
			"build",
		],
		copy,
	);
	const app = join(products, "Build/Products/debug-iphoneos", `${brand.name}.app`);
	checkIdentity(app);
	run("xcrun", ["devicectl", "device", "install", "app", "--device", phone, app]);
}
