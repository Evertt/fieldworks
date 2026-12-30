/**
 * Builds the mobile app for Android (docs/agents/mobile.md): `pnpm mobile:android` makes a debug
 * build for an arm64 phone or emulator, and installs and opens it on the one that's connected, if
 * there is one. `--brand` and `--server` choose the brand and the server (`mobile-brand.ts`).
 *
 * It wants Android Studio's SDK with an NDK (`ANDROID_HOME`, or where Android Studio puts it) and a
 * Java 17 (`JAVA_HOME`, or Android Studio's own).
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { brandOptions, ensureProject, mobileBuild, nativeIcons } from "./mobile-brand.ts";

const root = join(import.meta.dirname, "..");
const tauri = join(root, "src-tauri");
const project = join(tauri, "gen/android");

const { values } = parseArgs({ options: brandOptions });
const { brand, server, config, env: brandEnv } = mobileBuild(root, values);
console.log(`${brand.name} (${brand.identifier}), for ${server}`);

const sdk = process.env.ANDROID_HOME ?? join(homedir(), "Library/Android/sdk");
const ndks = join(sdk, "ndk");
const ndk =
	process.env.NDK_HOME ??
	(existsSync(ndks) ? readdirSync(ndks).sort().at(-1) : undefined)?.replace(/^/, `${ndks}/`);
if (!ndk) throw new Error("Install the Android SDK with an NDK (Android Studio, SDK Manager).");
const studioJava = "/Applications/Android Studio.app/Contents/jbr/Contents/Home";
const env = {
	...process.env,
	...brandEnv,
	ANDROID_HOME: sdk,
	NDK_HOME: ndk,
	JAVA_HOME: process.env.JAVA_HOME ?? studioJava,
	// Tauri's `init` asks nothing of a CI, and so makes no project there.
	CI: undefined,
};
const run = (command: string, args: string[]) =>
	execFileSync(command, args, { cwd: root, stdio: "inherit", env });

const icons = nativeIcons(root, brand);
ensureProject(project, config, () => run("pnpm", ["tauri", "android", "init", "--config", config]));
// The project starts with Tauri's icon.
const resources = join(project, "app/src/main/res");
cpSync(join(icons, "android"), resources, { recursive: true });
// Android shows the middle two thirds of an icon, so the whole drawing goes there. Behind it, for when
// the launcher shifts the two, is the drawing again.
writeFileSync(
	join(resources, "mipmap-anydpi-v26/ic_launcher.xml"),
	`<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <foreground>
    <inset android:drawable="@mipmap/ic_launcher_foreground" android:inset="16.67%" />
  </foreground>
  <background android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`,
);
// Its package is its own (`location.rs`), whatever the brand's identifier.
cpSync(
	join(tauri, "src/LocationPermission.kt"),
	join(project, "app/src/main/java/nl/devign/fieldworks/LocationPermission.kt"),
);

// The camera reads a unit's code, an engineer may show the office where they are, and the session
// never goes into a backup or onto another phone.
const manifest = join(project, "app/src/main/AndroidManifest.xml");
const internet = '<uses-permission android:name="android.permission.INTERNET" />';
const wanted = [
	'<uses-permission android:name="android.permission.CAMERA" />',
	'<uses-feature android:name="android.hardware.camera" android:required="false" />',
	'<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
	'<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
];
const written = readFileSync(manifest, "utf8");
// A project made by an earlier version of this script has some of them.
const missing = wanted.filter((line) => !written.includes(line));
let changed = written.replace(internet, [internet, ...missing].join("\n    "));
if (!changed.includes("android:allowBackup"))
	changed = changed.replace("<application", '<application\n        android:allowBackup="false"');
if (changed !== written) writeFileSync(manifest, changed);

run("pnpm", [
	"tauri",
	"android",
	"build",
	"--debug",
	"--apk",
	"--target",
	"aarch64",
	"--config",
	config,
]);
const outputs = join(project, "app/build/outputs/apk/universal/debug");
const { applicationId } = JSON.parse(
	readFileSync(join(outputs, "output-metadata.json"), "utf8"),
) as { applicationId: string };
if (applicationId !== brand.identifier) {
	throw new Error(`Built ${applicationId} instead of ${brand.identifier}: remove ${project}.`);
}
const apk = join(outputs, "app-universal-debug.apk");
console.log(`\n${apk}`);

const adb = join(sdk, "platform-tools/adb");
const devices = execFileSync(adb, ["devices"], { encoding: "utf8" })
	.split("\n")
	.filter((line) => line.endsWith("\tdevice"));
if (devices.length === 1) {
	const { hostname, port } = new URL(server);
	// The phone's own localhost is this machine's.
	if (hostname === "localhost") run(adb, ["reverse", `tcp:${port}`, `tcp:${port}`]);
	run(adb, ["install", "-r", apk]);
	run(adb, ["shell", "am", "start", "-n", `${brand.identifier}/.MainActivity`]);
}
