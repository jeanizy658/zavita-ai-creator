import { useEffect, useMemo, useRef, useState } from "react";
import { useStudio } from "@/lib/studio-store";
import { Button } from "@/components/ui/button";
import { Eye, EyeOff, GripHorizontal, Music2, Lock, Unlock } from "lucide-react";
import { pushHistory, trackSetting } from "@/lib/editor-model";
import { cn } from "@/lib/utils";
export const TIMELINE_DURATION = 135; // 02:15
export const PX_PER_SECOND = 26;

type Clip = {
  id: string;
  start: number;
  duration: number;
  label?: string | undefined;
  image?: string | undefined;
};

type Track = {
  id: string;
  name: string;
  tint: string;
  clips: Clip[];
  kind?: "audio";
};

const TRACKS: Track[] = [
  { id: "main", name: "Main Video", tint: "var(--brand-blue)", clips: [] },
  { id: "overlay", name: "Overlay", tint: "var(--brand-violet)", clips: [] },
  { id: "photo", name: "Photo", tint: "var(--brand-cyan)", clips: [] },
  { id: "text", name: "Text", tint: "var(--gold)", clips: [] },
  { id: "ai", name: "AI Visual", tint: "var(--brand-violet)", clips: [] },
  { id: "audio", name: "Audio", tint: "var(--brand-cyan)", kind: "audio", clips: [] },
];

