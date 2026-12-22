import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Clapperboard, Download, Image as ImageIcon, Loader2, Plus, RefreshCw, Sparkles, Upload, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BottomNavigation } from "@/components/zavita/BottomNavigation";
import { ModuleHeader } from "@/components/zavita/ModuleHeader";
import { useAuth } from "@/lib/auth";
import { useStudio } from "@/lib/studio-store";
import { resumeVideoService, submitToolVideo, syncVideos } from "@/lib/video.functions";
import { TOOL_VIDEO_RESOLUTIONS, toolOperation, toolVideoInput, type ToolVideoInput } from "@/lib/video-tool-settings";
import { VIDEO_RATIOS } from "@/lib/video-settings";
import { appendAssets, attachAssetToProject, listAssets, listProjects, uploadAsset, type Asset, type Project } from "@/lib/data";
import { signedUrl } from "@/lib/storage";
import { formatDuration } from "@/lib/media";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { cn } from "@/lib/utils";

type Job = Database["public"]["Tables"]["video_jobs"]["Row"];
type Props = {
  title: string;
  subtitle: string;
  heading: string;
  description: string;
  settings: ToolVideoInput;
  onChange: (settings: ToolVideoInput) => void;
  controls: (busy: boolean) => ReactNode;
  actionLabel: string;
};

const stateLabels: Record<string, string> = { QUEUED: "Waiting in queue", SUBMITTING: "Preparing request", GENERATING: "AI processing in progress", SAVING: "Processing · saving privately", COMPLETED: "Completed", FAILED: "Failed" };

