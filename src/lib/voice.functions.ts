import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { voiceInput } from "./voice-settings";

export const generateVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => voiceInput.parse(input))
  .handler(async ({ data, context }) => {
    const { generateVoiceAudio } = await import("./voice.server");
    return generateVoiceAudio(context.supabase, context.userId, data);
  });

export const saveGeneratedVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    jobId: z.string().uuid(),
    duration: z.number().finite().positive().max(3600),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { saveVoiceAudio } = await import("./voice.server");
    return saveVoiceAudio(context.supabase, context.userId, data);
  });

export const transcribeVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ requestId: z.string().uuid(), assetId: z.string().uuid(), language: z.enum(["fr", "en", "es", "de", "it", "pt"]) }).parse(input))
  .handler(async ({ data, context }) => {
    const { transcribeVoiceSource } = await import("./voice.server");
    return transcribeVoiceSource(context.supabase, context.userId, data);
  });
