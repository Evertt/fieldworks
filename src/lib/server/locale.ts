import { getServerAsyncLocalStorage, type Locale } from "#lib/paraglide/runtime.js";

/** Runs `work` in `locale`, whatever the request's language: for what someone else reads. */
export function inLocale<T>(locale: Locale, work: () => T): T {
	const storage = getServerAsyncLocalStorage();
	if (!storage) return work();
	return storage.run({ ...storage.getStore(), locale }, work);
}
