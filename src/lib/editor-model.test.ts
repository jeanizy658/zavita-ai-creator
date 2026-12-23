import { describe,it,expect } from "vitest";
import { initialSnapshot, splitClip, trimClip, duplicateClip, deleteEditClip, patchClip, pushHistory, travelHistory, trackSetting, reconcileHistory, parseSrt, toSrt, applyPlan, clipGain, sourceTime, type EditClip } from "./editor-model";
const c:EditClip={id:"a",assetId:"asset",trackId:"main",label:"Source",start:2,duration:8,sourceOffset:1,sourceDuration:20,speed:2,volume:1,visible:true,locked:false,fadeIn:0,fadeOut:0,transition:"none",grade:{brightness:1,contrast:1,saturation:1,exposure:0}};
describe("non destructive timeline",()=>{
 it("splits at playhead and preserves source offsets",()=>{const s=splitClip(initialSnapshot([c]),"a",5,"b"); expect(s.clips.map(x=>[x.duration,x.sourceOffset,x.start])).toEqual([[3,1,2],[5,7,5]]);});
 it("trims actual source and timeline range",()=>{const s=trimClip(initialSnapshot([c]),"a",2,6); expect(s.clips[0]).toMatchObject({sourceOffset:5,start:4,duration:4});});
 it("rejects trim outside source",()=>expect(()=>patchClip(initialSnapshot([c]),"a",{duration:20})).toThrow("source"));
 it("duplicates at end without changing original",()=>{const s=duplicateClip(initialSnapshot([c]),"a","b");expect(s.clips[1]).toMatchObject({start:10,assetId:"asset",sourceOffset:1});expect(s.clips[0]).toEqual(c);});
 it("deletes only a timeline reference",()=>expect(deleteEditClip(initialSnapshot([c]),"a").clips).toEqual([]));
 it("locks prevent modification",()=>{const s=trackSetting(initialSnapshot([c]),"main","locked",true);expect(()=>deleteEditClip(s,"a")).toThrow("Unlock");});
 it("undo and redo recover edits and deleted media",()=>{const h=pushHistory(reconcileHistory(null,[c]),deleteEditClip(initialSnapshot([c]),"a")); const u=travelHistory(h,"undo");expect(u.present.clips).toEqual([c]);expect(travelHistory(u,"redo").present.clips).toEqual([]);});
 it("refresh retains deleted base IDs and merges imports in history",()=>{const h=pushHistory(reconcileHistory(null,[c]),deleteEditClip(initialSnapshot([c]),"a")); const next=reconcileHistory(h,[c,{...c,id:"new"}]);expect(next.present.clips.map(x=>x.id)).toEqual(["new"]);expect(travelHistory(next,"undo").present.clips.map(x=>x.id)).toEqual(["a","new"]);});
 it("failed AI plans cannot partially alter timeline",()=>{const s=initialSnapshot([c]);expect(()=>applyPlan(s,{summary:"x",limitations:[],operations:[{clipId:"unknown",action:"move",start:0,from:null,to:null,preset:null,volume:null,transition:null,reason:""}]})).toThrow();expect(s.clips).toEqual([c]);});
 it("individual fades and speed use true timeline time",()=>{expect(clipGain({...c,fadeIn:2},3)).toBe(0.5);expect(sourceTime(c,5)).toBe(7);});
});
describe("timed captions",()=>{
 it("roundtrips SRT preserving actual timestamps",()=>{const a=parseSrt("1\n00:00:01,250 --> 00:00:03,500\nBonjour\n");expect(a[0]).toMatchObject({start:1.25,end:3.5,text:"Bonjour"});expect(parseSrt(toSrt(a))).toEqual(a);});
 it("rejects reversed timings instead of inventing alignment",()=>expect(()=>parseSrt("1\n00:00:04,000 --> 00:00:02,000\nNo")).toThrow());
});
