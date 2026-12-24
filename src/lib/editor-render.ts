import { clipGain, gradeFilter, sourceTime, type EditSnapshot, type EditClip } from "./editor-model";
export type RenderMedia = { id: string; source?: string | undefined; assetType?: string | undefined; };
export type RenderSettings = { height:720|1080; fps:24|30; bitrate:number; frameX:number; frameY:number };
export function outputSize(format:EditSnapshot["format"],height:number) { return format==="9:16" ? {width:Math.round(height*9/16/2)*2,height} : format==="1:1" ? {width:height,height} : {width:Math.round(height*16/9/2)*2,height}; }
export function supportedMime() { if(typeof MediaRecorder==="undefined")return null; return ["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"].find(m=>MediaRecorder.isTypeSupported(m))??null; }
export function downloadFile(blob:Blob,name:string) { const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000); }
type Loaded = { element:HTMLVideoElement|HTMLImageElement; url:string; };
export class TimelineRenderer {
 readonly canvas:HTMLCanvasElement;
 private loaded=new Map<string,Loaded>();
 private audio:AudioContext|null=null;
 private sources:AudioBufferSourceNode[]=[];
 private audioDestination:MediaStreamAudioDestinationNode|null=null;
 private blobs:string[]=[];
 constructor(canvas:HTMLCanvasElement){this.canvas=canvas;}
 async load(snapshot:EditSnapshot,media:RenderMedia[],signal?:AbortSignal) {
  const visual=snapshot.clips.filter(c=>c.visible&&c.trackId!=="audio"&&c.trackId!=="text");
  for(const c of visual){ if(this.loaded.has(c.id))continue; const m=media.find(m=>m.id===c.id); if(!m?.source)throw new Error(`Source unavailable: ${c.label}. Reopen the project to renew media access.`);
   const response=await fetch(m.source,{...(signal?{signal}:{})}); if(!response.ok)throw new Error(`Unable to load ${c.label}.`); const blob=await response.blob(); if(blob.size>120*1024*1024)throw new Error("Local rendering supports source files up to 120 MB.");
   const url=URL.createObjectURL(blob); this.blobs.push(url);
   const isImage=blob.type.startsWith("image/")||["PHOTO","IMAGE","LOGO","AI_VISUAL","GRAPHIC"].includes(m.assetType??"");
   const element=isImage ? new Image() : document.createElement("video");
   if(element instanceof HTMLVideoElement){element.muted=true;element.playsInline=true;element.preload="auto";await new Promise<void>((resolve,reject)=>{element.onloadeddata=()=>resolve();element.onerror=()=>reject(new Error(`Unsupported video: ${c.label}`));element.src=url;});}else{element.src=url;await element.decode();}
   if(signal?.aborted)throw new DOMException("Cancelled","AbortError");this.loaded.set(c.id,{element,url});
  }
 }
 async frame(s:EditSnapshot,time:number,frameX=0.5,frameY=0.5,live=false) {
  const ctx=this.canvas.getContext("2d");if(!ctx)throw new Error("Video canvas unavailable.");const w=this.canvas.width,h=this.canvas.height;ctx.fillStyle="#000";ctx.fillRect(0,0,w,h);
  const rank:Record<EditClip["trackId"],number>={main:0,photo:1,ai:2,overlay:3,text:4,audio:5};
  const active=s.clips.filter(c=>c.visible&&time>=c.start&&time<c.start+c.duration).sort((a,b)=>rank[a.trackId]-rank[b.trackId]);
  for(const [id,item] of this.loaded){const c=active.find(c=>c.id===id);if(item.element instanceof HTMLVideoElement){const v=item.element;if(!c){v.pause();continue;}const target=sourceTime(c,time);v.playbackRate=c.speed;
    if(Math.abs(v.currentTime-target)>(live?0.15:0.001)) {await new Promise<void>((resolve,reject)=>{v.onseeked=()=>resolve();v.onerror=()=>reject(new Error("Unable to seek source video."));v.currentTime=Math.min(target,Math.max(0,v.duration-0.001));});}
    if(live&&v.paused)await v.play(); if(!live)v.pause();}}
  for(const c of active){if(c.trackId==="audio")continue;if(c.trackId==="text"){this.drawText(c.label,s);continue;}const item=this.loaded.get(c.id);if(!item)continue;const el=item.element;const iw=el instanceof HTMLVideoElement?el.videoWidth:el.naturalWidth,ih=el instanceof HTMLVideoElement?el.videoHeight:el.naturalHeight;
   if(!iw||!ih)continue;ctx.save();ctx.filter=gradeFilter(c.grade); const progress=Math.min(1,(time-c.start)/Math.min(0.5,c.duration));
   if(c.transition==="fade")ctx.globalAlpha=progress*Math.min(1,(c.start+c.duration-time)/Math.min(0.5,c.duration));
   if(c.transition==="slide")ctx.translate((1-progress)*w,0);
   if(c.transition==="zoom"){const z=1+0.2*(1-progress);ctx.translate(w/2,h/2);ctx.scale(z,z);ctx.translate(-w/2,-h/2);}
   if(c.transition==="wipe"){ctx.beginPath();ctx.rect(0,0,w*progress,h);ctx.clip();}
   const scale=Math.max(w/iw,h/ih),sw=w/scale,sh=h/scale;ctx.drawImage(el,(iw-sw)*frameX,(ih-sh)*frameY,sw,sh,0,0,w,h);ctx.restore();
  }
  for(const cue of s.cues.filter(c=>time>=c.start&&time<c.end))this.drawText(cue.text,s);
 }
 private drawText(text:string,s:EditSnapshot){const ctx=this.canvas.getContext("2d")!;const w=this.canvas.width,h=this.canvas.height, size=s.captionSize*h/720;ctx.save();ctx.filter="none";ctx.font=`${s.captionStyle==="Bold"?800:600} ${size}px sans-serif`;ctx.textAlign="center";ctx.textBaseline="middle";const lines:string[]=[];
  for(const paragraph of text.split("\n")){let line="";for(const word of paragraph.split(" ")){const n=line?`${line} ${word}`:word;if(ctx.measureText(n).width>w*0.85&&line){lines.push(line);line=word;}else line=n;}lines.push(line);}
  const y=s.captionPosition==="top"?h*0.12:s.captionPosition==="center"?h*0.5:h*0.84;
  lines.forEach((line,i)=>{const ly=y+(i-(lines.length-1)/2)*size*1.3;if(s.captionStyle!=="Minimal"){ctx.fillStyle="rgba(0,0,0,0.65)";const lw=ctx.measureText(line).width;ctx.fillRect((w-lw)/2-size/3,ly-size*0.7,lw+size*2/3,size*1.4);}ctx.fillStyle=s.captionColor;ctx.fillText(line,w/2,ly);});ctx.restore();}
 async audioStream(s:EditSnapshot,media:RenderMedia[],signal:AbortSignal) {
  this.audio=new AudioContext();await this.audio.resume();this.audioDestination=this.audio.createMediaStreamDestination();
  // Decode real source audio once per asset; silent videos need no audio buffer.
  const decoded=new Map<string,AudioBuffer|null>();const nodes:{c:EditClip;buffer:AudioBuffer}[]=[];
  for(const c of s.clips.filter(c=>c.visible&&c.volume>0&&(c.trackId==="audio"||c.trackId==="main"||c.trackId==="overlay"))){const m=media.find(x=>x.id===c.id);if(!m?.source)throw new Error(`Missing audio source: ${c.label}.`);if(!decoded.has(m.source)){const r=await fetch(m.source,{signal});if(!r.ok)throw new Error("Audio source could not be downloaded.");const bytes=await r.arrayBuffer();if(bytes.byteLength>120*1024*1024)throw new Error("Audio source exceeds 120 MB.");try{decoded.set(m.source,await this.audio.decodeAudioData(bytes));}catch{if(c.trackId==="audio")throw new Error(`Unsupported audio: ${c.label}.`);decoded.set(m.source,null);}}
    const buffer=decoded.get(m.source);if(buffer)nodes.push({c,buffer});}
  return {stream:this.audioDestination.stream,start:()=>{const base=this.audio!.currentTime+0.1;for(const {c,buffer} of nodes){const source=this.audio!.createBufferSource(),gain=this.audio!.createGain();source.buffer=buffer;source.playbackRate.value=c.speed;source.connect(gain);gain.connect(this.audioDestination!);const st=base+c.start,end=st+c.duration;gain.gain.setValueAtTime(c.fadeIn?0:c.volume,st);if(c.fadeIn)gain.gain.linearRampToValueAtTime(c.volume,st+Math.min(c.fadeIn,c.duration/2));if(c.fadeOut){gain.gain.setValueAtTime(c.volume,Math.max(st,end-Math.min(c.fadeOut,c.duration/2)));gain.gain.linearRampToValueAtTime(0,end);}source.start(st,c.sourceOffset,Math.min(c.duration*c.speed,Math.max(0,buffer.duration-c.sourceOffset)));this.sources.push(source);}}};
 }
 pause(){for(const item of this.loaded.values())if(item.element instanceof HTMLVideoElement)item.element.pause();}
 dispose(){for(const item of this.loaded.values())if(item.element instanceof HTMLVideoElement){item.element.pause();item.element.removeAttribute("src");item.element.load();}this.loaded.clear();for(const source of this.sources){try{source.stop();}catch{}}this.sources=[];if(this.audio)void this.audio.close();this.audio=null;for(const url of this.blobs)URL.revokeObjectURL(url);this.blobs=[];}
}
export async function renderTimeline(s:EditSnapshot,media:RenderMedia[],settings:RenderSettings,onProgress:(value:number)=>void,signal:AbortSignal):Promise<Blob>{
 const mime=supportedMime();if(!mime)throw new Error("This browser cannot encode WebM. Use a current desktop Chromium browser.");const duration=Math.max(0,...s.clips.map(c=>c.start+c.duration));if(!duration||duration>120)throw new Error("Browser rendering supports projects from 0 to 120 seconds.");if(s.clips.length>40)throw new Error("Browser rendering supports at most 40 clips.");
 const canvas=document.createElement("canvas");Object.assign(canvas,outputSize(s.format,settings.height));const engine=new TimelineRenderer(canvas);let stream:MediaStream|null=null;let recorder:MediaRecorder|null=null;
 try {await engine.load(s,media,signal);const audio=await engine.audioStream(s,media,signal);await engine.frame(s,0,settings.frameX,settings.frameY);stream=canvas.captureStream(settings.fps);for(const track of audio.stream.getAudioTracks())stream.addTrack(track);const chunks:Blob[]=[];recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:settings.bitrate});
 const output=new Promise<Blob>((resolve,reject)=>{recorder!.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder!.onerror=()=>reject(new Error("Video encoding failed."));recorder!.onstop=()=>{if(signal.aborted){reject(new DOMException("Export cancelled","AbortError"));return;}const blob=new Blob(chunks,{type:mime});if(blob.size<128)reject(new Error("The encoder produced an empty file."));else resolve(blob);};});
 recorder.start(250);audio.start();const start=performance.now()+100;onProgress(0);
 await new Promise<void>((resolve,reject)=>{const tick=async()=>{try{if(signal.aborted)throw new DOMException("Export cancelled","AbortError");const time=Math.max(0,(performance.now()-start)/1000);if(time>=duration){resolve();return;}await engine.frame(s,time,settings.frameX,settings.frameY,true);onProgress(Math.min(99,time/duration*100));requestAnimationFrame(()=>void tick());}catch(e){reject(e);}};void tick();});
 recorder.stop();const blob=await output;onProgress(100);return blob;
 }finally{if(recorder&&recorder.state!=="inactive")recorder.stop();stream?.getTracks().forEach(t=>t.stop());engine.dispose();}
}
