import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { generateVideo, getVideo, downloadVideo, GatewayError, type VideoRequest } from "@lovable.dev/ai-gateway";
import { z } from "zod";
import { videoInput, videoRequest, videoImageTypes, inspectMp4, type VideoInput } from "./video-settings";
import { toolOperation, toolVideoInput, toolVideoRequest, type ToolVideoInput } from "./video-tool-settings";
class ProviderOutputError extends Error {}
type Client = SupabaseClient<Database>;
type Job = Database["public"]["Tables"]["video_jobs"]["Row"];
const providerJob = z.object({ id: z.string().min(1), status: z.enum(["queued", "in_progress", "completed", "failed"]), progress: z.number().optional(), error: z.object({ code: z.string().optional(), message: z.string().optional() }).optional(), lovable_billed_milli_credits: z.number().optional() });
type ProviderJob = z.infer<typeof providerJob>;
function check(error: { message: string } | null) { if (error) throw new Error(error.message); }
async function adminClient() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin; }
async function patch(admin: Client, id: string, values: Database["public"]["Tables"]["video_jobs"]["Update"]) {
  check((await admin.from("video_jobs").update({ ...values, updated_at: new Date().toISOString() }).eq("id", id)).error);
}
async function release(admin: Client, id: string) { check((await admin.from("video_gateway_state").update({ active_job: null }).eq("id", true).eq("active_job", id)).error); }
async function gatewayFailure(admin: Client, job: Job, error: unknown, creating: boolean) {
  const e = error instanceof Error ? error : new Error("Video service could not be reached.");
  if (e instanceof GatewayError) {
    if (e.httpStatus && [401,402,403,404].includes(e.httpStatus)) check((await admin.from("video_gateway_state").update({ blocked_status: e.httpStatus, blocked_message: e.message, blocked_type: e.remote?.type ?? e.code }).eq("id", true)).error);
    // The SDK owns safe transport retries. Never replay a create after exhaustion.
    if (!creating && (e.code === "rate_limited" || e.retryable)) {
      const attempts = job.attempts + 1;
      if (attempts >= 3) {
        await patch(admin,job.id,{state:"FAILED",attempts,error:e.message}); await release(admin,job.id); return;
      }
      await patch(admin, job.id, { attempts, state: job.state, error: e.message, retry_after: new Date(Date.now() + Math.max(e.retryAfter ?? 30,30 * 2 ** attempts) * 1000).toISOString() });
      return;
    }
    await patch(admin, job.id, { state: "FAILED", error: e.message }); await release(admin, job.id); return;
  }
  // An ambiguous create must never be repeated: it may already have been billed.
  await patch(admin, job.id, { state: creating ? "FAILED" : job.state, error: creating ? "Submission could not be confirmed. No automatic resubmission was made." : e.message });
  if (creating) await release(admin, job.id);
}
function assertToolEnabled(settings: ToolVideoInput) {
  const flag = settings.operation === "enhance" ? "AI_ENHANCE_ENABLED" : settings.operation === "background" ? "AI_BACKGROUND_ENABLED" : "AI_AVATAR_ENABLED";
  if (["false", "0"].includes(process.env[flag] ?? "")) throw new Error("This AI module is disabled.");
}
async function enqueue(client: Client, userId: string, id: string, settings: VideoInput | ToolVideoInput) {
  if (process.env["AI_VIDEO_ENABLED"] === "false") throw new Error("Video generation is disabled.");
  if (settings.projectId) { const q = await client.from("projects").select("id").eq("id", settings.projectId).single(); check(q.error); }
  if (toolOperation(settings)) {
    const tool = toolVideoInput.parse(settings);
    assertToolEnabled(tool);
    const sourceId = tool.operation === "avatar" ? tool.sourceImageAssetId : tool.sourceVideoAssetId;
    const q = await client.from("assets").select("mime_type,size").eq("id", sourceId!).single(); check(q.error);
    const allowed = tool.operation === "avatar" ? ["image/png", "image/jpeg", "image/webp"] : ["video/mp4", "video/webm"];
    const maximum = tool.operation === "avatar" ? 10 * 1024 * 1024 : 50 * 1024 * 1024;
    if (!q.data || !allowed.includes(q.data.mime_type ?? "") || (q.data.size ?? 0) > maximum) throw new Error(tool.operation === "avatar" ? "Select a PNG, JPEG or WebP portrait under 10 MB." : "Select an MP4 or WebM source video under 50 MB.");
  } else {
    const generation = videoInput.parse(settings);
    if (generation.mode === "image" && generation.sourceAssetId) { const q = await client.from("assets").select("mime_type,size").eq("id", generation.sourceAssetId).single(); check(q.error); if (!q.data || !videoImageTypes(generation.model).includes(q.data.mime_type ?? "") || (q.data.size ?? 0) > 10*1024*1024) throw new Error("Select a supported image under 10 MB: " + videoImageTypes(generation.model).join(", ")); }
  }
  const admin = await adminClient();
  const existing = await client.from("video_jobs").select("*").eq("id",id).maybeSingle(); check(existing.error);
  if (existing.data) return existing.data;
  const state = await admin.from("video_gateway_state").select("*").eq("id",true).maybeSingle(); check(state.error);
  if (state.data?.blocked_status) throw new Error(state.data.blocked_message ?? "Video service is paused.");
  const q = await admin.from("video_jobs").insert({ id, user_id:userId, project_id:settings.projectId, request:settings }).select("*").single(); check(q.error); if (!q.data) throw new Error("Request could not be saved.");
  return q.data;
}
export async function enqueueVideo(client: Client, userId: string, id: string, settings: VideoInput) { return enqueue(client, userId, id, settings); }
export async function enqueueToolVideo(client: Client, userId: string, id: string, settings: ToolVideoInput) { return enqueue(client, userId, id, settings); }

