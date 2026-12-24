import { useEffect, useRef, useState } from "react";
import { TimelineRenderer, outputSize, type RenderMedia } from "@/lib/editor-render";
import type { EditSnapshot } from "@/lib/editor-model";
export function ProductionPreview({snapshot,media,time,playing,onTime,onEnded,frameX=0.5,frameY=0.5}:{snapshot:EditSnapshot;media:RenderMedia[];time:number;playing:boolean;onTime:(t:number)=>void;onEnded:()=>void;frameX?:number;frameY?:number}){
 const canvas=useRef<HTMLCanvasElement>(null),engine=useRef<TimelineRenderer|null>(null),timeRef=useRef(time),callbacks=useRef({onTime,onEnded});callbacks.current={onTime,onEnded};timeRef.current=time;
 const [ready,setReady]=useState(false),[error,setError]=useState<string|null>(null);
 useEffect(()=>{const el=canvas.current;if(!el)return;setReady(false);setError(null);const control=new AbortController(),renderer=new TimelineRenderer(el);engine.current=renderer;Object.assign(el,outputSize(snapshot.format,720));
 void renderer.load(snapshot,media,control.signal).then(async()=>{if(control.signal.aborted)return;await renderer.frame(snapshot,timeRef.current,frameX,frameY);setReady(true);}).catch(e=>{if(!control.signal.aborted)setError(e instanceof Error?e.message:"Preview unavailable.");});
 return()=>{control.abort();renderer.dispose();engine.current=null;};},[snapshot,media]);
 useEffect(()=>{if(ready&&!playing)void engine.current?.frame(snapshot,time,frameX,frameY).catch(e=>setError(e.message));},[time,frameX,frameY,ready,playing,snapshot]);
 useEffect(()=>{if(!ready||!playing)return;const control=new AbortController();let raf=0;const origin=timeRef.current;const duration=Math.max(0,...snapshot.clips.map(c=>c.start+c.duration));const start=performance.now();
 const tick=async()=>{if(control.signal.aborted)return;try{const t=Math.min(duration,origin+(performance.now()-start)/1000);await engine.current?.frame(snapshot,t,frameX,frameY,true);callbacks.current.onTime(t);if(t>=duration){callbacks.current.onEnded();return;}raf=requestAnimationFrame(()=>void tick());}catch(e){setError(e instanceof Error?e.message:"Playback failed.");callbacks.current.onEnded();}};
 void tick();return()=>{control.abort();cancelAnimationFrame(raf);engine.current?.pause();};},[playing,ready,snapshot,frameX,frameY]);
 return <div className="relative bg-background"><canvas ref={canvas} aria-label="Edited video preview" className="mx-auto max-h-[480px] w-full object-contain" style={{aspectRatio:snapshot.format.replace(":","/")}} />{!ready&&!error&&<p className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">Loading source media…</p>}{error&&<p role="alert" className="p-3 text-xs text-destructive">{error}</p>}</div>;
}
