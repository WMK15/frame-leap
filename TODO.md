# Frame Leap — unified jam build

## Source and design

- [x] Use the working Next.js source from archive commit `0c0b036cb2c12d6ce87c12611b0b2ce692d7ecfe`, preserving the cream/ink square-button design, Barlow Condensed typography, three café starter stages, photo editor, camera/import inputs, editable ledges, draggable Start and Door, solo Boost, and all six bundled Mirelo effects.
  - Evidence: `app/`, `components/`, `lib/`, `public/audio/` and `tests/` come from the archive; typecheck, unit tests and the production build pass.
- [x] Keep Play solo and Make a course on the title screen, plus the direct Counterweight shortcut. Play solo launches alone and runs the three starter stages followed by Counterweight.
  - Evidence: browser QA opened Café Counter from Play solo and Counterweight from the shortcut; `PLAY_LEVELS` is covered by a unit test.
- [x] Keep Make a course > Take photo on a native `input[type=file][accept="image/*"][capture="environment"]`, with Import photo as a separate input. A selected photo appears on the stage and can enter Play solo locally.
  - Evidence: Playwright imported a test photo, found editable surfaces, dragged Start, and entered a local run on desktop and 390 × 844 emulated mobile Chromium. Physical iPhone testing was not performed.

## Automatic photo detection

- [x] On an accepted photo, automatically send one resized, metadata-reduced JPEG of the exact playable crop to a same-origin server endpoint, show “Detecting ledges…”, and show the validated result as editable geometry.
  - Evidence: `components/photo-editor.tsx`, `lib/photo.ts` `visionPhoto`, `lib/vision.ts`, and `app/api/detect/route.ts`; Playwright success path passed.
- [x] Disclose AI use before capture/import, keep Take photo, Import photo, manual drawing and the existing physics/editor, and keep Start/Door safe when AI ledges are added.
  - Evidence: editor disclosure line; `applyVision` preserves solids and the platforms under Start/Door, then re-places both.
- [x] Use the Manus-managed OpenAI-compatible GPT-5 mini vision model with image input and strict structured JSON. No browser-side model call and no credentials in client code, ZIP or Git.
  - Evidence: server-only `MANUS_API_URL`/`MANUS_API_KEY` (with `BUILT_IN_FORGE_*` fallbacks); three live image calls returned distinct ledge geometry; `grep`/Git checks contain no key material.
- [x] Validate and cap normalized horizontal ledges and materials, snap to nearby detector edges when useful, and never silently override edits during detection.
  - Evidence: 8-ledge cap, 0–1 bounds, confidence and material filters, nearby-edge snapping, edit-preservation skip; unit and Playwright checks pass.
- [x] Race-proof detection: cancel or discard superseded results, abort on a new photo or editor unmount, and recover with local ledges after failure or timeout.
  - Evidence: AbortController and token checks; Playwright race and forced-502 recovery checks pass.
- [x] Bound the endpoint: supported JSON content type, small maximum image/body, no external URL fetching, no image logging or persistence, finite timeout, concurrency limit, per-client and global rate limits.
  - Evidence: 480 KB image cap, 700,000-character body cap, 20-second timeout, 3 concurrent, 4/minute per hashed client and 24/minute global; failure logs contain no image bytes.

## Counterweight integration

- [x] Add the original Counterweight course as a fourth course in the same engine, with generated café-panorama scenery and adapted geometry: counter at `y 460`, high ledge at `y 350` (110 px above), start at `x 150`, checkpoint `620–740`, door `760–860`.
  - Evidence: `COUNTERWEIGHT_LEVEL` in `lib/levels.ts`; the scripted browser run cleared it, and the unit test proves a normal jump cannot reach the ledge while the solo boost can.
- [x] Preserve the original brace, boost, pull and two-person finish rules for optional local/co-op testing, and document the solo proof route.
  - Evidence: existing `lib/game.ts` co-op rules are unchanged; README documents the 110 px ledge, 85 px normal jump and 156 px boost.

## Assets and credits

- [x] Mark generated and licensed assets and credit the Manus-authored Counterweight integration, Mirelo audio and server-side OpenAI vision.
  - Evidence: title-screen credit line; `CREDITS.md` asset table; README build credits; Barlow OFL and MindAR notices retained.

## Deployment and delivery

- [x] Keep the badge-safe layout in every revision. On the public site at 1280 × 720, 320 × 710 and 844 × 390, all game controls and editor Play solo hit their own buttons, avoid the badge, and respond to real pointer presses.
  - Evidence: Playwright hit-testing and pointer activation checks; measured badge rectangles are recorded in `QA.md`.
- [x] Switch the existing Manus project from static export to server/container hosting, check in the vision source, and publish the same HTTPS domain only after the production server’s actual image calls work.
  - Evidence: version `81fe8ca4d4ee37f0a9f5d3a6c8425138825d5fe4` is published with container hosting, `/api/health` readiness and public visibility; public `/api/detect` returned 200 JSON for two photos.
- [x] Re-run public HTTPS QA on the vision revision: two different photos with distinct geometry, failing-request recovery, a complete photo run using real pointer clicks, badge hit-testing at the three sizes, and all six audio files.
  - Evidence: see the “Final public HTTPS checks” section of `QA.md`; all checks passed with no page errors.
- [ ] Push a topic branch to private `WMK15/frame-leap` based on current `main`: one commit for the already-published integrated game and badge fix, a separate commit for vision. Report the branch and exact commits before any main change; do not change the source repository’s main.
- [ ] Provide the updated source as a private downloadable archive from this task, excluding dependencies, build output, test images of people and Git history.
- [ ] Report the live URL, checks actually run, the emulated-mobile limitation, the public-site requirement for judges, and the private task/repository requirement.
