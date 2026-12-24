/**
 * Builds the mobile app for Android (docs/agents/mobile.md): `pnpm mobile:android` makes a debug
 * build for an arm64 phone or emulator, and installs and opens it on the one that's connected, if
 * there is one.
 *
 * It wants Android Studio's SDK with an NDK (`ANDROID_HOME`, or where Android Studio puts it) and a
 * Java 17 (`JAVA_HOME`, or Android Studio's own).
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { mobileBackend } from "./mobile-routes.ts";

const root = join(import.meta.dirname, "..");
const tauri = join(root, "src-tauri");
const project = join(tauri, "gen/android");
const id = "nl.devign.fieldworks";

const backend = mobileBackend(process.env.MOBILE_BACKEND);

const sdk = process.env.ANDROID_HOME ?? join(homedir(), "Library/Android/sdk");
const ndks = join(sdk, "ndk");
const ndk =
	process.env.NDK_HOME ??
	(existsSync(ndks) ? readdirSync(ndks).sort().at(-1) : undefined)?.replace(/^/, `${ndks}/`);
if (!ndk) throw new Error("Install the Android SDK with an NDK (Android Studio, SDK Manager).");
const studioJava = "/Applications/Android Studio.app/Contents/jbr/Contents/Home";
const env = {
	...process.env,
	ANDROID_HOME: sdk,
	NDK_HOME: ndk,
	JAVA_HOME: process.env.JAVA_HOME ?? studioJava,
	// Tauri's `init` asks nothing of a CI, and so makes no project there.
	CI: undefined,
};
const run = (command: string, args: string[]) =>
	execFileSync(command, args, { cwd: root, stdio: "inherit", env });

if (!existsSync(project)) run("pnpm", ["tauri", "android", "init"]);
// The project starts with Tauri's icon.
cpSync(join(tauri, "icons/android"), join(project, "app/src/main/res"), { recursive: true });

// The camera reads a unit's code, and the session never goes into a backup or onto another phone.
const manifest = join(project, "app/src/main/AndroidManifest.xml");
const written = readFileSync(manifest, "utf8");
if (!written.includes("android.permission.CAMERA")) {
	writeFileSync(
		manifest,
		written
			.replace(
				'<uses-permission android:name="android.permission.INTERNET" />',
				`$&
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-feature android:name="android.hardware.camera" android:required="false" />`,
			)
			.replace("<application", '<application\n        android:allowBackup="false"'),
	);
}

run("pnpm", ["tauri", "android", "build", "--debug", "--apk", "--target", "aarch64"]);
const apk = join(project, "app/build/outputs/apk/universal/debug/app-universal-debug.apk");
console.log(`\n${apk}`);

const adb = join(sdk, "platform-tools/adb");
const devices = execFileSync(adb, ["devices"], { encoding: "utf8" })
	.split("\n")
	.filter((line) => line.endsWith("\tdevice"));
if (devices.length === 1) {
	const { hostname, port } = new URL(backend);
	// The phone's own localhost is this machine's.
	if (hostname === "localhost") run(adb, ["reverse", `tcp:${port}`, `tcp:${port}`]);
	run(adb, ["install", "-r", apk]);
	run(adb, ["shell", "am", "start", "-n", `${id}/.MainActivity`]);
}
