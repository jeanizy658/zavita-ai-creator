import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { VideoToolWorkspace } from "@/components/zavita/VideoToolWorkspace";
import { BACKGROUND_MODES, BACKGROUND_PRESETS, BLUR_STRENGTHS, type BackgroundToolInput } from "@/lib/video-tool-settings";
import { useStudio } from "@/lib/studio-store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/ai-background")({
  head: () => ({
    meta: [
      { title: "AI Background — ZAVITA" },
      {
        name: "description",
        content: "Blur or replace your video background with cinematic AI environments in ZAVITA.",
      },
      { property: "og:title", content: "AI Background — ZAVITA" },
      { property: "og:description", content: "Blur or generate a new background with AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AiBackgroundScreen,
});

function AiBackgroundScreen() {
  const studio = useStudio();
  const [settings, setSettings] = useState<BackgroundToolInput>({ operation: "background", sourceVideoAssetId: null, mode: "REMOVE", blurStrength: studio.blurStrength, backgroundPrompt: studio.backgroundPrompt, preset: null, projectId: studio.projectId, duration: 5, ratio: "9:16", resolution: "720p" });
  return <VideoToolWorkspace title="AI Background" subtitle="Remove, blur or replace" heading="AI Background Studio" description="Edit the background of your own video while preserving the foreground subject. Removal produces a solid neutral background, not a transparent video. Check edges and subject fidelity in the actual result." settings={settings} onChange={value => { if (value.operation === "background") setSettings(value); }} actionLabel="Process background" controls={busy => <>
    <div className="grid grid-cols-3 gap-2">{BACKGROUND_MODES.map(mode => <Button key={mode} variant="outline" disabled={busy} aria-pressed={settings.mode === mode} onClick={() => setSettings(s => ({ ...s, mode }))} className={cn("text-xs", settings.mode === mode && "border-accent text-accent")}>{mode === "REMOVE" ? "Remove" : mode === "BLUR" ? "Blur" : "Replace"}</Button>)}</div>
    {settings.mode === "BLUR" && <div className="mt-3 grid grid-cols-2 gap-2">{BLUR_STRENGTHS.map(blurStrength => <Button key={blurStrength} variant="outline" disabled={busy} aria-pressed={settings.blurStrength === blurStrength} onClick={() => setSettings(s => ({ ...s, blurStrength }))} className={cn("text-xs", settings.blurStrength === blurStrength && "border-accent text-accent")}>{blurStrength}</Button>)}</div>}
    {settings.mode === "REPLACE" && <section className="mt-5 surface-card p-4"><p className="text-[11px] font-bold uppercase text-muted-foreground">Background presets</p><div className="mt-3 grid grid-cols-2 gap-2">{BACKGROUND_PRESETS.map(preset => <Button key={preset.id} variant="outline" disabled={busy} aria-pressed={settings.preset === preset.id} onClick={() => setSettings(s => ({ ...s, preset: preset.id, backgroundPrompt: "" }))} className={cn("h-auto whitespace-normal text-xs", settings.preset === preset.id && "border-accent text-accent")}>{preset.name}</Button>)}</div><label htmlFor="bg-prompt" className="mt-4 block text-[11px] font-bold uppercase text-muted-foreground">Describe your background</label><textarea id="bg-prompt" rows={3} value={settings.backgroundPrompt} maxLength={500} disabled={busy} onChange={event => setSettings(s => ({ ...s, backgroundPrompt: event.target.value, preset: null }))} className="mt-2 w-full rounded-xl border border-border bg-surface p-3 text-[13px] outline-none focus:border-accent" placeholder="Modern luxury office" /></section>}
  </>} />;
}
