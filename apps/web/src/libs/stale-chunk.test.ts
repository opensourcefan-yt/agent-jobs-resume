import { expect, it, vi } from "vite-plus/test";
import { recoverFromStaleChunk } from "./stale-chunk";

it("reloads once for a stale chunk, then refuses to loop", () => {
	const values = new Map<string, string>();
	const storage = {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => void values.set(key, value),
	};
	const reload = vi.fn();

	expect(recoverFromStaleChunk(storage, reload, () => 100_000)).toBe(true);
	expect(recoverFromStaleChunk(storage, reload, () => 110_000)).toBe(false);
	expect(recoverFromStaleChunk(storage, reload, () => 200_000)).toBe(true);
	expect(reload).toHaveBeenCalledTimes(2);
});
