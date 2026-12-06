# Frame Leap — unified jam build

## Source and design

- [x] Use the working Next.js source from archive commit `0c0b036cb2c12d6ce87c12611b0b2ce692d7ecfe`, preserving the cream/ink square-button design, Barlow Condensed typography, three café starter stages, photo editor, camera/import inputs, editable ledges, draggable Start and Door, solo Boost, and all six bundled Mirelo effects.
  - Evidence: `app/`, `components/`, `lib/`, `public/audio/` and `tests/` come from the archive; typecheck, unit tests and the production build pass.
- [x] Keep Play solo and Make a level on the title screen, remove the separate Play Counterweight shortcut and its explanatory title-screen copy, and show Join game only when online rooms are enabled. Play solo launches alone and runs the three starter levels followed by High Shelf.
  - Evidence: the title has Play solo and Make a level; the High Shelf fourth level stays in `PLAY_LEVELS`; the direct shortcut is removed and the conditional Join game remains gated by `ONLINE_ROOMS`.
- [x] Use level/levels in every player-facing label and message, including Make a level, Level title, Level clear, Next level, Replay level and Browse levels; keep Frame Leap as the display title.
  - Evidence: page, editor, panorama, room, playfield and metadata strings; browser QA checks the public title, editor heading, Level title label and next-level result wording.
- [x] Keep Make a level > Take photo on a native `input[type=file][accept="image/*"][capture="environment"]`, with Import photo as a separate input. A selected photo appears on the stage and can enter Play solo locally.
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
  - Evidence: 480 KB image cap, 700,000-character body cap, 45-second upstream timeout, 3 concurrent, 4/minute per hashed client and 24/minute global; failure logs contain no image bytes.

## Photo objects and 2.5D depth

- [x] Extend the same automatic GPT-5 mini scene request to a broad inventory of distinct physical objects, including repeated instances and general labels, with compact bounded normalized contours, depth, material and optional supports.
  - Evidence: `objects` in the strict detection schema, capped at 16; 6–16-point silhouette prompt; fresh hallway and desk photos returned 16 and 13 distinct labels with repeated shoes as separate entries.
- [x] Validate and persist optional object data without breaking older levels, and turn only appropriate wide, flat object edges into ordinary editable one-way platforms.
  - Evidence: `lib/object-data.ts` bounds/contour/support validation, support snapping and 8-support cap; `parseStoredObjects` drops malformed optional data; `lib/rooms.ts` and `lib/catalog.ts` merge stored supports; 14 unit tests pass.
- [x] Clip real photo pixels into tight transparent cutouts on image load, cache them with a small bounded pixel budget, and draw midground behind actors and foreground after actors with culling and depth sorting.
  - Evidence: `lib/cutouts.ts` caps 12 cutouts, 720 px edge, 520k pixels each and 2.4M total; `components/playfield.tsx` builds on image load, culls off-screen and depth-sorts by bottom edge; imported photos built 11–12 cutouts with alpha coverage 0.706–0.871.
- [x] Verify actual depth over an actor, visibility through transparent gaps, and usable foothold physics without a timed keyboard route.
  - Evidence: deterministic renderer fixture measured 0 mint receipt pixels inside a foreground polygon, 12,807 on open floor and 12,926 through a transparent notch; a separate physics test lands a player on `object-support-object-1` at y 300; a browser check stood on a real detected support at y 317.
- [x] Keep Start/Door clear of foreground cutouts, preserve local fallback behavior when object data is empty or malformed, and avoid per-frame heavy work.
  - Evidence: `foregroundCovers` nudges Start/Door during `applyVision`; cutouts are built once on image load and only drawn per frame; missing/malformed objects leave the normal local ledges and Play solo path usable.

## High Shelf integration

- [x] Add the original Counterweight playtest as the **High Shelf** fourth level in the same engine, with generated café-panorama scenery and adapted geometry: counter at `y 460`, high ledge at `y 350` (110 px above), start at `x 150`, checkpoint `620–740`, door `760–860`.
  - Evidence: `HIGH_SHELF_LEVEL` in `lib/levels.ts`; the scripted browser run cleared it, and the unit test proves a normal jump cannot reach the ledge while the solo boost can.
- [x] Preserve the original brace, boost, pull and two-person finish rules for optional local/co-op testing, and document the solo proof route.
  - Evidence: existing `lib/game.ts` co-op rules are unchanged; README documents the 110 px ledge, 85 px normal jump and 156 px boost.

## Panorama capture

- [x] Add a separate **Capture panorama** action under **Make a level** that starts a rear-facing camera preview from the button press, requests no microphone, and uses Safari-compatible inline, muted video.
  - Evidence: `components/panorama-capture.tsx` calls `getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } })`; the local mock-camera check confirmed `playsinline`, `muted`, `audio: false` and `environment`.
- [x] Guide two to four overlapping shots while panning right, with a clear previous-shot ghost guide, bounded frame capture, small-copy alignment, blended stitching, and an output capped to the existing 2500 × 540 world limits.
  - Evidence: `lib/panorama.ts` samples 240 px grayscale frames, searches 20–70% overlap, captures three bounded frames per shot, stitches up to four shots, and caps the final image; `tests/game.test.ts` covers genuine overlap plus poor/duplicate rejection.
- [x] Preview the stitched panorama before acceptance, allow the last shot to be retaken when overlap is weak, block acceptance of weak/duplicate layouts, and offer the Camera-app JPEG import recovery path when the camera is denied or unavailable.
  - Evidence: `PanoramaCapture` preview, weak-overlap warning and disabled **Use panorama**; local Playwright check blocked a poor overlap, retook it successfully, and showed **Import photo instead** after denial.