export function Timeline({
  playhead,
  onPlayheadChange,
  selectedClip,
  onClipSelect,
}: {
  playhead: number;
  onPlayheadChange: (seconds: number) => void;
  selectedClip: string | null;
  onClipSelect: (id: string) => void;
}) {
  const { timelineMedia, editHistory, saveEditHistory, editSaving } = useStudio();
  const [error,setError]=useState<string|null>(null);
  const [zoom,setZoom]=useState(1);
  const zoomRef=useRef(zoom); zoomRef.current=zoom;
  const pixels=PX_PER_SECOND*zoom;
  const tracks = useMemo(() => TRACKS.map((t) => ({ ...t, clips: timelineMedia.filter((m) => m.trackId === t.id).map((m) => ({ id: m.id, start: m.start ?? 0, duration: m.duration, label: m.label, image: m.image })) })), [timelineMedia]);

  const totalDuration = useMemo(
    () =>
      Math.max(
        10,
        ...tracks.flatMap((t) => t.clips.map((c) => c.start + c.duration)),
      ),
    [tracks],
  );
  const width = totalDuration * pixels;


  const [selectedTrack, setSelectedTrack] = useState("main");

  const laneRef = useRef<HTMLDivElement>(null);

  const setTrack = async(id:string,key:"visible"|"locked",value:boolean)=>{
    if(!editHistory)return;
    try{await saveEditHistory(pushHistory(editHistory,trackSetting(editHistory.present,id as "main",key,value)));setError(null);}catch(e){setError(e instanceof Error?e.message:"Could not save track.");}
  };
  useEffect(()=>{const el=laneRef.current;if(!el)return;
    const wheel=(e:WheelEvent)=>{e.preventDefault();const dy=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?100:1);const next=Math.max(0.25,Math.min(4,zoomRef.current*Math.exp(-dy*0.0015)));const anchor=e.clientX-el.getBoundingClientRect().left;const scroll=(el.scrollLeft+anchor)*next/zoomRef.current-anchor;zoomRef.current=next;setZoom(next);requestAnimationFrame(()=>{el.scrollLeft=scroll;});};
    const pointers=new Map<number,number>();let distance=0;
    const down=(e:PointerEvent)=>{pointers.set(e.pointerId,e.clientX);if(pointers.size===2){const xs=[...pointers.values()];distance=Math.abs((xs[0]??0)-(xs[1]??0));}};
    const move=(e:PointerEvent)=>{if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,e.clientX);if(pointers.size!==2)return;const xs=[...pointers.values()];const d=Math.abs((xs[0]??0)-(xs[1]??0));if(distance>0){const next=Math.max(0.25,Math.min(4,zoomRef.current*d/distance));const anchor=((xs[0]??0)+(xs[1]??0))/2-el.getBoundingClientRect().left;const scroll=(el.scrollLeft+anchor)*next/zoomRef.current-anchor;zoomRef.current=next;setZoom(next);requestAnimationFrame(()=>el.scrollLeft=scroll);}distance=d;};
    const up=(e:PointerEvent)=>{pointers.delete(e.pointerId);distance=0;};el.addEventListener("wheel",wheel,{passive:false});el.addEventListener("pointerdown",down);el.addEventListener("pointermove",move);el.addEventListener("pointerup",up);el.addEventListener("pointercancel",up);return()=>{el.removeEventListener("wheel",wheel);el.removeEventListener("pointerdown",down);el.removeEventListener("pointermove",move);el.removeEventListener("pointerup",up);el.removeEventListener("pointercancel",up);};
  },[]);
  const seek = (clientX: number) => {
    const el = laneRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft;
    onPlayheadChange(Math.max(0, Math.min(totalDuration, x / pixels)));
  };

  const ticks = Array.from({ length: Math.floor(totalDuration / 5) + 1 }, (_, i) => i * 5);

  return (
    <div className="rounded-2xl border border-border bg-surface/60">
      <div className="flex items-center gap-2 border-b border-border p-2 text-xs"><span className="mr-auto text-muted-foreground">Timeline zoom</span><Button size="sm" variant="outline" aria-label="Zoom out timeline" onClick={()=>setZoom(z=>Math.max(0.25,z/1.2))}>−</Button><span>{Math.round(zoom*100)}%</span><Button size="sm" variant="outline" aria-label="Zoom in timeline" onClick={()=>setZoom(z=>Math.min(4,z*1.2))}>+</Button></div>
      {error&&<p role="alert" className="p-2 text-xs text-destructive">{error}</p>}
      <div className="flex">
        {/* Track heads */}
        <div className="w-[104px] shrink-0 border-r border-border">
          <div className="h-7 border-b border-border" />
          {tracks.map((t) => (
            <div
              key={t.id}
              onClick={() => setSelectedTrack(t.id)}
              className={cn(
                "flex h-[52px] items-center gap-1 border-b border-border px-1.5 transition-colors",
                selectedTrack === t.id && "bg-surface-2",
              )}
            >
              <Button variant="ghost"
                disabled={editSaving || !t.clips.length}
                aria-label={`Toggle ${t.name} visibility`}
                onClick={(e) => {
                  e.stopPropagation();
                  void setTrack(t.id,"visible",!timelineMedia.filter(c=>c.trackId===t.id).every(c=>c.visible!==false));
                }}
                className="h-auto shrink-0 p-0 text-muted-foreground transition-colors hover:text-foreground active:scale-90"
              >
                {timelineMedia.filter(c=>c.trackId===t.id).some(c=>c.visible===false) ? (
                  <EyeOff className="size-3.5" strokeWidth={1.7} />
                ) : (
                  <Eye className="size-3.5 text-accent" strokeWidth={1.7} />
                )}
              </Button>
              <span className="min-w-0 flex-1 truncate text-[9px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                {t.name}
              </span>
              <Button variant="ghost" aria-label={`Toggle ${t.name} lock`} disabled={editSaving || !t.clips.length} className="h-auto p-0" onClick={e=>{e.stopPropagation();void setTrack(t.id,"locked",!timelineMedia.filter(c=>c.trackId===t.id).every(c=>c.locked));}}>{timelineMedia.filter(c=>c.trackId===t.id).some(c=>c.locked)?<Lock className="size-3"/>:<Unlock className="size-3"/>}</Button>
            </div>
          ))}
        </div>

        {/* Lanes */}
        <div
          ref={laneRef}
          aria-label="Timeline lanes"
          className="no-scrollbar relative min-w-0 flex-1 touch-none overflow-x-auto"
          onPointerDown={(e) => seek(e.clientX)}
          onPointerMove={(e) => {
            if (e.buttons === 1) seek(e.clientX);
          }}
        >
          <div className="relative" style={{ width }}>
            {/* Ruler */}
            <div className="relative h-7 border-b border-border">
              {ticks.map((s) => (
                <div
                  key={s}
                  className="absolute top-0 h-full border-l border-border/70 pl-1 pt-1 text-[8.5px] tabular-nums text-muted-foreground"
                  style={{ left: s * pixels }}
                >
                  {s % 10 === 0
                    ? `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`
                    : ""}
                </div>
              ))}
            </div>

            {tracks.map((t) => (
              <div
                key={t.id}
                onClick={() => setSelectedTrack(t.id)}
                className={cn(
                  "relative h-[52px] border-b border-border",
                  selectedTrack === t.id && "bg-surface-2/60",
                  timelineMedia.filter(c=>c.trackId===t.id).some(c=>c.visible===false) && "opacity-30",
                )}
              >
                {t.clips.map((c) => (
                  <Button variant="ghost"
                    key={c.id}
                    aria-label={`Select clip ${c.label ?? "Media"}`}
                    onPointerDown={e=>e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedTrack(t.id);
                      onClipSelect(c.id);
                      onPlayheadChange(c.start);
                    }}
                    className={cn(
                      "absolute top-1.5 h-[40px] p-0 overflow-hidden rounded-md border text-left transition-shadow",
                      selectedClip === c.id
                        ? "border-accent shadow-glow-sm"
                        : "border-border-strong",
                    )}
                    style={{
                      left: c.start * pixels,
                      width: Math.max(24, c.duration * pixels - 4),
                      background: `color-mix(in oklab, ${t.tint} 26%, var(--surface))`,
                    }}
                  >
                    {t.kind === "audio" ? (
                      <span className="flex h-full items-center gap-1 px-2 text-[9px] text-accent"><Music2 className="size-3 shrink-0" /><span className="truncate">{c.label}</span></span>
                    ) : c.image ? (
                      <span className="flex h-full">
                        <img
                          src={c.image}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover opacity-90"
                        />
                      </span>
                    ) : (
                      <span className="flex h-full items-center px-1.5 text-[9px] font-semibold text-foreground">
                        <span className="truncate">{c.label}</span>
                      </span>
                    )}
                    {t.id === "text" ? (
                      <span className="absolute inset-0 flex items-center px-1.5 text-[9px] font-semibold text-foreground">
                        <span className="truncate">{c.label}</span>
                      </span>
                    ) : null}
                  </Button>
                ))}
              </div>
            ))}

            {/* Playhead */}
            <div
              className="pointer-events-none absolute top-0 z-20 h-full w-[2px] bg-accent shadow-glow-sm"
              style={{ left: playhead * pixels }}
            >
              <span className="absolute -left-[5px] top-0 size-3 rounded-full bg-accent" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
