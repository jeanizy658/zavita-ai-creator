import { z } from "zod";
import type { VideoRequest } from "@lovable.dev/ai-gateway";
import { VIDEO_MODEL, VIDEO_RATIOS } from "./video-settings";

export const TOOL_VIDEO_RESOLUTIONS = ["360p", "720p"] as const;
export const ENHANCE_MODES = ["Natural", "Balanced", "Pro"] as const;
export const BACKGROUND_MODES = ["BLUR", "REPLACE", "REMOVE"] as const;
export const BLUR_STRENGTHS = ["LIGHT", "MEDIUM", "STRONG", "CINEMATIC"] as const;
export const AVATAR_STYLES = ["REALISTIC", "BUSINESS", "CREATOR", "PRESENTER"] as const;
export const NARRATION_TONES = ["Natural", "Professional", "Warm", "Studio"] as const;

export const BACKGROUND_PRESETS = [
  { id: "office", name: "Modern Office", prompt: "a modern premium office with glass, warm wood and soft daylight" },
  { id: "studio", name: "Studio", prompt: "a clean cinematic studio with subtle cyan and violet practical lights" },
  { id: "podcast", name: "Podcast", prompt: " an intimate professional podcast set with acoustic panels and soft practical lighting" },
  { id: "luxury", name: "Luxury", prompt: "an elegant luxury interior with restrained architectural detail and cinematic light" },
  { id: "creative", name: "Creative Workspace", prompt: "a refined creative workspace with tasteful art, plants and natural window light" },
  { id: "minimal", name: "Minimal Office", prompt: "a minimal bright office with clean lines and a shallow depth of field" },
] as const;

const output = {
  projectId: z.string().uuid().nullable().default(null),
  duration: z.number().int().min(3).max(10).default(5),
  ratio: z.enum(VIDEO_RATIOS).default("9:16"),
  resolution: z.enum(TOOL_VIDEO_RESOLUTIONS).default("720p"),
};

export const enhanceToolInput = z.object({
  operation: z.literal("enhance"),
  sourceVideoAssetId: z.string().uuid().nullable().default(null),
  mode: z.enum(ENHANCE_MODES).default("Balanced"),
  intensity: z.number().int().min(0).max(100).default(50),
  ...output,
}).superRefine((value, ctx) => {
  if (!value.sourceVideoAssetId) ctx.addIssue({ code: "custom", path: ["sourceVideoAssetId"], message: "Select a source video first." });
});

export const backgroundToolInput = z.object({
  operation: z.literal("background"),
  sourceVideoAssetId: z.string().uuid().nullable().default(null),
  mode: z.enum(BACKGROUND_MODES).default("BLUR"),
  blurStrength: z.enum(BLUR_STRENGTHS).default("MEDIUM"),
  backgroundPrompt: z.string().trim().max(500).default(""),
  preset: z.string().nullable().default(null),
  ...output,
}).superRefine((value, ctx) => {
  if (!value.sourceVideoAssetId) ctx.addIssue({ code: "custom", path: ["sourceVideoAssetId"], message: "Select a source video first." });
  if (value.mode === "REPLACE" && !value.backgroundPrompt && !value.preset) ctx.addIssue({ code: "custom", path: ["backgroundPrompt"], message: "Choose a preset or describe the new background." });
  if (value.preset && !BACKGROUND_PRESETS.some((item) => item.id === value.preset)) ctx.addIssue({ code: "custom", path: ["preset"], message: "Choose a supported background preset." });
});

export const avatarToolInput = z.object({
  operation: z.literal("avatar"),
  sourceImageAssetId: z.string().uuid().nullable().default(null),
  style: z.enum(AVATAR_STYLES).default("REALISTIC"),
  script: z.string().trim().min(2, "Write the presenter's script.").max(500),
  tone: z.enum(NARRATION_TONES).default("Natural"),
  ...output,
}).superRefine((value, ctx) => {
  if (!value.sourceImageAssetId) ctx.addIssue({ code: "custom", path: ["sourceImageAssetId"], message: "Select a portrait first." });
});

