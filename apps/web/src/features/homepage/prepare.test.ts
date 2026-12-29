import { describe, expect, it } from "vite-plus/test";
import { pickSpeechVoice } from "./prepare";

const voice = (lang: string, localService = true, isDefault = false) =>
	({ lang, localService, default: isDefault, name: lang, voiceURI: lang }) as SpeechSynthesisVoice;

describe("pickSpeechVoice", () => {
	it("prefers a local voice for the page language", () => {
		const voices = [voice("en-US"), voice("it-IT", false), voice("it-IT")];
		expect(pickSpeechVoice(voices, "it-IT")?.lang).toBe("it-IT");
		expect(pickSpeechVoice(voices, "it-IT")?.localService).toBe(true);
	});

	it("falls back to any installed voice when the page language has none (Firefox/Linux)", () => {
		const voices = [voice("en-US", false, true), voice("en-GB")];
		expect(pickSpeechVoice(voices, "it-IT")?.lang).toBe("en-GB");
	});

	it("returns undefined when the system has no voices at all", () => {
		expect(pickSpeechVoice([], "it-IT")).toBeUndefined();
	});
});