- [x] Stop camera tracks when leaving, cancelling or accepting; keep importing JPEG panoramas taken in the phone's Camera app; run the existing default AI ledge detection exactly once on the final accepted playable panorama.
  - Evidence: track cleanup on all three exits; one `/api/detect` request after acceptance; a 200 response produced editable ledges.
- [x] Keep a wide panorama horizontally scrollable at a usable editing height, keep Start/Door aligned to the image after scrolling, and preserve the existing camera-follow and world-edge limits in play.
  - Evidence: accepted three-shot panorama had `scrollWidth 1382 > clientWidth 1280`, both edges reachable, Start/Door relative positions stable within 0.01; pointer Play solo cleared the continuous course. The 2400 × 540 import at 320 × 710 had `scrollWidth 1452 > clientWidth 320` and a 326.6 px editing height.
- [x] Start-align wide editor content so a tall-aspect import cannot center its left half outside the scroller on a narrow phone.
  - Evidence: a 1672 × 304 import at 390 × 844 now has map left 0, `scrollWidth 2135` covering the full 2135.3 px map, maximum scroll 1745 px, and unchanged Start/Door relative positions after scrolling; `.editor-scroll--wide` resets `place-items`, `justify-items` and `align-items` to `start`, and `.editor-map--wide` uses `justify-self: start`.

## Detection loading state

- [x] Show a full-page, ink-bordered **Detecting ledges…** state with a small indeterminate indicator for every accepted photo or panorama, in the existing game style.
  - Evidence: `.detect-overlay` is fixed to the viewport with an ivory `.detect-card`; local checks measured full-viewport coverage at 1280 × 800 and 320 × 710.
- [x] Cover editor controls on mobile and Safari, prevent interaction underneath, mark the editor busy for assistive technology, and disable Play solo while detection is pending.
  - Evidence: header, photo shell and dock are `inert`; `main.editor-screen` has `aria-busy="true"`; Play solo is disabled and re-enabled when the request settles.
- [x] Preserve the draft and layout, restore the editor on suggestions or the existing timeout fallback, honor reduced motion, and avoid fake progress percentages.
  - Evidence: delayed success, real endpoint success, 55-second client timeout, and reduced-motion spinner checks passed; no percentage is rendered.
- [x] Keep the label visible when a wide panorama scrolls horizontally, and verify the state on a small viewport before publishing.
  - Evidence: at 320 × 710 the overlay remained full-viewport after scrolling the wide editor to its right edge.

## Assets and credits

- [x] Mark generated and licensed assets and credit the Manus-authored Counterweight integration, Mirelo audio and server-side OpenAI vision.
  - Evidence: title-screen credit line; `CREDITS.md` asset table; README build credits; Barlow OFL and MindAR notices retained.

## Deployment and delivery

- [x] Keep the badge-safe layout in every revision. On the public site at 1280 × 720, 320 × 710 and 844 × 390, all game controls and editor Play solo hit their own buttons, avoid the badge, and respond to real pointer presses.
  - Evidence: Playwright hit-testing and pointer activation checks; measured badge rectangles are recorded in `QA.md`.
- [x] Lift both phone thumb clusters into the lower-middle grip area: a 40–70 px portrait clamp and 16–32 px short-landscape lift above the existing 64 px badge clearance, directions left and Jump/Boost right, each at least 48 × 48 CSS pixels, with simultaneous held inputs and cancellation preserved.
  - Evidence: `app/globals.css` `--control-lift`; public hit-testing and touch checks at 320 × 568, 390 × 844 and 844 × 390 are recorded in `QA.md`.
- [x] Switch the existing Manus project from static export to server/container hosting, check in the vision source, and publish the same HTTPS domain only after the production server’s actual image calls work.
  - Evidence: version `81fe8ca4d4ee37f0a9f5d3a6c8425138825d5fe4` is published with container hosting, `/api/health` readiness and public visibility; public `/api/detect` returned 200 JSON for two photos.
- [x] Re-run public HTTPS QA on the vision revision: two different photos with distinct geometry, failing-request recovery, a complete photo run using real pointer clicks, badge hit-testing at the three sizes, and all six audio files.
  - Evidence: see the “Public HTTPS checks (panorama checkpoint)” section of `QA.md`; all checks passed with no page errors.
- [x] Publish the photo-object release to the same HTTPS domain and verify it publicly at mobile sizes: two fresh non-café photos with distinct object labels, transparent cutouts, a real support collision, a playable photo level, deterministic occlusion, panorama/loading recovery and all six audio files.
  - Evidence: version `e0e3c4c552d2443f851f08b7bd9a2c02372c8073` is public; the hallway and desk photos returned 13/14 objects with 11/12 cutouts, a public support landed at `object-support-object-3` y 270, and the public panorama/control/audio suites passed. See “Photo objects on the public release” in `QA.md`.
- [x] Push a topic branch to private `WMK15/frame-leap` based on current `main`: one commit for the already-published integrated game and badge fix, a separate commit for vision. Report the branch and exact commits before any main change; do not change the source repository’s main.
  - Evidence: branch `manus/frame-leap-release` has `4bcf262` (integrated game + badge-safe layout; tree matches published `f95bddb`), `7d4e917` (automatic vision + container hosting), and a latest release commit with panorama capture, title/level wording, lifted controls and photo-object depth. Remote `main` remains `0c0b036cb2c12d6ce87c12611b0b2ce692d7ecfe`.
- [x] Provide the updated source as a private downloadable archive from this task, excluding dependencies, build output, test images of people and Git history.
  - Evidence: `/home/ubuntu/frame-leap-unified-source.zip`, regenerated with `git archive` from the final source checkpoint.
- [x] Report the live URL, checks actually run, the emulated-mobile limitation, the public-site requirement for judges, and the private task/repository requirement.