export function VideoToolWorkspace({ title, subtitle, heading, description, settings, onChange, controls, actionLabel }: Props) {
  const { user, loading } = useAuth();
  const studio = useStudio();
  const navigate = useNavigate();
  const submit = useServerFn(submitToolVideo);
  const sync = useServerFn(syncVideos);
  const resume = useServerFn(resumeVideoService);
  const submitting = useMutation({ mutationFn: submit });
  const resuming = useMutation({ mutationFn: resume });
  const identity = useRef(user?.id); identity.current = user?.id;
  const operation = settings.operation;
  const sourceId = operation === "avatar" ? settings.sourceImageAssetId : settings.sourceVideoAssetId;
  const [jobs, setJobs] = useState<Job[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const lock = useRef(false);
  const syncLock = useRef(false);
  const request = useRef<{ key: string; id: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const current = jobs.find((job) => job.id === selected);
  const result = assets.find((asset) => asset.id === current?.asset_id);
  const source = assets.find((asset) => asset.id === sourceId);
  const active = current && !["COMPLETED", "FAILED"].includes(current.state);
  const isAvatar = operation === "avatar";
  const allowed = isAvatar ? ["image/png", "image/jpeg", "image/webp"] : ["video/mp4", "video/webm"];
  const maximum = isAvatar ? 10 * 1024 * 1024 : 50 * 1024 * 1024;
  const sources = assets.filter((asset) => allowed.includes(asset.mime_type ?? "") && (asset.size ?? 0) <= maximum);

  const loadMedia = useCallback(async () => {
    const account = identity.current;
    const [media, savedProjects] = await Promise.all([listAssets(), listProjects()]);
    const mediaUrls = await Promise.all(media.map(async (item) => [item.id, await signedUrl(item.storage_path)] as const));
    const thumbUrls = await Promise.all(media.map(async (item) => [item.id, await signedUrl(item.thumbnail_url)] as const));
    if (identity.current !== account) return;
    setAssets(media);
    setProjects(savedProjects);
    setUrls(Object.fromEntries(mediaUrls.filter((entry): entry is readonly [string, string] => Boolean(entry[1]))));
    setThumbs(Object.fromEntries(thumbUrls.filter((entry): entry is readonly [string, string] => Boolean(entry[1]))));
  }, []);

  const refresh = useCallback(async () => {
    if (syncLock.current) return;
    syncLock.current = true;
    const account = identity.current;
    try {
      const result = await sync();
      if (identity.current !== account) return;
      setJobs(result.jobs.filter((job) => toolOperation(job.request) === operation));
      setBlocked(result.blocked);
      await loadMedia();
    } catch (cause) {
      if (identity.current === account) setError(cause instanceof Error ? cause.message : "Processing status is unavailable.");
    } finally {
      syncLock.current = false;
    }
  }, [sync, loadMedia, operation]);

  useEffect(() => {
    setJobs([]); setAssets([]); setUrls({}); setThumbs({}); setSelected(null); setError(null); setBlocked(null); setNotice(null); request.current = null;
    if (!user) return;
    void refresh();

  }, [user?.id, operation, refresh]);

  useEffect(() => {
    if (!user || !jobs.some(job => !["COMPLETED", "FAILED"].includes(job.state))) return;
    const timer = setInterval(() => void refresh(), 8000);
    return () => clearInterval(timer);
  }, [user?.id, jobs, refresh]);

  useEffect(() => {
    if (studio.projectId && settings.projectId !== studio.projectId) onChange({ ...settings, projectId: studio.projectId });
  }, [studio.projectId]);

  useEffect(() => {
    if (!selected && jobs.length) setSelected(jobs[0]?.id ?? null);
  }, [jobs, selected]);

  const generate = async () => {
    if (lock.current || !user) return;
    const valid = toolVideoInput.safeParse(settings);
    if (!valid.success) { setError(valid.error.issues[0]?.message ?? "Check your settings."); return; }
    lock.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      const key = JSON.stringify(valid.data);
      if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
      const account = identity.current;
      const job = await submitting.mutateAsync({ data: { requestId: request.current.id, settings: valid.data } });
      if (identity.current !== account) return;
      request.current = null;
      setSelected(job.id);
      setJobs((rows) => [job, ...rows.filter((row) => row.id !== job.id)]);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Request failed. Your settings are preserved.");
    } finally {
      lock.current = false; setBusy(false);
    }
  };

  const upload = async (file: File) => {
    if (!user || lock.current) return;
    if (!allowed.includes(file.type) || file.size > maximum) {
      setError(isAvatar ? "Select a PNG, JPEG or WebP portrait under 10 MB." : "Select an MP4 or WebM video under 50 MB.");
      return;
    }
    lock.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      const asset = await uploadAsset({ userId: user.id, file, onState: (state) => setUploadStatus(state.status === "UPLOADING" ? `Uploading ${state.progress}%` : state.status === "IDLE" || state.status === "READY" || state.status === "FAILED" ? null : "Preparing media…") });
      if (isAvatar) onChange({ ...settings, sourceImageAssetId: asset.id });
      else onChange({ ...settings, sourceVideoAssetId: asset.id });
      await loadMedia();
      setNotice("Source saved privately in your library.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Source upload failed.");
    } finally {
      lock.current = false; setBusy(false); setUploadStatus(null);
      if (input.current) input.current.value = "";
    }
  };

  const action = async (kind: "download" | "project" | "editor") => {
    if (!result || !user || lock.current) return;
    lock.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      const url = await signedUrl(result.storage_path);
      if (!url) throw new Error("Saved video unavailable.");
      if (kind === "download") {
        const response = await fetch(url);
        if (!response.ok) throw new Error("Download failed.");
        const local = URL.createObjectURL(await response.blob());
        const anchor = document.createElement("a"); anchor.href = local; anchor.download = result.name; anchor.click();
        setTimeout(() => URL.revokeObjectURL(local), 1000);
      } else {
        if (!(result.duration && result.duration > 0)) throw new Error("The saved video has no verified duration. Reopen it before adding it to a project.");
        const projectId = settings.projectId || await studio.ensureProject();
        await attachAssetToProject(result.id, projectId);
        if (kind === "editor") {
          const clips = await supabase.from("timeline_clips").select("id").eq("project_id", projectId).eq("asset_id", result.id).eq("track_type", "MAIN");
          if (clips.error) throw new Error(clips.error.message);
          if (!clips.data.length) await appendAssets(user.id, projectId, [{ assetId: result.id, track: "MAIN", duration: result.duration, label: result.name }]);
          await studio.openProject(projectId);
          await navigate({ to: "/editor" });
        } else {
          setNotice("Video added to your project."); await loadMedia();
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Action failed.");
    } finally {
      lock.current = false; setBusy(false);
    }
  };

  const reopen = (job: Job) => {
    const parsed = toolVideoInput.safeParse(job.request);
    if (!parsed.success || parsed.data.operation !== operation) { setError("This processing request cannot be reopened."); return; }
    onChange(parsed.data); setSelected(job.id); setError(null); setNotice(null); request.current = null;
  };

  const selectClass = "mt-2 h-11 w-full rounded-lg border border-border bg-surface px-3 text-[13px] text-foreground outline-none focus:border-accent";
  return <div className="min-h-[100dvh] bg-background pb-32">
    <ModuleHeader title={title} subtitle={subtitle} />
    <main className="mx-auto grid max-w-[1000px] gap-7 px-4 pt-5 md:grid-cols-2">
      <section className="min-w-0">
        <h1 className="text-xl font-bold">{heading}</h1>
        <p className="mb-5 mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
        <input ref={input} type="file" accept={allowed.join(",")} hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
        <Button variant="outline" disabled={!user || busy} onClick={() => input.current?.click()} className="w-full border-dashed border-accent/60"><Upload />{isAvatar ? "Upload portrait" : "Upload source video"}</Button>
        {uploadStatus && <p role="status" className="mt-2 text-xs text-accent">{uploadStatus}</p>}
        <p className="mb-2 mt-5 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{isAvatar ? "My portraits" : "My source videos"}</p>
        {user && !sources.length && <p className="text-xs text-muted-foreground">No compatible {isAvatar ? "portraits" : "videos"} in your library yet.</p>}
        <div className="grid max-h-52 grid-cols-3 gap-2 overflow-y-auto">
          {sources.map((asset) => <Button key={asset.id} variant="outline" aria-label={`Select ${asset.name}`} aria-pressed={sourceId === asset.id} onClick={() => {
            if (isAvatar) onChange({ ...settings, sourceImageAssetId: asset.id });
            else onChange({ ...settings, sourceVideoAssetId: asset.id });
            setError(null);
          }} className={cn("h-24 overflow-hidden p-0", sourceId === asset.id && "border-accent shadow-glow-sm")}>
            {thumbs[asset.id] || (isAvatar && urls[asset.id]) ? <img src={(isAvatar ? urls[asset.id] : thumbs[asset.id]) ?? thumbs[asset.id]} alt={asset.name} loading="lazy" className="size-full object-cover" /> : <span className="flex size-full flex-col items-center justify-center gap-1 p-1 text-[9px] text-muted-foreground">{isAvatar ? <ImageIcon /> : <Clapperboard />}<span className="line-clamp-2 break-all">{asset.name}</span></span>}
          </Button>)}
        </div>
        <div className="mt-5">{controls(busy)}</div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <label className="text-xs text-muted-foreground">Output duration<select aria-label="Output duration" value={settings.duration} disabled={busy} onChange={(event) => onChange({ ...settings, duration: Number(event.target.value) })} className={selectClass}>{[3, 4, 5, 6, 7, 8, 9, 10].map((value) => <option key={value} value={value}>{value} seconds</option>)}</select></label>
          <label className="text-xs text-muted-foreground">Resolution<select aria-label="Output resolution" value={settings.resolution} disabled={busy} onChange={(event) => onChange({ ...settings, resolution: event.target.value as ToolVideoInput["resolution"] })} className={selectClass}>{TOOL_VIDEO_RESOLUTIONS.map((value) => <option key={value}>{value}</option>)}</select></label>
        </div>
        <p className="mb-2 mt-5 text-[11px] font-bold uppercase text-muted-foreground">Aspect ratio</p>
        <div className="grid grid-cols-2 gap-2">{VIDEO_RATIOS.map((ratio) => <Button key={ratio} variant="outline" disabled={busy} aria-pressed={settings.ratio === ratio} onClick={() => onChange({ ...settings, ratio })} className={cn("text-xs", settings.ratio === ratio && "border-accent text-accent")}>{ratio} · {ratio === "9:16" ? "Portrait" : "Landscape"}</Button>)}</div>
        <label htmlFor={`${operation}-project`} className="mt-5 block text-[11px] font-bold uppercase text-muted-foreground">Project</label>
        <select id={`${operation}-project`} value={settings.projectId ?? ""} disabled={busy} onChange={(event) => onChange({ ...settings, projectId: event.target.value || null })} className={selectClass}><option value="">Media library</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</select>
        {!user && !loading ? <Button asChild className="mt-5 h-12 w-full bg-gradient-brand"><Link to="/auth">Sign in to use {title}</Link></Button> : <Button disabled={busy || loading || Boolean(blocked)} onClick={() => void generate()} className="mt-5 h-12 w-full bg-gradient-brand">{busy ? <Loader2 className="animate-spin" /> : operation === "enhance" ? <Wand2 /> : <Sparkles />}{actionLabel}</Button>}
        <p className="mt-2 text-center text-[10px] leading-relaxed text-muted-foreground">Processing starts only when you press the button. Provider usage may consume workspace credits.</p>
        {error && <p role="alert" className="mt-3 break-words text-xs text-destructive">{error}</p>}
        {notice && <p role="status" className="mt-3 text-xs text-accent">{notice}</p>}
        {blocked && <div className="mt-3"><p role="alert" className="break-words text-xs text-destructive">{blocked}</p><Button variant="outline" className="mt-2" onClick={() => void resuming.mutateAsync(undefined).then(() => refresh()).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not resume service."))}>Resume after access is restored</Button></div>}
      </section>
      <section className="min-w-0">
        <div className="flex aspect-[9/10] items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface">
          {result && urls[result.id] ? <video key={result.id} src={urls[result.id]} controls playsInline preload="metadata" className="max-h-full w-full" aria-label={`${title} result`} onError={() => setError("The saved video could not be played. Try downloading it.")} /> : source && urls[source.id] ? isAvatar ? <img src={urls[source.id]} alt="Selected portrait" className="max-h-full w-full object-contain" /> : <video key={source.id} src={urls[source.id]} controls playsInline preload="metadata" className="max-h-full w-full" aria-label="Source video" /> : <div className="px-4 text-center">{isAvatar ? <ImageIcon className="mx-auto size-10 text-muted-foreground" /> : <Clapperboard className="mx-auto size-10 text-muted-foreground" />}<p className="mt-4 text-xs text-muted-foreground">{current ? stateLabels[current.state] : `Select ${isAvatar ? "a portrait" : "a source video"} to begin.`}</p>{active && <Loader2 className="mx-auto mt-3 size-4 animate-spin text-accent" />}</div>}
        </div>
        {current && <div className="mt-3 text-[11px] text-muted-foreground"><p className="flex items-center gap-1">{current.state === "COMPLETED" && <Check className="size-3 text-accent" />}{stateLabels[current.state]}</p>{current.progress != null && current.state === "GENERATING" && <progress value={current.progress} max={100} aria-label="Provider generation progress" className="mt-3 w-full" />}{current.error && <p role="alert" className="mt-2 break-words text-destructive">{current.error}</p>}<details className="mt-2"><summary className="cursor-pointer">Processing details</summary><p className="mt-2 break-all">Provider job: {current.provider_id ?? "Not submitted yet"}</p><p>Created: {new Date(current.created_at).toLocaleString()}</p><p>Provider status: {current.provider_status ?? "Waiting"}</p></details></div>}
        {result && <><div className="mt-2 text-[11px] text-muted-foreground">Measured result: {formatDuration(result.duration)} · {result.size ? `${(result.size / 1024 / 1024).toFixed(1)} MB` : "saved privately"}</div><div className="mt-4 grid grid-cols-2 gap-2"><Button variant="outline" disabled={busy} onClick={() => void action("download")}><Download />Download</Button><Button variant="outline" disabled={busy} onClick={() => void action("project")}><Plus />Add to project</Button><Button className="col-span-2 bg-gradient-brand" disabled={busy} onClick={() => void action("editor")}><Clapperboard />Open in Editor</Button></div></>}
        {(result || current?.state === "FAILED") && <Button variant="ghost" disabled={busy || Boolean(blocked)} onClick={() => { request.current = null; void generate(); }} className="mt-2"><RefreshCw />Start a new request</Button>}
        {active && <Button variant="ghost" onClick={() => void refresh()} className="mt-2"><RefreshCw />Check status</Button>}
        <h2 className="mb-3 mt-7 text-[11px] font-bold uppercase text-muted-foreground">Processing history</h2>
        {!jobs.length && <p className="text-xs text-muted-foreground">No processing jobs yet.</p>}
        <div className="space-y-2">{jobs.map((job) => { const item = assets.find((asset) => asset.id === job.asset_id); return <Button key={job.id} variant="outline" onClick={() => reopen(job)} className={cn("h-auto w-full justify-start gap-3 p-2 text-left", selected === job.id && "border-accent")}><span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-2">{item && thumbs[item.id] ? <img src={thumbs[item.id]} alt="" loading="lazy" className="size-full object-cover" /> : <Clapperboard className="text-muted-foreground" />}</span><span className="min-w-0 flex-1"><span className="block truncate text-xs">{item?.name ?? `${title} request`}</span><span className="block text-[10px] text-muted-foreground">{item?.duration ? formatDuration(item.duration) : "Processing"} · {stateLabels[job.state]}</span><span className="block text-[10px] text-muted-foreground">{new Date(job.created_at).toLocaleDateString()}</span></span></Button>; })}</div>
      </section>
    </main>
    {isAvatar && <BottomNavigation />}
  </div>;
}
