import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { snapshotSchema } from "./editor-model";
export const createEditingPlan = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((v:unknown)=>z.object({projectId:z.string().uuid(),requestId:z.string().uuid(),prompt:z.string().min(5).max(2000),snapshot:snapshotSchema}).parse(v))
 .handler(async({data,context})=>{const { editingPlan }=await import("./smart-editor.server");return editingPlan(context.supabase,context.userId,data);});
export const transcribeSubtitles = createServerFn({method:"POST"}).middleware([requireSupabaseAuth])
 .inputValidator((v:unknown)=>z.object({requestId:z.string().uuid(),assetId:z.string().uuid()}).parse(v))
 .handler(async({data,context})=>{const { timedTranscription }=await import("./smart-editor.server");return timedTranscription(context.supabase,context.userId,data);});
