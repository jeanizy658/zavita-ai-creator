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
    dataUrl: z.string().max(14 * 1024 * 1024),
    duration: z.number().finite().positive().max(3600),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { saveVoiceAudio } = await import("./voice.server");
    return saveVoiceAudio(context.supabase, context.userId, data);
  });
