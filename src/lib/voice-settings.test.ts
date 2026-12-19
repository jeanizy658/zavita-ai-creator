import { describe, expect, it } from "vitest";
import { validMp3, voiceInput, voiceRequest, VOICE_ID, VOICE_MODEL } from "./voice-settings";

describe("AI voice generation", () => {
  it("builds a real ElevenLabs request from the selected language and delivery", () => {
    const settings = voiceInput.parse({ requestId: crypto.randomUUID(), script: "Bonjour de ZAVITA.", profile: "professional", language: "fr", projectId: null });
    expect(voiceRequest(settings)).toMatchObject({ model: VOICE_MODEL, text: "Bonjour de ZAVITA.", voice_id: VOICE_ID, language_code: "fr", output_format: "mp3_44100_128" });
    expect(voiceRequest(settings).voice_settings).toMatchObject({ stability: 0.76, speed: 0.96, use_speaker_boost: true });
  });

  it("rejects empty and overlong scripts before generation", () => {
    expect(voiceInput.safeParse({ requestId: crypto.randomUUID(), script: " ", profile: "natural", language: "fr", projectId: null }).success).toBe(false);
    expect(voiceInput.safeParse({ requestId: crypto.randomUUID(), script: "a".repeat(501), profile: "natural", language: "fr", projectId: null }).success).toBe(false);
  });

  it("accepts MP3 signatures and rejects fabricated or empty output", () => {
    const id3 = new Uint8Array(128);
    id3.set([0x49, 0x44, 0x33]);
    expect(validMp3(id3)).toBe(true);
    expect(validMp3(new Uint8Array(128))).toBe(false);
    expect(validMp3(new Uint8Array(12))).toBe(false);
  });
});
