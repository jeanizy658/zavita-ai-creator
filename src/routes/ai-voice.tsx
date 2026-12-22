import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Clapperboard, Download, Loader2, Mic, RefreshCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModuleHeader } from "@/components/zavita/ModuleHeader";
import { useAuth } from "@/lib/auth";
import { useStudio } from "@/lib/studio-store";
import { generateVoice, saveGeneratedVoice, transcribeVoice } from "@/lib/voice.functions";
import { VOICE_LANGUAGES, VOICE_PROFILES, voiceInput, type VoiceSettings } from "@/lib/voice-settings";
import { appendAssets, attachAssetToProject, listAssets, uploadAsset, type Asset } from "@/lib/data";
import { signedUrl } from "@/lib/storage";
import { formatDuration, probeDuration } from "@/lib/media";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/ai-voice")({ head: () => ({ meta: [
  { title: "AI Voice — ZAVITA" }, { name: "description", content: "Generate real voiceovers or transcribe and revoice your recordings with private ZAVITA storage." },
  { property: "og:title", content: "AI Voice — ZAVITA" }, { property: "og:description", content: "Create, play and save real AI narration for your videos." },
  { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
] }), component: AiVoiceScreen });

function AiVoiceScreen() {
  const { user, loading } = useAuth(); const studio = useStudio(); const navigate = useNavigate(); const cache = useQueryClient();
  const generate = useServerFn(generateVoice); const save = useServerFn(saveGeneratedVoice); const transcribe = useServerFn(transcribeVoice);
  const generation = useMutation({ mutationFn: generate }); const saving = useMutation({ mutationFn: save }); const transcription = useMutation({ mutationFn: transcribe });
  const [settings, setSettings] = useState<VoiceSettings>({ script: "", profile: "natural", language: "fr", projectId: null });
  const [selected, setSelected] = useState<string | null>(null); const [sourceId, setSourceId] = useState(""); const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null); const [notice, setNotice] = useState<string | null>(null);
  const request = useRef<{ key: string; id: string } | null>(null); const transcriptRequest = useRef<{ key: string; id: string } | null>(null);
  const lock = useRef(false); const input = useRef<HTMLInputElement>(null); const account = useRef(user?.id); account.current = user?.id;
  useEffect(() => { setSelected(null); setSourceId(""); setError(null); setNotice(null); request.current = null; transcriptRequest.current = null; }, [user?.id]);
  const query = useQuery({ queryKey: ["voice-workspace", user?.id], enabled: Boolean(user), retry: false, queryFn: async () => {
    const [assets, jobs] = await Promise.all([listAssets(), supabase.from("ai_jobs").select("*").eq("type", "generateVoice").order("created_at", { ascending: false }).limit(30)]);
    if (jobs.error) throw new Error(jobs.error.message);
    const urls = await Promise.all(assets.filter(a => a.mime_type?.startsWith("audio/")).map(async a => [a.id, await signedUrl(a.storage_path)] as const));
    return { assets, jobs: jobs.data, urls: Object.fromEntries(urls.filter((p): p is readonly [string, string] => Boolean(p[1]))) };
  } });
  const workspace = query.data; const current = workspace?.jobs.find(j => j.id === selected);
  const asset = workspace?.assets.find(a => a.id === selected && a.type === "VOICE");
  const pending = busy || generation.isPending || saving.isPending || transcription.isPending;
  const refresh = () => cache.invalidateQueries({ queryKey: ["voice-workspace", user?.id] });
  const finalize = async (jobId: string) => {
    const path = `${user!.id}/generated-voice/${jobId}.mp3`; const url = await signedUrl(path);
    if (!url) throw new Error("Private audio unavailable. Retry saving; do not generate again.");
    const response = await fetch(url); if (!response.ok) throw new Error("Private audio could not be read. Retry saving.");
    const duration = await probeDuration(new File([await response.blob()], "voice.mp3", { type: "audio/mpeg" }), "audio");
    if (!duration || !Number.isFinite(duration)) throw new Error("Audio duration could not be read. Retry saving; no new generation is needed.");
    return saving.mutateAsync({ data: { jobId, duration } });
  };
  const create = async () => {
    if (!user || lock.current) return;
    const key = JSON.stringify(settings); if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    const valid = voiceInput.safeParse({ ...settings, projectId: settings.projectId ?? studio.projectId, requestId: request.current.id });
    if (!valid.success) { setError(valid.error.issues[0]?.message ?? "Check your script."); return; }
    const identity = user.id; lock.current = true; setError(null); setNotice(null);
    try {
      const result = await generation.mutateAsync({ data: valid.data });
      if (account.current !== identity) return;
      setSelected(result.jobId); await refresh();
      try { await finalize(result.jobId); setNotice("Voice saved privately. You can play, download or add it to your project."); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "Voice generated; saving failed. Retry saving without regenerating."); }
      await refresh();
    } catch (cause) { if (account.current === identity) setError(cause instanceof Error ? cause.message : "Voice generation failed."); }
    finally { lock.current = false; }
  };
  const restore = async () => {
    if (!user || !sourceId || lock.current) return;
    lock.current = true; setError(null); setNotice(null);
    const key = `${sourceId}:${settings.language}`; if (transcriptRequest.current?.key !== key) transcriptRequest.current = { key, id: crypto.randomUUID() };
    try {
      const result = await transcription.mutateAsync({ data: { requestId: transcriptRequest.current.id, assetId: sourceId, language: settings.language } });
      setSettings(s => ({ ...s, script: result.text.slice(0, 500) }));
      setNotice(result.text.length > 500 ? "Transcript loaded: first 500 characters. Use short sections for narration." : "Transcript ready. Review the words, then generate a new narration.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Transcription failed."); }
    finally { lock.current = false; }
  };
  const upload = async (file: File) => {
    if (!user || lock.current) return;
    if (!file.type.startsWith("audio/") || file.size < 1024 || file.size > 25 * 1024 * 1024) { setError("Select a supported audio recording between 1 KB and 25 MB."); return; }
    lock.current = true; setBusy(true); setError(null);
    try { const source = await uploadAsset({ userId: user.id, file, onState: state => { if (state.status === "UPLOADING") setNotice(`Uploading ${state.progress}%`); } }); setSourceId(source.id); setNotice("Recording saved privately. It has not been transcribed yet."); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Upload failed."); }
    finally { lock.current = false; setBusy(false); if (input.current) input.current.value = ""; }
  };
  const action = async (kind: "download" | "editor", item: Asset) => {
    if (!user || lock.current) return; lock.current = true; setBusy(true); setError(null);
    try {
      if (kind === "download") { const url = await signedUrl(item.storage_path); if (!url) throw new Error("Saved voice unavailable."); const response = await fetch(url); if (!response.ok) throw new Error("Download failed."); const local = URL.createObjectURL(await response.blob()); const a = document.createElement("a"); a.href = local; a.download = item.name; a.click(); setTimeout(() => URL.revokeObjectURL(local), 1000); }
      else { if (!item.duration || item.duration <= 0) throw new Error("Voice duration is not verified."); const id = await studio.ensureProject(); await attachAssetToProject(item.id, id); const clips = await supabase.from("timeline_clips").select("id").eq("project_id", id).eq("asset_id", item.id).eq("track_type", "AUDIO"); if (clips.error) throw new Error(clips.error.message); if (!clips.data.length) await appendAssets(user.id, id, [{ assetId: item.id, track: "AUDIO", duration: item.duration, label: item.name }]); await studio.openProject(id); await navigate({ to: "/editor" }); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Action failed."); }
    finally { lock.current = false; setBusy(false); }
  };
  return <div className="min-h-[100dvh] bg-background pb-10"><ModuleHeader title="AI Voice" subtitle="Real studio narration" /><main className="mx-auto grid max-w-[1000px] gap-7 px-4 pt-5 md:grid-cols-2">
    <section className="min-w-0"><h1 className="text-xl font-bold">AI <span className="text-gradient">Voice Studio</span></h1><p className="mt-2 text-xs leading-relaxed text-muted-foreground">Create a voiceover with ElevenLabs, or transcribe a recording and revoice its words. Revoicing creates new narration; it does not denoise the original voice or clone its speaker.</p>
      <section className="mt-5 surface-card p-4"><p className="text-[11px] font-bold uppercase text-muted-foreground">Original recording · optional</p><input ref={input} hidden type="file" accept="audio/mpeg,audio/wav,audio/webm,audio/mp4,audio/ogg" onChange={e => { const f = e.target.files?.[0]; if (f) void upload(f); }} /><Button variant="outline" className="mt-3 w-full" disabled={!user || pending} onClick={() => input.current?.click()}><Upload />Upload recording</Button>
      <label htmlFor="voice-source" className="mt-3 block text-xs text-muted-foreground">My audio recordings</label><select id="voice-source" value={sourceId} disabled={!user || pending} onChange={e => setSourceId(e.target.value)} className="mt-2 h-11 w-full rounded-xl border border-border bg-surface px-3 text-xs"><option value="">Select a recording</option>{workspace?.assets.filter(a => a.mime_type?.startsWith("audio/")).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      {sourceId && workspace?.urls[sourceId] && <audio src={workspace.urls[sourceId]} controls preload="none" className="mt-3 w-full" aria-label="Original recording" />}
      <Button variant="outline" disabled={!sourceId || pending || !user} onClick={() => void restore()} className="mt-3 w-full">{transcription.isPending && <Loader2 className="animate-spin" />}Transcribe recording</Button></section>
      <section className="mt-5 surface-card p-4"><div className="flex justify-between text-[11px]"><label htmlFor="voice-script" className="font-bold uppercase text-muted-foreground">Narration script</label><span className="text-accent">{settings.script.length}/500</span></div><textarea id="voice-script" rows={5} maxLength={500} value={settings.script} disabled={pending} onChange={e => setSettings(s => ({ ...s, script: e.target.value }))} className="mt-2 w-full rounded-xl border border-border bg-surface p-3 text-[13px] outline-none focus:border-accent" placeholder="Write the words you want your voiceover to say…" />
      <label htmlFor="voice-language" className="mt-4 block text-xs text-muted-foreground">Language</label><select id="voice-language" value={settings.language} disabled={pending} onChange={e => setSettings(s => ({ ...s, language: e.target.value as VoiceSettings["language"] }))} className="mt-2 h-11 w-full rounded-xl border border-border bg-surface px-3 text-xs">{VOICE_LANGUAGES.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
      <p className="mt-5 text-[11px] font-bold uppercase text-muted-foreground">Voice delivery</p><div className="mt-3 space-y-2">{VOICE_PROFILES.map(profile => <Button key={profile.id} variant="outline" disabled={pending} aria-pressed={settings.profile === profile.id} onClick={() => setSettings(s => ({ ...s, profile: profile.id }))} className={cn("h-auto w-full justify-start whitespace-normal text-left", settings.profile === profile.id && "border-accent text-accent")}><span><span className="block text-xs font-semibold">{profile.name}</span><span className="block text-[10px] text-muted-foreground">{profile.description}</span></span></Button>)}</div><p className="mt-2 text-[10px] text-muted-foreground">These profiles change delivery of the same licensed voice, not speaker identity.</p></section>
      {!user && !loading ? <Button asChild className="mt-5 h-12 w-full bg-gradient-brand"><Link to="/auth">Sign in to use AI Voice</Link></Button> : <Button disabled={pending || loading} onClick={() => void create()} className="mt-5 h-12 w-full bg-gradient-brand">{generation.isPending ? <Loader2 className="animate-spin" /> : <Mic />}Generate voiceover</Button>}
      <p className="mt-2 text-center text-[10px] text-muted-foreground">Generation consumes workspace AI credits. Replay and download use the saved audio.</p>
      {(error || query.error) && <p role="alert" className="mt-3 break-words text-xs text-destructive">{error ?? query.error?.message}</p>}{notice && <p role="status" className="mt-3 text-xs text-accent">{notice}</p>}
    </section><section className="min-w-0"><section className="surface-card p-5"><h2 className="text-[11px] font-bold uppercase text-muted-foreground">Voice result</h2>{asset && workspace?.urls[asset.id] ? <><audio key={asset.id} src={workspace.urls[asset.id]} controls preload="metadata" aria-label="Generated narration" className="mt-5 w-full" /><p className="mt-3 text-xs text-accent">Saved privately · {formatDuration(asset.duration)}</p><div className="mt-4 grid grid-cols-2 gap-2"><Button variant="outline" disabled={pending} onClick={() => void action("download", asset)}><Download />Download</Button><Button disabled={pending} onClick={() => void action("editor", asset)} className="bg-gradient-brand"><Clapperboard />Add to Editor</Button></div></> : <p className="mt-5 text-xs text-muted-foreground">{generation.isPending ? "Generating real narration…" : current?.status === "PROCESSING" ? "Audio generated. Finalize its private save without generating again." : "Your real generated audio will appear here."}</p>}
      {current?.error && <p role="alert" className="mt-3 text-xs text-destructive">{current.error}</p>}{current?.status === "PROCESSING" && <Button variant="outline" disabled={pending} className="mt-4 w-full" onClick={() => { if (!user || lock.current) return; lock.current = true; void finalize(current.id).then(() => refresh()).catch(e => setError(e instanceof Error ? e.message : "Saving failed.")).finally(() => { lock.current = false; }); }}>Retry saving · no new generation</Button>}
      </section><div className="mb-3 mt-7 flex items-center justify-between"><h2 className="text-[11px] font-bold uppercase text-muted-foreground">Voice history</h2><Button variant="ghost" size="sm" disabled={!user || query.isFetching} onClick={() => void refresh()}><RefreshCw />Refresh</Button></div>{!workspace?.jobs.length && <p className="text-xs text-muted-foreground">No voice generations yet.</p>}<div className="space-y-2">{workspace?.jobs.map(job => <Button key={job.id} variant="outline" className={cn("h-auto w-full justify-start whitespace-normal text-left", selected === job.id && "border-accent")} onClick={() => { setSelected(job.id); setError(null); }}><span className="min-w-0"><span className="block text-xs">AI narration · {new Date(job.created_at).toLocaleDateString()}</span><span className="block text-[10px] text-muted-foreground">{job.status}</span></span></Button>)}</div></section>
  </main></div>;
}
