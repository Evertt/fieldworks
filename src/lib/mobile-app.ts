/**
 * What the mobile app (docs/agents/mobile.md) and the server agree on. An installed app calls the
 * server with the remote functions of the day it was built, so the two can drift apart: each app
 * names its number, and the server refuses those it no longer answers, which then ask for an update.
 *
 * Raise `APP_API` with a change an installed app can't follow (a remote function the engineer portal
 * uses is moved, renamed or removed, takes other arguments or answers in another shape), and keep
 * the server answering both. Raise `OLDEST_APP_API` only once the new app is in everyone's store.
 */
// The pre-release build moved the portals together. Version 1 calls the old remote ids.
export const APP_API = 2;
export const OLDEST_APP_API = 2;

/** The request header with the app's number; a browser sends none. */
export const APP_API_HEADER = "x-app-api";

/** The refusal's status and its body's `code`. */
export const APP_OUTDATED_STATUS = 409;
export const APP_OUTDATED_CODE = "app-outdated";

/**
 * The response header that tells whose an answer is, which the app keeps to show without a
 * connection: another user's, or the same user's in another organization, never stand in for it.
 */
export const APP_SCOPE_HEADER = "x-app-scope";
