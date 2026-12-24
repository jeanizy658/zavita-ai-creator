import { streamResponse, transcribeAudioStream, GatewayError } from "@lovable.dev/ai-gateway";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { applyPlan, planSchema, cueSchema, type EditSnapshot, type Cue } from "./editor-model";
type Client=SupabaseClient<Database>;
function check(e:{message:string}|null){if(e)throw new Error(e.message);}
function message(e:unknown){if(e instanceof GatewayError){if(e.httpStatus===402)return "AI credits are insufficient. Add credits before trying again.";if(e.httpStatus===429)return "The AI service is busy. Keep your input and try later.";return "The AI service could not complete this request. No automatic regeneration was made.";}return e instanceof Error?e.message:"AI processing failed.";}
async function start(client:Client,userId:string,id:string,type:string,input:Json,projectId:string|null){
 const old=await client.from("ai_jobs").select("*").eq("id",id).maybeSingle();check(old.error);if(old.data){if(old.data.job_type!==type)throw new Error("Request ID already belongs to another operation.");return old.data;}
 const q=await client.from("ai_jobs").insert({id,user_id:userId,project_id:projectId,job_type:type,status:"PROCESSING",input}).select("*").single();check(q.error);return q.data;
}
export async function editingPlan(client:Client,userId:string,data:{projectId:string;requestId:string;prompt:string;snapshot:EditSnapshot}) {
 if(["false","0"].includes(process.env["AI_TEXT_ENABLED"]??""))throw new Error("AI editing plans are disabled.");
 const p=await client.from("projects").select("id").eq("id",data.projectId).eq("user_id",userId).single();check(p.error);
 const ids=[...new Set(data.snapshot.clips.flatMap(c=>c.assetId?[c.assetId]:[]))];if(ids.length){const a=await client.from("assets").select("id").in("id",ids).eq("user_id",userId);check(a.error);if(a.data?.length!==ids.length)throw new Error("An editing source is unavailable to your account.");}
 const job=await start(client,userId,data.requestId,"SMART_EDIT_PLAN",JSON.parse(JSON.stringify(data)) as Json,data.projectId);
 if(job?.status==="COMPLETED")return planSchema.parse(job.output);
 if(job?.created_at && job.id===data.requestId && job.input && job.status!=="PROCESSING")throw new Error(job.error??"This request already ended. Submit a new request explicitly.");
 // Only the insertion owner may perform inference. Existing in-flight IDs are never replayed.
 const claim=await client.from("ai_jobs").update({status:"QUEUED"}).eq("id",data.requestId).eq("status","PROCESSING").select("id").maybeSingle();check(claim.error);if(!claim.data)throw new Error("This plan is already being processed.");
 try {
  const stream=await streamResponse({model:"openai/gpt-6.1-sol",max_output_tokens:1800,input:[{role:"system",content:"You are ZAVITA's editing planner. Analyze only provided timeline metadata and timed subtitles, not unseen pictures or unheard audio. Never claim scene, silence, beat or subject detection. Return valid JSON with summary, limitations, operations. Each operation has clipId,action (trim/move/grade/volume/transition), from,to,start,preset,volume,transition,reason; irrelevant fields must be null. Supported grades: Natural, Cinematic Warm, Cinematic Cool, Film Look, Commercial, Luxury, Dramatic. Transitions: none,fade,slide,zoom,wipe. Only unlocked existing clips. Times are seconds. trim from/to relative to clip; move start absolute. Preserve original audio unless expressly requested. Plan suggestions only; no work has been applied."},{role:"user",content:JSON.stringify({request:data.prompt,timeline:data.snapshot})}],text:{format:{type:"json_object"}}},{runId:data.requestId});
  let text="";for await(const event of stream){if(event.type==="response.output_text.delta")text+=event.delta;if(event.type==="response.failed"||event.type==="response.incomplete"||event.type==="error")throw new Error("The editing plan was not completed.");}
  const plan=planSchema.parse(JSON.parse(text));applyPlan(data.snapshot,plan);
  check((await client.from("ai_jobs").update({status:"COMPLETED",output:JSON.parse(JSON.stringify(plan)) as Json}).eq("id",data.requestId)).error);return plan;
 }catch(e){const error=message(e);await client.from("ai_jobs").update({status:"FAILED",error}).eq("id",data.requestId);throw new Error(error);}
}
export async function timedTranscription(client:Client,userId:string,data:{requestId:string;assetId:string}) {
 if(["false","0"].includes(process.env["AI_CAPTIONS_ENABLED"]??""))throw new Error("AI subtitles are disabled.");
 const q=await client.from("assets").select("*").eq("id",data.assetId).eq("user_id",userId).single();check(q.error);const asset=q.data;
 if(!asset?.storage_path||!(asset.mime_type?.startsWith("audio/")||asset.mime_type?.startsWith("video/"))||(asset.size??0)>25*1024*1024)throw new Error("Select a saved audio or video file under 25 MB.");
 const old=await client.from("ai_jobs").select("*").eq("id",data.requestId).maybeSingle();check(old.error);if(old.data){if(old.data.job_type!=="TIMED_SUBTITLES")throw new Error("Request ID belongs to another operation.");if(old.data.status==="COMPLETED"){const out=old.data.output as {cues?:unknown};return {cues:cueSchema.array().parse(out?.cues)};}throw new Error(old.data.error??"This transcription is already running. No duplicate call was made.");}
 await start(client,userId,data.requestId,"TIMED_SUBTITLES",{assetId:data.assetId},asset.project_id);
 try{const f=await client.storage.from("media").download(asset.storage_path);check(f.error);if(!f.data||f.data.size<1024||f.data.size>25*1024*1024)throw new Error("Source recording is empty or exceeds 25 MB.");
 const stream=await transcribeAudioStream({model:"openai/gpt-transcribe",file:f.data,response_format:"json"},{runId:data.requestId});const cues:Cue[]=[];let transcript="";
 for await(const event of stream){if("type" in event && event.type==="transcript.text.segment")cues.push(cueSchema.parse({id:event.id,start:event.start,end:event.end,text:event.text}));if("type" in event && event.type==="transcript.text.done")transcript=event.text;}
 if(!cues.length)throw new Error("The provider returned no synchronized timestamps. Import an SRT file instead; no timings were invented.");
 check((await client.from("ai_jobs").update({status:"COMPLETED",output:{cues:JSON.parse(JSON.stringify(cues)) as Json,text:transcript}}).eq("id",data.requestId)).error);return {cues};
 }catch(e){const error=message(e);await client.from("ai_jobs").update({status:"FAILED",error}).eq("id",data.requestId);throw new Error(error);}
}