export const toolVideoInput = z.union([enhanceToolInput, backgroundToolInput, avatarToolInput]);
export type EnhanceToolInput = z.infer<typeof enhanceToolInput>;
export type BackgroundToolInput = z.infer<typeof backgroundToolInput>;
export type AvatarToolInput = z.infer<typeof avatarToolInput>;
export type ToolVideoInput = z.infer<typeof toolVideoInput>;
export type ToolOperation = ToolVideoInput["operation"];

export function toolOperation(value: unknown): ToolOperation | null {
  const parsed = z.object({ operation: z.enum(["enhance", "background", "avatar"]) }).safeParse(value);
  return parsed.success ? parsed.data.operation : null;
}

const ENHANCE_DIRECTION = {
  Natural: "Apply subtle, conservative restoration. Keep the original color and natural texture.",
  Balanced: "Apply balanced restoration, moderate noise reduction, clearer detail and natural cinematic color.",
  Pro: "Apply strong but realistic restoration, denoising, clarity, stabilization and cinematic tonal refinement without artificial sharpening.",
} as const;

export function toolVideoPrompt(input: ToolVideoInput) {
  if (input.operation === "enhance") {
    const amount = input.intensity < 25 ? "very light" : input.intensity < 70 ? "moderate" : "pronounced";
    return [
      "Edit the supplied source video. Preserve its subject, identity, action, framing, timing and original audio.",
      ENHANCE_DIRECTION[input.mode],
      `The requested correction strength is ${amount} (${input.intensity}/100).`,
      "Improve real footage quality only. Do not add objects, titles, transitions, a new scene or synthetic motion. Return one continuous enhanced video.",
    ].join("\n");
  }
  if (input.operation === "background") {
    const direction = input.mode === "BLUR"
      ? `Keep the original environment but blur only the background with ${input.blurStrength.toLowerCase()} optical depth of field.`
      : input.mode === "REMOVE"
        ? "Remove the original environment and isolate the foreground subject against one clean, uniform, dark neutral studio background. This is a solid video background, not an alpha channel."
        : `Replace only the background with ${input.backgroundPrompt || BACKGROUND_PRESETS.find((item) => item.id === input.preset)?.prompt || "a clean cinematic studio"}.`;
    return [
      "Edit the supplied source video. Segment the foreground person or subject accurately and preserve their identity, edges, hair, clothing, movement, framing, timing and original audio.",
      direction,
      "Keep the foreground completely unchanged and sharp. Match perspective, light direction and shadows. No extra people, text or objects in the foreground. Return one continuous edited video.",
    ].join("\n");
  }
  const style = {
    REALISTIC: "photorealistic, natural skin texture and available light",
    BUSINESS: "photorealistic premium business portrait with professional lighting and wardrobe preserved",
    CREATOR: "photorealistic contemporary creator studio with restrained color and natural detail",
    PRESENTER: "photorealistic polished presenter lighting with a clean cinematic background",
  }[input.style];
  return [
    "Animate the supplied portrait into a realistic talking-head presenter video. Preserve the exact person's identity, facial proportions, skin tone, hair, clothing and age.",
    `Visual treatment: ${style}.`,
    `The presenter speaks the following script exactly once, with clear synchronized lips and a ${input.tone.toLowerCase()} narration tone:\n“${input.script}”`,
    "Use natural blinking, restrained head movement and consistent facial identity. Do not add subtitles, logos, other people or scene changes. Return one continuous video with audible speech.",
  ].join("\n");
}

export function toolVideoRequest(input: ToolVideoInput, source: { data: string; mime_type: string }) {
  const settings = toolVideoInput.parse(input);
  const sourceType = settings.operation === "avatar" ? "image" : "video";
  return {
    model: VIDEO_MODEL,
    input: [{ type: sourceType, ...source }, { type: "text", text: toolVideoPrompt(settings) }],
    response_format: { type: "video", resolution: settings.resolution, duration: `${settings.duration}s`, aspect_ratio: settings.ratio },
    generation_config: { video_config: { task: settings.operation === "avatar" ? "image_to_video" : "edit" } },
  } satisfies Extract<VideoRequest, { model: typeof VIDEO_MODEL }>;
}
