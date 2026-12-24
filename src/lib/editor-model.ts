import { z } from "zod";
export const TRACK_IDS = ["main", "overlay", "photo", "text", "ai", "audio"] as const;
export const gradeSchema = z.object({ brightness: z.number().min(0.2).max(2), contrast: z.number().min(0.2).max(2), saturation: z.number().min(0).max(2), exposure: z.number().min(-1).max(1) });
export const NEUTRAL_GRADE = { brightness: 1, contrast: 1, saturation: 1, exposure: 0 };
export const GRADES = { Natural: NEUTRAL_GRADE, "Cinematic Warm": { brightness: 1.06, contrast: 1.15, saturation: 1.18, exposure: 0.05 }, "Cinematic Cool": { brightness: 0.96, contrast: 1.18, saturation: 0.8, exposure: 0 }, "Film Look": { brightness: 1.02, contrast: 0.88, saturation: 0.75, exposure: 0 }, Commercial: { brightness: 1.1, contrast: 1.12, saturation: 1.2, exposure: 0.05 }, Luxury: { brightness: 0.95, contrast: 1.25, saturation: 0.85, exposure: 0 }, Dramatic: { brightness: 0.85, contrast: 1.4, saturation: 0.7, exposure: -0.1 } };
export const clipSchema = z.object({ id: z.string().min(1), assetId: z.string().nullable(), trackId: z.enum(TRACK_IDS), label: z.string().max(500), start: z.number().min(0), duration: z.number().min(0.04).max(3600), sourceOffset: z.number().min(0), sourceDuration: z.number().nonnegative(), speed: z.number().min(0.25).max(4), visible: z.boolean(), locked: z.boolean(), volume: z.number().min(0).max(2), fadeIn: z.number().min(0).max(10), fadeOut: z.number().min(0).max(10), transition: z.enum(["none", "fade", "slide", "zoom", "wipe"]), grade: gradeSchema });
export type EditClip = z.infer<typeof clipSchema>;
export const cueSchema = z.object({ id: z.string(), start: z.number().nonnegative(), end: z.number().positive(), text: z.string().min(1).max(2000) }).refine(c=>c.end>c.start, "Subtitle end must follow start.");
export type Cue = z.infer<typeof cueSchema>;
export const snapshotSchema = z.object({ clips: z.array(clipSchema).max(200), baseIds: z.array(z.string()).max(500), cues: z.array(cueSchema).max(1000), format: z.enum(["16:9", "9:16", "1:1"]), captionStyle: z.enum(["Minimal", "Modern", "Bold", "Social Media", "Cinematic"]), captionSize: z.number().min(12).max(80), captionColor: z.string().regex(/^#[a-fA-F0-9]{6}$/), frameX:z.number().min(0).max(1).default(0.5), frameY:z.number().min(0).max(1).default(0.5), captionPosition: z.enum(["top", "center", "bottom"]) });
export type EditSnapshot = z.infer<typeof snapshotSchema>;
export const historySchema = z.object({ version: z.literal(1), past: z.array(snapshotSchema).max(20), present: snapshotSchema, future: z.array(snapshotSchema).max(20) });
export type EditHistory = z.infer<typeof historySchema>;
export function initialSnapshot(clips: EditClip[]): EditSnapshot { return { clips, baseIds: clips.map(c=>c.id), cues: [], format: "16:9", captionStyle: "Modern", captionSize: 32, captionColor: "#ffffff", captionPosition: "bottom", frameX:0.5, frameY:0.5 }; }
export function reconcileHistory(history: unknown, clips: EditClip[]): EditHistory {
  const parsed = historySchema.safeParse(history);
  if (!parsed.success) return { version: 1, past: [], future: [], present: initialSnapshot(clips) };
  const added = clips.filter(c=>!parsed.data.present.baseIds.includes(c.id));
  // New imports belong to all history states: undo must not silently remove imported media.
  const merge = (s: EditSnapshot) => ({ ...s, clips: [...s.clips, ...added], baseIds: [...new Set([...s.baseIds, ...added.map(c=>c.id)])] });
  return { ...parsed.data, past: parsed.data.past.map(merge), present: merge(parsed.data.present), future: parsed.data.future.map(merge) };
}
export function pushHistory(h: EditHistory, snapshot: EditSnapshot): EditHistory { return { version: 1, past: [...h.past, h.present].slice(-20), present: snapshotSchema.parse(snapshot), future: [] }; }
export function travelHistory(h: EditHistory, direction: "undo" | "redo"): EditHistory {
  if (direction === "undo") { const p = h.past.at(-1); return p ? { ...h, past: h.past.slice(0,-1), present:p, future:[h.present,...h.future].slice(0,20) } : h; }
  const p=h.future[0]; return p ? { ...h, past:[...h.past,h.present].slice(-20), present:p, future:h.future.slice(1) } : h;
}
export function editable(clips: EditClip[], id: string): EditClip { const c=clips.find(c=>c.id===id); if(!c) throw new Error("Select a timeline clip first."); if(c.locked) throw new Error("Unlock this track before editing."); return c; }
export function splitClip(s: EditSnapshot,id:string,time:number,newId:string): EditSnapshot {
  const c=editable(s.clips,id), at=time-c.start;
  if(at<0.04 || c.duration-at<0.04) throw new Error("Place the playhead inside the selected clip, away from its edges.");
  return { ...s, clips:s.clips.flatMap(x=>x.id===id?[{...c,duration:at},{...c,id:newId,start:time,duration:c.duration-at,sourceOffset:c.sourceOffset+at*c.speed}]:[x]) };
}
export function patchClip(s:EditSnapshot,id:string,patch:Partial<EditClip>):EditSnapshot {
  const c=editable(s.clips,id); const next=clipSchema.parse({...c,...patch,id:c.id,assetId:c.assetId});
  if(next.trackId!=="text" && next.sourceDuration>0 && next.sourceOffset+next.duration*next.speed>next.sourceDuration+0.05) throw new Error("The trim exceeds the source media duration.");
  return {...s,clips:s.clips.map(x=>x.id===id?next:x)};
}
export function trimClip(s:EditSnapshot,id:string,from:number,to:number):EditSnapshot {
 const c=editable(s.clips,id); if(from<0||to>c.duration||to-from<0.04) throw new Error("Choose a valid in/out range within this clip.");
 return patchClip(s,id,{start:c.start+from,sourceOffset:c.sourceOffset+from*c.speed,duration:to-from});
}
export function duplicateClip(s:EditSnapshot,id:string,newId:string):EditSnapshot {
 const c=editable(s.clips,id); const start=Math.max(0,...s.clips.filter(x=>x.trackId===c.trackId).map(x=>x.start+x.duration));
 return {...s,clips:[...s.clips,{...c,id:newId,start,label:`${c.label} copy`}]};
}
export function deleteEditClip(s:EditSnapshot,id:string):EditSnapshot { editable(s.clips,id); return {...s,clips:s.clips.filter(c=>c.id!==id)}; }
export function trackSetting(s:EditSnapshot,trackId:EditClip["trackId"],key:"locked"|"visible",value:boolean):EditSnapshot { return {...s,clips:s.clips.map(c=>c.trackId===trackId?{...c,[key]:value}:c)}; }
export function sourceTime(c: EditClip,time:number) { return c.sourceOffset+Math.max(0,Math.min(c.duration,time-c.start))*c.speed; }
export function gradeFilter(g:EditClip["grade"]) { return `brightness(${g.brightness*Math.pow(2,g.exposure)}) contrast(${g.contrast}) saturate(${g.saturation})`; }
export function clipGain(c:EditClip,time:number) { const t=time-c.start; return c.volume*Math.max(0,Math.min(1,c.fadeIn?t/c.fadeIn:1,c.fadeOut?(c.duration-t)/c.fadeOut:1)); }
export function parseSrt(text:string):Cue[] {
 const blocks=text.replace(/^\uFEFF/,"").replace(/\r/g,"").trim().split(/\n\s*\n/); const time=(v:string)=>{const m=/^(\d+):(\d{2}):(\d{2})[,.](\d{3})$/.exec(v); if(!m||Number(m[2])>59||Number(m[3])>59)throw new Error("Invalid SRT timestamp."); return Number(m[1])*3600+Number(m[2])*60+Number(m[3])+Number(m[4])/1000;};
 return blocks.filter(Boolean).map((b,i)=>{ const lines=b.split("\n"), n=lines.findIndex(l=>l.includes("-->")); const parts=lines[n]?.split(/\s*-->\s*/); if(n<0||!parts?.[0]||!parts[1])throw new Error("Invalid SRT subtitle block."); return cueSchema.parse({id:`cue-${i}`,start:time(parts[0]),end:time(parts[1]),text:lines.slice(n+1).join("\n").trim()}); });
}
export function toSrt(cues:Cue[]):string { const t=(v:number)=>{const ms=Math.round(v*1000); return `${String(Math.floor(ms/3600000)).padStart(2,"0")}:${String(Math.floor(ms/60000)%60).padStart(2,"0")}:${String(Math.floor(ms/1000)%60).padStart(2,"0")},${String(ms%1000).padStart(3,"0")}`;}; return cues.map((c,i)=>`${i+1}\n${t(c.start)} --> ${t(c.end)}\n${c.text}\n`).join("\n"); }
export const planSchema = z.object({ summary:z.string().min(1).max(2000), limitations:z.array(z.string().max(500)).max(10), operations:z.array(z.object({clipId:z.string(),action:z.enum(["trim","move","grade","volume","transition"]),from:z.number().nullable(),to:z.number().nullable(),start:z.number().nullable(),preset:z.string().nullable(),volume:z.number().nullable(),transition:z.enum(["none","fade","slide","zoom","wipe"]).nullable(),reason:z.string().max(500)})).max(50) });
export type EditPlan = z.infer<typeof planSchema>;
export function applyPlan(s:EditSnapshot,plan:EditPlan):EditSnapshot {
 let next=s; for(const op of plan.operations){ editable(next.clips,op.clipId);
 if(op.action==="trim") {if(op.from===null||op.to===null)throw new Error("Invalid trim plan.");next=trimClip(next,op.clipId,op.from,op.to);}
 if(op.action==="move") {if(op.start===null)throw new Error("Invalid position plan.");next=patchClip(next,op.clipId,{start:op.start});}
 if(op.action==="volume") {if(op.volume===null)throw new Error("Invalid volume plan.");next=patchClip(next,op.clipId,{volume:op.volume});}
 if(op.action==="transition") {if(op.transition===null)throw new Error("Invalid transition plan.");next=patchClip(next,op.clipId,{transition:op.transition});}
 if(op.action==="grade") {const entry=Object.entries(GRADES).find(([name])=>name===op.preset);if(!entry)throw new Error("Unsupported color preset.");next=patchClip(next,op.clipId,{grade:entry[1]});}
 } return next;
}
