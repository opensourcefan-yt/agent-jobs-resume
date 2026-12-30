const RELOAD_KEY = "agent4jobs:stale-chunk-reload";
const RELOAD_WINDOW_MS = 30_000;

/**
 * After a deploy, an already-open tab can ask for a lazy chunk from the previous build.
 * Vite reports that as `vite:preloadError`; one reload fetches the current build.
 * The timestamp guard stops a genuinely broken deploy from reload-looping.
 */
export function recoverFromStaleChunk(
	storage: Pick<Storage, "getItem" | "setItem"> = sessionStorage,
	reload: () => void = () => window.location.reload(),
	now: () => number = Date.now,
): boolean {
	try {
		const last = Number(storage.getItem(RELOAD_KEY) ?? 0);
		if (now() - last < RELOAD_WINDOW_MS) return false;
		storage.setItem(RELOAD_KEY, String(now()));
	} catch {
		// Storage can be unavailable (private mode); still try the one reload.
	}
	reload();
	return true;
}

export function installStaleChunkRecovery(): void {
	window.addEventListener("vite:preloadError", (event) => {
		event.preventDefault();
		recoverFromStaleChunk();
	});
}
