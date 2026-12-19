import { z } from "zod";
import type { SpeechRequest } from "@lovable.dev/ai-gateway";

export const VOICE_MODEL = "elevenlabs/eleven_v3";
// Licensed voice supplied by this workspace's generated ElevenLabs contract.
export const VOICE_ID = "hpp4J3VqNfWAUOO0d1Us";

export const VOICE_PROFILES = [
  { id: "natural", name: "Natural Voice", description: "Relaxed, conversational delivery", stability: 0.52, style: 0.28, speed: 1 },
  { id: "professional", name: "Professional Voice", description: "Clear, composed narration", stability: 0.76, style: 0.16, speed: 0.96 },
  { id: "warm", name: "Warm Voice", description: "Expressive, gentle delivery", stability: 0.42, style: 0.48, speed: 0.94 },
  { id: "studio", name: "Studio Voice", description: "Consistent, polished voiceover", stability: 0.84, style: 0.22, speed: 1 },
] as const;

export const VOICE_LANGUAGES = [
  { id: "fr", name: "Français" },
  { id: "en", name: "English" },
  { id: "es", name: "Español" },
  { id: "de", name: "Deutsch" },
  { id: "it", name: "Italiano" },
  { id: "pt", name: "Português" },
] as const;

export const voiceInput = z.object({
  requestId: z.string().uuid(),
  script: z.string().trim().min(2, "Write a short script first.").max(500),
  profile: z.enum(VOICE_PROFILES.map((item) => item.id) as ["natural", "professional", "warm", "studio"]).default("natural"),
  language: z.enum(VOICE_LANGUAGES.map((item) => item.id) as ["fr", "en", "es", "de", "it", "pt"]).default("fr"),
  projectId: z.string().uuid().nullable().default(null),
});
export type VoiceInput = z.infer<typeof voiceInput>;
export type VoiceSettings = Omit<VoiceInput, "requestId">;

export function voiceRequest(input: VoiceInput | VoiceSettings) {
  const settings = voiceInput.omit({ requestId: true }).parse(input);
  const profile = VOICE_PROFILES.find((item) => item.id === settings.profile) ?? VOICE_PROFILES[0];
  return {
    model: VOICE_MODEL,
    text: settings.script,
    voice_id: VOICE_ID,
    language_code: settings.language,
    output_format: "mp3_44100_128",
    apply_text_normalization: "auto",
    voice_settings: {
      stability: profile.stability,
      style: profile.style,
      speed: profile.speed,
      use_speaker_boost: true,
    },
  } satisfies Extract<SpeechRequest, { model: typeof VOICE_MODEL }>;
}

export function validMp3(bytes: Uint8Array) {
  if (bytes.length < 128 || bytes.length > 10 * 1024 * 1024) return false;
  const id3 = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
  const frame = bytes[0] === 0xff && (bytes[1] ?? 0) >= 0xe0;
  return id3 || frame;
}
