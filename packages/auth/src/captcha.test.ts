import { describe, expect, it, vi } from "vite-plus/test";
vi.mock("@reactive-resume/env/server", () => ({ env: { APP_URL: "https://agent4jobs.example" } }));
const { isTurnstileEnabled, verifyTurnstileToken } = await import("./captcha");
describe("registration captcha", () => {
	it("is disabled without operator keys and does not block self-hosted signup", async () => {
		expect(isTurnstileEnabled()).toBe(false);
		await expect(verifyTurnstileToken(null)).resolves.toBe(true);
	});
});
