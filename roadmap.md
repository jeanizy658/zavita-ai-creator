# Phase 13
- [ ] Implement non-destructive timeline editing, history, locks, zoom and project-settings persistence.
- [ ] Connect AI Smart Editor to a validated, approval-only plan and timestamped transcription.
- [ ] Implement SRT correction/import/export, cinematic preview, supported effects, reframing and audio mixing.
- [ ] Replace simulated export with real browser rendering and new-asset saving.
- [ ] Verify unit rules, browser workflows, compilation and security.
- [ ] Verify authenticated Cloud persistence and billed AI processing. Waiting on Cloud reactivation/credits and a signed-in session.
- [ ] Complete advanced scene/pause detection, segmentation, subject-aware reframing and unsupported production effects. Waiting on a suitable processing service; no simulation.
- [x] Read the complete Phase 13 brief.
- [ ] Include manual subject framing, encoder capability-based export, cancellation, private result versions and the detailed Phase 13 final report.

# Additional AI modules
- [x] Connect enhancement, background and avatar screens to the existing private video queue; remove simulated results.
- [x] Connect voice synthesis and source-audio transcription, private persistence, history, download and Editor insertion. Voice revoicing produces new narration, not denoising or speaker cloning. Background removal produces a solid background, not alpha transparency.
- [x] Verify focused tests, build and signed-out controls at 360/390/430/1280 pixels: 32 tests pass; no overflow or page errors. Manual security/recovery inspection completed; automatic review unavailable on Free plan.
- [ ] Resume Lovable Cloud after user authorization and verify signed-in flows. Blocker: the resume tool refused because the workspace has no Cloud credits; add Cloud credits before connected checks.
- [ ] Verify actual provider quality and end-to-end private storage on a signed-in account. Blocker: Cloud cannot resume and no usable session is available. No paid generation launched.

# Phase 12
- [x] Add controlled per-request Gemini Omni / Veo 3.1 Fast selection, preserving Gemini as default; validate supported settings without paid generation. 28 tests passed; browser model selection and layouts verified at 360/390/430 and desktop, with no page errors. Video calls use the typed SDK; authenticated generation remains unverified.
- [x] Locate and inspect the user-selected Test B source photograph, 1790655266286.jpg; use the unchanged JPEG for both models. The portrait does not show legs or full-body walking, so those details cannot be assessed against the source.
- [x] Resume Cloud after explicit user authorization; the resume tool succeeded.
- [ ] Recheck Cloud health and authenticated workflows. Blocker: two post-resume status checks report Cloud is still starting; database/auth readiness is not yet confirmed.
- [ ] Run controlled A/B comparison with exact supplied prompts, one clip per model per test and the same source photograph. Blockers: latest continuation check shows 1.65 credits, below even one 3.20-credit Veo test (two require about 6.40 credits); Omni cost remains uncertain, and Cloud is still starting after its authorized resume. No generation launched.
- [ ] Report actual videos, measured metadata, charged credits and visual comparison only after real testing; no winner before comparison.
- [x] Integrate authenticated text/image video jobs, serialized provider work, managed scheduled processing and private job-keyed storage.
- [x] Add AI Video Studio, supported settings, library/project image selection, history and Editor actions.
- [x] Verify one real direct text-to-video provider job and MP4 download (3.029 seconds, 1280×720, 24 fps); verify mobile/desktop controls, navigation, unauthorized worker denial and 25 tests.
- [ ] Verify signed-in submission, private storage, playback, image-to-video, project insertion and refresh end-to-end. Blocker: no requesting-user session; user skipped account selection and must sign in.
- [ ] Verify scheduled completion on deployed version. Blocker: updated app has not been published; schedule exists but the published app does not yet contain its target.
- [x] Stop before Phase 13.

# Phase 11
- [x] Audit and preserve the configured image provider and existing media architecture.
- [x] Add real prompt/styles/ratios, streaming previews and persisted generation jobs.
- [x] Save real images privately; connect history, downloads, deletion and project/timeline insertion.
- [x] Verify one real provider generation, private upload/download, Editor insertion and refresh before session reset; run 12 validation/media tests and mobile layouts.
- [ ] Verify updated server-save flow, second style, all four ratios, history/delete and injected storage/provider failure cases. Blocker: test session reset; multiple accounts exist and requesting user has no matching account. User must sign in through preview.
- [ ] Add ad-hoc spending/rate limits only with confirmed tradeoff. No standard backend rate-limit primitive is available; provider rate limits are surfaced, not retried automatically.

# Phase 10

- [x] Audit existing camera, imports, storage and project ownership.
- [x] Implement camera permissions, capture, controls, preview and recovery; verify browser test-device recording.
- [x] Connect device imports, playback and Recents to stored assets.
- [x] Implement selected-project restoration and atomic per-track clip appends with owned-reference policies.
- [x] Run nine media-rule tests, browser capture/playback/retake/countdown/discard checks and 360/390/430 layouts; report limitations honestly.
- [ ] Verify signed-in photo/video/audio uploads, retry, timeline insertion and refresh end-to-end. Blocker: signed-in test session unavailable; user must sign in through preview.
- [ ] Verify physical phone camera/microphone, front/rear switch, torch and zoom. Blocker: sandbox has no physical device; automated tests use browser test-device streams.