/**
 * The automations module's rules: a tenant's own statuses, which say how an order stands beside its
 * lifecycle ("Waiting for parts"), and what happens by itself when an order gets a status or a day
 * comes (a mail, a status, an alert for the office).
 */
/** @labels statusTone */
export const statusTones = ["neutral", "info", "success", "warning", "danger"] as const;
/** @public Its labels are of this type. */
export type StatusTone = (typeof statusTones)[number];

/** What sets an automation off: a step of the order's lifecycle, an own status, or a day. */
export const triggers = ["order", "status", "date"] as const;

/** @labels dateField */
export const dateFields = ["scheduledFor", "createdAt", "completedAt"] as const;
/** @public Its labels are of this type. */
export type DateField = (typeof dateFields)[number];

/** @labels runState */
export const runStates = ["queued", "done", "failed", "stale"] as const;
/** @public Its labels are of this type. */
export type RunState = (typeof runStates)[number];

/** The most days before or after a date. */
export const MAX_DAYS = 365;

/** How many days back the daily run still catches up on, when it didn't run. */
export const CATCH_UP_DAYS = 3;
