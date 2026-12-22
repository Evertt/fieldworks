/**
 * This worker's app and database (see `global-setup.ts`): files on other workers run at the same
 * time against their own.
 */
import { readFileSync, rmSync, writeFileSync } from "node:fs";

import { afterAll, beforeAll, expect, inject } from "vite-plus/test";

const lanes = inject("lanes");
export const lane = lanes[(Number(process.env.VITEST_POOL_ID ?? 1) - 1) % lanes.length];

export const baseURL = lane.baseURL;

/** The secret the lanes' servers sign their cookies with, to sign sessions' (`sessions.ts`). */
export const authSecret = inject("authSecret");

/** Beside the lane's database: the process and the test file that use it now. */
const inUse = `${lane.databaseURL.slice("file:".length)}.in-use`;
let claimed = false;

const isRunning = (pid: number) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
};

// Two files on one lane change each other's data and fail at random, so the second one fails at
// once and says why (Vitest gave ids out twice: docs/upstream-bugs/README.md, 17).
beforeAll(() => {
	const claim = `${process.pid} ${expect.getState().testPath}`;
	try {
		writeFileSync(inUse, claim, { flag: "wx" });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
		const [pid, file] = readFileSync(inUse, "utf8").split(/ (.*)/s);
		if (isRunning(Number(pid))) {
			throw new Error(
				`Lane ${process.env.VITEST_POOL_ID} is in use by ${file}: two files got the same VITEST_POOL_ID`,
				{ cause: error },
			);
		}
		// Left by a worker that crashed.
		writeFileSync(inUse, claim);
	}
	claimed = true;
});
afterAll(() => {
	if (claimed) rmSync(inUse, { force: true });
});
