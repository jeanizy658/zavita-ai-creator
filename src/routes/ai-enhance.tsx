import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StudioSlider } from "@/components/zavita/StudioSlider";
import { VideoToolWorkspace } from "@/components/zavita/VideoToolWorkspace";
import { ENHANCE_MODES, type EnhanceToolInput } from "@/lib/video-tool-settings";
import { useStudio } from "@/lib/studio-store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/ai-enhance")({
  head: () => ({
    meta: [
      { title: "AI Enhance — ZAVITA" },
      {
        name: "description",
        content: "Upscale, denoise and cinematically grade your clip with ZAVITA AI Enhance.",
      },
      { property: "og:title", content: "AI Enhance — ZAVITA" },
      { property: "og:description", content: "Cinematic AI enhancement for your footage." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AiEnhanceScreen,
});

function AiEnhanceScreen() {
  const studio = useStudio();
  const [settings, setSettings] = useState<EnhanceToolInput>({ operation: "enhance", sourceVideoAssetId: null, mode: studio.enhanceMode, intensity: studio.enhanceIntensity, projectId: studio.projectId, duration: 5, ratio: "9:16", resolution: "720p" });
  return <VideoToolWorkspace title="AI Enhance" subtitle="Cinematic upgrade" heading="AI Video Enhancement" description="Restore your own footage with AI-assisted denoising, detail and color refinement. This creates an edited clip; it is not a lossless upscale and fidelity must be checked against the original." settings={settings} onChange={value => { if (value.operation === "enhance") setSettings(value); }} actionLabel="Enhance with AI" controls={busy => <section className="surface-card p-4">
    <p className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Enhancement mode</p>
    <div className="mt-3 grid grid-cols-3 gap-2">{ENHANCE_MODES.map(mode => <Button key={mode} variant="outline" disabled={busy} aria-pressed={settings.mode === mode} onClick={() => { setSettings(s => ({ ...s, mode })); studio.setEnhanceMode(mode); }} className={cn("text-xs", settings.mode === mode && "border-accent text-accent")}>{mode}</Button>)}</div>
    <div className="mt-5"><StudioSlider label="Intensity" value={settings.intensity} onChange={intensity => { if (!busy) { setSettings(s => ({ ...s, intensity })); studio.setEnhanceIntensity(intensity); } }} suffix="" /></div>
    <Button variant="outline" disabled={busy} className="mt-4 w-full" onClick={() => { setSettings(s => ({ ...s, mode: "Balanced", intensity: 50 })); studio.setEnhanceMode("Balanced"); studio.setEnhanceIntensity(50); }}><RotateCcw />Reset</Button>
  </section>} />;
}
