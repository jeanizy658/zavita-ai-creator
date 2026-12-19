import { describe, expect, it } from "vitest";
import { avatarToolInput, backgroundToolInput, enhanceToolInput, toolVideoPrompt, toolVideoRequest } from "./video-tool-settings";

const assetId = "123e4567-e89b-42d3-a456-426614174000";
const output = { projectId: null, duration: 5, ratio: "9:16" as const, resolution: "720p" as const };

describe("AI video tools", () => {
  it("requires a real source video for enhancement", () => {
    expect(enhanceToolInput.safeParse({ operation: "enhance", mode: "Balanced", intensity: 50, ...output }).success).toBe(false);
    expect(enhanceToolInput.safeParse({ operation: "enhance", sourceVideoAssetId: assetId, mode: "Balanced", intensity: 50, ...output }).success).toBe(true);
  });

  it("requires a preset or description only when replacing a background", () => {
    const base = { operation: "background" as const, sourceVideoAssetId: assetId, blurStrength: "MEDIUM" as const, backgroundPrompt: "", preset: null, ...output };
    expect(backgroundToolInput.safeParse({ ...base, mode: "REMOVE" }).success).toBe(true);
    expect(backgroundToolInput.safeParse({ ...base, mode: "REPLACE" }).success).toBe(false);
    expect(backgroundToolInput.safeParse({ ...base, mode: "REPLACE", preset: "office" }).success).toBe(true);
  });

  it("uses video editing for background removal and describes a solid result honestly", () => {
    const settings = backgroundToolInput.parse({ operation: "background", sourceVideoAssetId: assetId, mode: "REMOVE", blurStrength: "MEDIUM", backgroundPrompt: "", preset: null, ...output });
    const request = toolVideoRequest(settings, { data: "AAEC", mime_type: "video/mp4" });
    expect(request.generation_config?.video_config?.task).toBe("edit");
    expect(request.input[0]).toMatchObject({ type: "video", mime_type: "video/mp4" });
    expect(toolVideoPrompt(settings)).toContain("not an alpha channel");
  });

  it("creates a speaking avatar only from a portrait and a script", () => {
    const settings = avatarToolInput.parse({ operation: "avatar", sourceImageAssetId: assetId, style: "REALISTIC", script: "Bonjour à tous.", tone: "Natural", ...output });
    const request = toolVideoRequest(settings, { data: "AAEC", mime_type: "image/jpeg" });
    expect(request.generation_config?.video_config?.task).toBe("image_to_video");
    expect(toolVideoPrompt(settings)).toContain("Bonjour à tous.");
    expect(avatarToolInput.safeParse({ ...settings, sourceImageAssetId: null }).success).toBe(false);
  });
});
