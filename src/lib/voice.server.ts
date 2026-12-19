import { GatewayError, generateSpeech } from "@lovable.dev/ai-gateway";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { validMp3, voiceRequest, type VoiceInput } from "./voice-settings";

type Client = SupabaseClient<Database>;

function message(error: unknown) {
  if (error instanceof GatewayError) return error.message;
  return error instanceof Error ? error.message : "Voice generation failed. Your script is preserved.";
}

export async function generateVoiceAudio(client: Client, userId: string, input: VoiceInput) {
  if (process.env["AI_VOICE_ENABLED"] === "false" || process.env["AI_VOICE_ENABLED"] === "0") throw new Error("Voice generation is disabled.");
  if (input.projectId) {
    const project = await client.from("projects").select("id").eq("id", input.projectId).single();
    if (project.error || !project.data) throw new Error("The selected project is unavailable.");
  }
  const existing = await client.from("ai_jobs").select("*").eq("id", input.requestId).eq("user_id", userId).maybeSingle();
  if (existing.error) throw new Error(existing.error.message);
  if (existing.data) throw new Error(existing.data.status === "FAILED" ? existing.data.error ?? "This voice request failed. Start a new request." : "This voice request was already submitted. No duplicate generation was made.");

  const settings = { script: input.script, profile: input.profile, language: input.language, projectId: input.projectId };
  const inserted = await client.from("ai_jobs").insert({ id: input.requestId, user_id: userId, project_id: input.projectId, type: "generateVoice", status: "QUEUED", input: settings }).select("id").single();
  if (inserted.error || !inserted.data) throw new Error(inserted.error?.message ?? "The voice request could not be saved.");
  const claimed = await client.from("ai_jobs").update({ status: "PROCESSING", error: null }).eq("id", input.requestId).eq("status", "QUEUED").select("id").maybeSingle();
  if (claimed.error || !claimed.data) throw new Error("This voice request is already being processed.");

  try {
    const audio = await generateSpeech(voiceRequest(input), { runId: input.requestId, metadata: { capability: "voiceover" } });
    const blob = await audio.blob();
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (!validMp3(bytes)) throw new Error("The voice service returned invalid or empty audio. Nothing was saved.");
    const { Buffer } = await import("node:buffer");
    const dataUrl = `data:audio/mpeg;base64,${Buffer.from(bytes).toString("base64")}`;
    const updated = await client.from("ai_jobs").update({ output: { mimeType: "audio/mpeg", size: bytes.length }, error: null }).eq("id", input.requestId);
    if (updated.error) throw new Error("Voice generated, but its status could not be saved. Keep this page open and retry saving the audio.");
    return { jobId: input.requestId, dataUrl, size: bytes.length };
  } catch (error) {
    const safe = message(error);
    await client.from("ai_jobs").update({ status: "FAILED", error: safe }).eq("id", input.requestId);
    throw new Error(safe);
  }
}

export async function saveVoiceAudio(client: Client, userId: string, input: { jobId: string; dataUrl: string; duration: number }) {
  const found = await client.from("ai_jobs").select("*").eq("id", input.jobId).eq("user_id", userId).single();
  if (found.error || !found.data || found.data.type !== "generateVoice") throw new Error("Voice generation not found.");
  const job = found.data;
  const prior = await client.from("assets").select("*").eq("id", job.id).eq("user_id", userId).maybeSingle();
  if (prior.error) throw new Error(prior.error.message);
  if (prior.data) {
    await client.from("ai_jobs").update({ status: "COMPLETED", progress: 100, error: null, output: { assetId: prior.data.id, storagePath: prior.data.storage_path, duration: prior.data.duration } }).eq("id", job.id);
    return prior.data;
  }
  if (job.status !== "PROCESSING") throw new Error("This voice has already been closed. Start a new generation.");
  const match = /^data:audio\/mpeg;base64,([A-Za-z0-9+/=]+)$/.exec(input.dataUrl);
  if (!match?.[1]) throw new Error("The generated voice must be valid MP3 audio.");
  const { Buffer } = await import("node:buffer");
  const bytes = Buffer.from(match[1], "base64");
  if (!validMp3(bytes)) throw new Error("Invalid or empty MP3 audio. Nothing was saved.");
  const path = `${userId}/generated-voice/${job.id}.mp3`;
  const upload = await client.storage.from("media").upload(path, bytes, { contentType: "audio/mpeg", upsert: true });
  if (upload.error) throw new Error(`Voice generated, but private storage failed: ${upload.error.message}. Retry saving without generating again.`);
  const saved = await client.from("assets").upsert({
    id: job.id,
    user_id: userId,
    project_id: job.project_id,
    type: "VOICE",
    name: `AI-voice-${job.id}.mp3`,
    storage_path: path,
    mime_type: "audio/mpeg",
    size: bytes.length,
    duration: input.duration,
    metadata: { jobId: job.id, kind: job.type, settings: job.input, measuredDuration: input.duration },
  }, { onConflict: "id" }).select("*").single();
  if (saved.error || !saved.data) throw new Error("Audio uploaded, but its metadata could not be saved. Retry saving without generating again.");
  const completed = await client.from("ai_jobs").update({ status: "COMPLETED", progress: 100, error: null, output: { assetId: saved.data.id, storagePath: path, duration: input.duration } }).eq("id", job.id);
  if (completed.error) throw new Error("Audio saved, but its history status could not be updated. Retry saving.");
  return saved.data;
}