async function providerRequest(client: Client, job: Job): Promise<VideoRequest> {
  if (toolOperation(job.request)) {
    const settings = toolVideoInput.parse(job.request);
    assertToolEnabled(settings);
    const sourceId = settings.operation === "avatar" ? settings.sourceImageAssetId : settings.sourceVideoAssetId;
    const q = await client.from("assets").select("*").eq("id", sourceId!).eq("user_id", job.user_id).single(); check(q.error);
    const allowed = settings.operation === "avatar" ? ["image/png", "image/jpeg", "image/webp"] : ["video/mp4", "video/webm"];
    const maximum = settings.operation === "avatar" ? 10 * 1024 * 1024 : 50 * 1024 * 1024;
    if (!q.data?.storage_path || !allowed.includes(q.data.mime_type ?? "")) throw new Error("Source media is unavailable or unsupported.");
    const file = await client.storage.from("media").download(q.data.storage_path); check(file.error);
    if (!file.data || file.data.size > maximum || file.data.size < 128) throw new Error("Source media is empty or exceeds the supported size.");
    const { Buffer } = await import("node:buffer");
    return toolVideoRequest(settings, { data: Buffer.from(await file.data.arrayBuffer()).toString("base64"), mime_type: q.data.mime_type ?? allowed[0]! });
  }
  const settings = videoInput.parse(job.request);
  let image: { data:string; mime_type:string } | undefined;
  if (settings.mode === "image" && settings.sourceAssetId) {
    const q = await client.from("assets").select("*").eq("id",settings.sourceAssetId).eq("user_id",job.user_id).single(); check(q.error); if (!q.data?.storage_path || !["image/png","image/jpeg","image/webp"].includes(q.data.mime_type ?? "")) throw new Error("Source image unavailable.");
    const file = await client.storage.from("media").download(q.data.storage_path); check(file.error); if (!file.data || file.data.size > 10*1024*1024) throw new Error("Source image exceeds 10 MB.");
    const { Buffer } = await import("node:buffer"); image = { data:Buffer.from(await file.data.arrayBuffer()).toString("base64"), mime_type:q.data.mime_type ?? "image/png" };
  }
  return videoRequest(settings,image);
}

