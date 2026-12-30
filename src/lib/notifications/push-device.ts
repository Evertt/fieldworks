/** What gets push messages: this browser (`push-browser.ts`) or the installed app (`push-app.ts`). */
export interface PushDevice {
	/**
	 * What the user or the device says of them:
	 * - `install`: an iPhone or iPad has them only for a site on its Home Screen, opened from there.
	 * - `blocked`: the user refused them, which only the browser's or the phone's settings undo.
	 */
	permission(): Promise<"unsupported" | "install" | "blocked" | "undecided" | "allowed">;
	/** Asks the user for permission, and answers whether they gave it. */
	ask(): Promise<boolean>;
	/** Whether the server sends this kind any. */
	served(settings: PushSettings): boolean;
	/** Where they're sent now, if they are. */
	address(): Promise<string | undefined>;
	/** Has them sent here from now on, and answers where. */
	subscribe(settings: PushSettings): Promise<{
		endpoint: string;
		/** What a browser's messages are encrypted with. */
		keys?: { p256dh: string; auth: string };
	}>;
	/** Has them sent here no longer. */
	unsubscribe(): Promise<void>;
}

/** What the server answers (`getPushSettings()`); one older than the app says nothing of `apps`. */
export interface PushSettings {
	publicKey: string | null;
	apps?: boolean;
	userId: string;
}
