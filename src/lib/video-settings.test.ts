import { describe, expect, it } from "vitest";
import { videoInput, geminiVideoRequest, videoRequest, videoHttpRetryable, inspectMp4, VIDEO_MODEL, VEO_FAST_MODEL } from "./video-settings";
const base = { prompt: "Ocean waves at sunrise", mode: "text" as const, duration: 5, ratio: "16:9" as const, resolution: "720p" as const };
describe("real supported video settings", () => {
  it("supports five and ten second requests", () => { for (const duration of [5,10]) expect(geminiVideoRequest(videoInput.parse({ ...base, duration })).response_format.duration).toBe(`${duration}s`); });
  it("rejects unsupported square ratio", () => { expect(videoInput.safeParse({ ...base, ratio: "1:1" }).success).toBe(false); });
  it("rejects unsupported 480p and 720p remains supported", () => { expect(videoInput.safeParse({ ...base, resolution: "480p" }).success).toBe(false); expect(videoInput.parse(base).resolution).toBe("720p"); });
  it("requires a source for image animation", () => { expect(videoInput.safeParse({ ...base, mode: "image" }).success).toBe(false); });
  it("sends inline image data without a URL", () => { const r = geminiVideoRequest(videoInput.parse({ ...base, mode: "image", sourceAssetId: "00000000-0000-4000-8000-000000000001" }), { data: "AAAA", mime_type: "image/png" }); const parts = r.input as { type: string; text?: string }[]; expect(parts[0]).toEqual({ type: "image", data: "AAAA", mime_type: "image/png" }); expect(parts[1]?.text).toContain("<FIRST_FRAME>"); expect(r.generation_config.video_config.task).toBe("image_to_video"); });
  it("defaults to photorealistic text-to-video", () => { const r = geminiVideoRequest(videoInput.parse(base)); expect(r.input).toContain("Photorealistic live-action"); expect(r.generation_config.video_config.task).toBe("text_to_video"); });
  it("rejects still images as video output", () => { expect(() => inspectMp4(new Uint8Array([0x89,0x50,0x4e,0x47,0,0,0,0,0,0,0,0]))).toThrow(/PNG/); expect(() => inspectMp4(new Uint8Array([0xff,0xd8,0xff,0,0,0,0,0,0,0,0,0]))).toThrow(/JPEG/); });
  it("camera and lighting influence the real request", () => { const r = geminiVideoRequest(videoInput.parse({ ...base, camera: "Pan left", atmosphere: "Soft sunrise" })); expect(r.input).toContain("Camera movement: Pan left."); expect(r.input).toContain("Lighting and atmosphere: Soft sunrise."); });
  it("never retries terminal HTTP errors", () => { for (const status of [400,401,402,403,404]) expect(videoHttpRetryable(status)).toBe(false); expect(videoHttpRetryable(429)).toBe(true); expect(videoHttpRetryable(503)).toBe(true); });
});

describe("controlled model selection", () => {
  it("keeps Gemini default for new requests and legacy history", () => {
    expect(videoInput.parse(base).model).toBe(VIDEO_MODEL);
    expect(videoRequest(videoInput.parse(base)).model).toBe("google/gemini-omni-1.1-flash");
  });
  it("routes the explicit Veo Fast eight second 720p landscape request without switching", () => {
    const request = videoRequest(videoInput.parse({ ...base, model: VEO_FAST_MODEL, duration: 8, motion: "High" }));
    expect(request.model).toBe("google/veo-3.1-fast");
    if (!("parameters" in request)) throw new Error("Wrong request protocol");
    expect(request.parameters).toEqual({ durationSeconds: 8, resolution: "720p", aspectRatio: "16:9", sampleCount: 1, generateAudio: true });
    expect(request.instances[0]?.prompt).toContain("Energetic, dynamic motion");
  });
  it("rejects unsupported Veo durations instead of silently changing them", () => {
    for (const duration of [3, 5, 7, 9, 10]) expect(videoInput.safeParse({ ...base, model: VEO_FAST_MODEL, duration }).success).toBe(false);
    for (const duration of [4, 6, 8]) expect(videoInput.safeParse({ ...base, model: VEO_FAST_MODEL, duration }).success).toBe(true);
  });
  it("requires eight seconds at Veo 1080p and 4k and rejects 360p", () => {
    for (const resolution of ["1080p", "4k"]) {
      expect(videoInput.safeParse({ ...base, model: VEO_FAST_MODEL, resolution, duration: 6 }).success).toBe(false);
      expect(videoInput.safeParse({ ...base, model: VEO_FAST_MODEL, resolution, duration: 8 }).success).toBe(true);
    }
    expect(videoInput.safeParse({ ...base, model: VEO_FAST_MODEL, resolution: "360p", duration: 8 }).success).toBe(false);
  });
  it("uses inline identical image bytes and lets Veo infer orientation", () => {
    const request = videoRequest(videoInput.parse({ ...base, model: VEO_FAST_MODEL, duration: 8, mode: "image", sourceAssetId: "00000000-0000-4000-8000-000000000001" }), { data: "AAAA", mime_type: "image/jpeg" });
    if (!("parameters" in request)) throw new Error("Wrong request protocol");
    expect(request.instances[0]?.image).toEqual({ bytesBase64Encoded: "AAAA", mimeType: "image/jpeg" });
    expect(request.parameters).not.toHaveProperty("aspectRatio");
  });
  it("rejects a WebP Veo input instead of changing models", () => {
    const settings = videoInput.parse({ ...base, model: VEO_FAST_MODEL, duration: 8, mode: "image", sourceAssetId: "00000000-0000-4000-8000-000000000001" });
    expect(() => videoRequest(settings, { data: "AAAA", mime_type: "image/webp" })).toThrow(/format/);
  });
  it("rejects unapproved model identifiers", () => {
    expect(videoInput.safeParse({ ...base, model: "google/veo-3.1" }).success).toBe(false);
  });
});