async function processJob(client: Client, admin: Client, job: Job) {
  if (job.retry_after && Date.parse(job.retry_after) > Date.now()) return;
  if (job.state === "QUEUED") {
    const claimed = await admin.rpc("claim_video_job", { job_id:job.id }); check(claimed.error); if (!claimed.data) return;
    try {
      const request = await providerRequest(client, job);
      const p = await generateVideo(request, { runId: job.id, metadata: { capability: toolOperation(job.request) ?? "video-generation" } });
      if (!p.id) throw new Error("Provider did not return a video job ID.");
      await patch(admin,job.id,{ provider_id:p.id, provider_status:p.status, state:"GENERATING", error:null, retry_after:null });
    } catch(e) { await gatewayFailure(admin,job,e,true); }
    return;
  }
  if (!job.provider_id || !["GENERATING","SAVING"].includes(job.state)) return;
  let provider: ProviderJob;
  try { provider = providerJob.parse(await getVideo(job.provider_id)); }
  catch(e) { await gatewayFailure(admin,job,e,false); return; }
  if (provider.status === "failed") { await patch(admin,job.id,{ state:"FAILED",provider_status:"failed",error:provider.error?.message ?? "Video generation failed." }); await release(admin,job.id); return; }
  if (provider.status !== "completed") { await patch(admin,job.id,{ provider_status:provider.status,progress:typeof provider.progress === "number" ? provider.progress : null,error:null,retry_after:null }); return; }
  await patch(admin,job.id,{state:"SAVING",provider_status:"completed",retry_after:null});
  try {
    const existing = await client.from("assets").select("*").eq("id",job.id).eq("user_id",job.user_id).maybeSingle(); check(existing.error);
    let asset = existing.data;
    if (!asset) {
      const response = await downloadVideo(job.provider_id);
      const blob = await response.blob();
      if (blob.size < 12 || blob.size > 120*1024*1024) throw new Error("Generated video exceeds the supported storage size.");
      const type = blob.type;
      if (type.startsWith("image/")) throw new ProviderOutputError(`Provider returned an image (${type}), not a video.`);
      let meta: { duration:number; width:number; height:number };
      try { meta = inspectMp4(new Uint8Array(await blob.arrayBuffer())); } catch (err) { throw new ProviderOutputError(err instanceof Error ? err.message : "Invalid video."); }
      const path = `${job.user_id}/generated-video/${job.id}.mp4`;
      check((await client.storage.from("media").upload(path,blob,{contentType:"video/mp4",upsert:true})).error);
      const q = await client.from("assets").upsert({ id:job.id,user_id:job.user_id,project_id:job.project_id,type:"AI_VIDEO",name:`AI-video-${job.id}.mp4`,storage_path:path,mime_type:"video/mp4",size:blob.size,duration:meta.duration,metadata:{ providerId:job.provider_id,settings:job.request,...meta,verified:"mp4-video-track", ...(provider.lovable_billed_milli_credits !== undefined ? { creditsCharged: provider.lovable_billed_milli_credits / 1000 } : {}) } }).select("*").single(); check(q.error); asset=q.data;
    }
    if (!asset) throw new Error("Video metadata could not be saved.");
    await patch(admin,job.id,{state:"COMPLETED",asset_id:asset.id,error:null}); await release(admin,job.id);
  } catch(e) {
    if(e instanceof ProviderOutputError) { await patch(admin,job.id,{state:"FAILED",error:`${e.message} No result was saved.`}); await release(admin,job.id); return; }
    if(e instanceof GatewayError) { await gatewayFailure(admin,{...job,state:"SAVING"},e,false); return; }
    await patch(admin,job.id,{state:"SAVING",error:`Video generated; saving failed: ${e instanceof Error ? e.message : "storage unavailable"}`,retry_after:new Date(Date.now()+30000).toISOString()});
  }
}
export async function syncVideoQueue(client: Client,userId:string) {
  const admin = await adminClient();
  await runWorker(admin,client,userId);
  const block = await admin.from("video_gateway_state").select("*").eq("id",true).maybeSingle(); check(block.error);
  const jobs=await client.from("video_jobs").select("*").order("created_at",{ascending:false}).limit(50); check(jobs.error);
  return { jobs:jobs.data ?? [], blocked:block.data?.blocked_message ?? null };
}
async function runWorker(admin:Client,client:Client,userId?:string) {
  if(process.env["AI_VIDEO_ENABLED"] === "false") return;
  const token=crypto.randomUUID();const acquired=await admin.rpc("acquire_video_worker",{token});check(acquired.error);if(!acquired.data)return;
  try{
    let query=client.from("video_jobs").select("*").in("state",["QUEUED","SUBMITTING","GENERATING","SAVING"]).order("created_at").limit(100);
    if(userId)query=query.eq("user_id",userId);
    const q=await query;check(q.error);
    const active=q.data?.find(j=>j.provider_id||j.state==="SUBMITTING")??q.data?.[0];if(!active)return;
    if(active.state==="SUBMITTING") {
      if(Date.now()-Date.parse(active.updated_at)>300000){await patch(admin,active.id,{state:"FAILED",error:"Submission interrupted; provider acceptance could not be confirmed. No resubmission was made."});await release(admin,active.id);}return;
    }
    await processJob(client,admin,active);
  }finally{check((await admin.from("video_gateway_state").update({worker_token:null,worker_expires:null}).eq("id",true).eq("worker_token",token)).error);}
}
/** Only invoked after managed cron authentication; processes one explicit queued job. */
export async function runScheduledVideos(){const admin=await adminClient();await runWorker(admin,admin);}
export async function resumeVideo(userId:string) {
  const admin=await adminClient();
  const state=await admin.from("video_gateway_state").select("*").eq("id",true).maybeSingle(); check(state.error);
  if(!state.data?.blocked_status) return;
  // Only the owner of the blocked request may explicitly resume a spending/policy pause.
  if(state.data.blocked_status !== 402 && !(state.data.blocked_status === 403 && ["credit_limit_reached","ai_disabled"].includes(state.data.blocked_type ?? ""))) throw new Error(state.data.blocked_message ?? "Restore video service access before starting a fresh request.");
  const owner=await admin.from("video_jobs").select("id").eq("user_id",userId).eq("error",state.data.blocked_message ?? "").limit(1); check(owner.error);
  if(!owner.data?.length) throw new Error("The owner of the paused request must resume generation.");
  check((await admin.from("video_gateway_state").update({blocked_status:null,blocked_message:null,blocked_type:null}).eq("id",true)).error);
}