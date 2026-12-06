# Validation record

## Automated checks

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed with no TypeScript errors. |
| `npm test` | 14 of 14 tests passed: the three starter stages, solo checkpoint/boost/fall rules, the High Shelf normal-jump limitation and boost clear, the four-level playlist, vision response validation, capping, material filtering and nearby-edge snapping, photo-object validation and supports, a player landing on an object support, and panorama overlap acceptance/rejection on synthetic grayscale frames. |
| Production build | `npm run build` succeeded. The route table contains `/`, the `_next` assets, and dynamic `ƒ /api/detect` and `ƒ /api/health`; there is no static-export output. |

## Server-side vision checks

| Check | Result |
| --- | --- |
| Managed live endpoint | Actual image requests through the Manus-managed OpenAI-compatible endpoint returned distinct, plausible ledge sets for three different photos. The café photo produced 2 AI ledges and the High Shelf panorama produced 4; the normalized geometry differed between photos. |
| Local production server | `npm start` ran on `127.0.0.1:3100`; `GET /api/health` returned 200 and `POST /api/detect` returned 200 with validated ledges for a real photo. |
| Browser success path | Playwright imported a photo, observed “Detecting ledges…”, received AI ledges, and found them as editable one-way platforms in the editor. |
| Failure recovery | A forced 502 response showed the short unavailable message and left the local contrast ledges ready to edit. |
| Race handling | With overlapping requests, the latest request won and the earlier result was discarded. |
| Edit preservation | A detection result arriving after Start was moved was skipped with “AI result skipped to keep your edits.” |
| Request bounds | The route accepts only JSON with a JPEG/PNG data URL under 480 KB, rejects a body over 700,000 characters, caps results at 8 ledges and 16 objects, uses a 45-second upstream timeout, allows 3 concurrent upstream calls, and applies 4 requests/minute per hashed client and 24/minute globally. Image bytes are not logged or saved. |

## Browser checks (Chromium)

The earlier 28-check local static pass covered title actions, starter solo, the earlier scripted High Shelf clear, all six `/audio/*.mp3` files (200, `audio/mpeg`, 29,942 bytes each, 1.00 s mono), the camera input (`accept="image/*"`, `capture="environment"`), a separate Import photo input, five generated local ledges, draggable Start, and Play solo on desktop, 390 × 844 and landscape 844 × 390 emulated viewports.

For the badge-safe revision, public-site checks at 1280 × 720, 320 × 710 and 844 × 390 verified that each of the four game controls and the editor’s Play solo button hit their own button rather than the Manus content root, did not intersect the badge, and responded to real pointer presses. The measured badge rectangles were `1118,664,146×40` at 1280, `158,654` at 320 and `682,334` at 844; the game controls were kept clear of them. Moving, jumping, spending Boost and starting Play solo all worked.

## Panorama capture checks (local production build)

These checks ran on the local production server with Chromium and a synthetic `canvas.captureStream()` rear-camera mock. They exercise the real component, stitching, level conversion, editor scrolling and play loop; they are not a physical Pixel 8 or iPhone test.

- **Three overlapping shots:** The mock camera produced actually overlapping frames. **Capture panorama** requested `audio: false` and `facingMode: ideal: environment`, showed the previous-shot ghost guide, captured three bounded 960 × 540 frames, stitched a 1906 × 540 preview, and accepted it. The accepted wide editor had `scrollWidth 1382 > clientWidth 1280`, both horizontal edges were reachable, and Start and Door stayed aligned to their image positions after scrolling. A real pointer press on **Play solo** then cleared the continuous panorama level. The vision route was called exactly once and returned 200; camera tracks were stopped on acceptance.
- **Weak overlap and retake:** A deliberately poor final overlap was flagged in the preview, **Use panorama** was disabled, and the preview explained that the last shot needed more overlap. **Retake last shot** removed only that shot; a correctly overlapping replacement was accepted. This is the explicit retry path rather than silently laying out duplicate frames.
- **Camera denial:** With a denied camera permission, the modal showed the recovery explanation and a visible **Import photo instead** action. The camera request was attempted once and no preview was left running.
- **Cancel cleanup:** Cancelling a live session closed the dialog and stopped all mock media tracks.
- **Wide JPEG import at 320 × 710:** Importing `/home/ubuntu/wide-panorama.jpg` (2400 × 540) used the wide scroll editor with `scrollWidth 1452 > clientWidth 320`, kept a 326.6 px editing height, reached both edges, and produced a 200 vision response. The small-viewport header uses a compact two-column button grid so the photo and dock remain usable.
- **Wide JPEG import at 390 × 844:** Importing a 1672 × 304 JPEG reproduced a start-alignment defect: the wide scroller still inherited `place-items: center`, so the 2135 px map began at x −872 and its left half was unreachable. The fix resets `place-items`, `justify-items` and `align-items` to `start` on `.editor-scroll--wide` and sets `justify-self: start` on the wide map. Rechecked at 390 px: map left minus scroller left is 0, `scrollWidth 2135` covers the full 2135.3 px map, the maximum scroll is 1745 px, the map's right edge ends at +0.3 px, and Start/Door relative positions are unchanged after scrolling.
- **Shot bound and mobile layout:** A four-shot sequence produced a `1906 × 540` preview, omitted **Add another shot** at four, and still allowed **Retake last shot** to return to the live capture view. At 390 × 844 the panel fit the viewport (374 × 556 px), the camera preview filled 345 × 320 px, and **Use panorama** ended at y 630 within the 844 px viewport. The normal **Take photo** input and the separate **Import photo** input remain unchanged.


## Title, level wording and mobile control reach (local production build)

- **Title cleanup:** At 320 × 568, 390 × 844 and 844 × 390, the title showed exactly **Play solo** and **Make a level**, with no **Play Counterweight** shortcut and no **Join game** action in the offline published build. The note read “Four photo levels…” and credited the Manus-authored **High Shelf** level plus Mirelo AI. `document.title` was **Frame Leap**.
- **Level wording:** The photo editor heading and title label were **Make a level** and **Level title**; the visible editor text contained no `course`/`courses`. After importing `/home/ubuntu/test-table.jpg`, the same check passed with AI ledges or the local fallback. The scripted keyboard route cleared **Café Counter** and showed **Level clear**, “Café Counter · 1/4”, and **Next level**, again with no player-facing course wording.
- **Lifted control clusters:** At 320 × 568 the four controls were at y 407–455 with a 113 px bottom gap; at 390 × 844 they were at y 664–712 with a 132 px gap; at 844 × 390 they were at y 247–298 with a 93 px gap. Every target was at least 48 × 48 CSS pixels (left/right 48 × 48 at both portrait sizes; Boost 77 × 48 and Jump 64 × 48; landscape 54 × 51, 112 × 51 and 88 × 51). Directions stayed on the left, Jump/Boost on the right, and every center hit its own button. The layout keeps the 64 px badge clearance plus a `clamp(40px, 7svh, 70px)` portrait lift or `clamp(16px, 4svh, 32px)` short-landscape lift.
- **Simultaneous input and cancellation:** A real Chromium two-finger touch on **Move right** and **Boost** kept the direction held while Boost spent; the canvas changed. Touch end released the direction. A second touch on **Move left** followed by `touchCancel` released it. Menu/Resume still worked, and keyboard ArrowRight still pressed and released the direction.
- **Hosted badge:** The current local build did not inject the hosted Manus footer, so the badge-intersection assertion was conditional. The layout still preserves the 64 px clearance variable.

This is emulated mobile Chromium, not a physical iPhone or Pixel.

## Full-page detection loading checks (local production build)

- **Deliberately delayed success:** With `prefers-reduced-motion: reduce`, the full-viewport overlay showed **Detecting ledges…**, the editor had `aria-busy="true"`, the header, photo shell and dock were inert, **Play solo** was disabled, and the spinner animation was `none`. The overlay bounding box covered the entire 1280 × 800 viewport. After the delayed 200 response, the overlay detached, `aria-busy` returned to `false`, Play solo was re-enabled, and the returned ledges were editable.
- **Real endpoint success:** A real `/api/detect` request showed the same busy state until the live response settled.
- **Timeout:** A response delayed past the 55-second client timeout removed the overlay, kept the local ledges, showed the existing timeout fallback, and re-enabled Play solo.
- **Wide scrolled mobile state:** At 320 × 710, the overlay covered the full viewport before and after scrolling the wide editor to its right edge. The label remained fixed in the viewport; it did not scroll away with the photo.
- **No fake progress:** The state contains only the indeterminate amber indicator and the label; there is no percentage or fabricated progress count.

This is emulated mobile Chromium, not a physical iPhone. iOS Safari and Android camera behavior should still be checked on real hardware before the jam.

## Photo objects and 2.5D depth (local production build)

- **Two fresh photo inventories:** Real GPT-5 mini calls on the generated hallway photo (`hallway-1600.jpg`, 1600 × 1066, not a café asset) returned 16 objects with distinct labels including door, tote bag, bench, umbrella, mirror, framed picture, basket, snake plant, coat, side table, lamp, cup, and separate brown shoes, light sneakers, gray sneakers and black boots. The generated desk photo (`desk-1600.jpg`) returned 13 objects including lamp, bottle, plant, notebook, pencil cup, headphones, books, mug, keyboard, mouse, speaker and scissors. Repeated instances were separate entries; every accepted contour had 6–8 normalized points, not four-corner boxes.
- **Contours and supports:** `lib/object-data.ts` caps the response at 16 objects and 3 contours of 6–16 points, rejects out-of-bounds or degenerate contours, rejects supports narrower than 48 world pixels, never gives background objects a support, snaps supports to nearby visible one-way edges, and caps merged object supports at 8. A client-side regression test covers the detection route's already-validated point arrays and normalized support shape.
- **Real import:** Importing the hallway photo at 390 × 844 built 12 transparent cutouts from 16 objects with alpha coverage 0.706–0.871; the desk photo built 11 cutouts from 13 objects with alpha coverage 0.712. The canvas exposed `data-photo-objects`, `data-photo-cutouts` and `data-cutout-alpha`; both the 390 × 844 portrait and 844 × 390 landscape views rendered without overflow or page errors. A photo level opened in Play solo with its cached cutouts and supports.
- **Deterministic occlusion fixture:** The actual `Playfield` renderer was bundled with esbuild and run at 1200 × 844 with one red L-shaped foreground polygon over a 320 × 180 photo. Three known actor positions used the renderer's own world-to-camera transform: inside the polygon, on open floor, and in the polygon's transparent notch. Mint receipt pixels were 0 inside the foreground polygon (center pixel was the red photo pixel), 12,807 on open floor, and 12,926 through the transparent notch. This verifies foreground depth over an actor, open-floor visibility and transparency without a timed keyboard route.
- **Foothold physics:** `a player falls onto a validated photo-object support and stays grounded` creates an object support, merges it into the level, drops a player from y 200, and asserts the player lands at the support top y 300 with `groundId` `object-support-object-1`. A separate browser check dragged Start onto a real detected support (`y 317`), then observed `playerY 317`, `playerGrounded 1` and `playerGround object-support-object-1`.
- **Safe spawn:** When a foreground cutout covered the default Start, `applyVision` nudged Start/Door to a nearby clear surface. This prevented a real imported hallway level from spawning with the receipt hidden behind the foreground door.
- **Fallbacks:** Empty or malformed object data is dropped by `parseStoredObjects`, older levels remain valid, and the normal local ledges and Play solo path still work when vision returns no objects. The bounded cutout cache skips over-budget objects instead of failing the level.

This is emulated Chromium, not a physical iPhone or Pixel.

## Photo objects on the public release

These checks ran against the public `https://frameleap-q79m3aa3.manus.space` at version `e0e3c4c552d2443f851f08b7bd9a2c02372c8073` on 2026-12-06, in a fresh signed-out Chromium context.

- **Hallway photo:** `Make a level → Import photo` accepted `/home/ubuntu/object-fixtures/hallway-1600.jpg`. The public detector returned 200 with 3 ledges and 13 photo objects. The status read “AI suggested 3 ledges and 13 photo objects.” Distinct labels included “door (open)”, “pairs of shoes (group left and center)” and “black boots”. The playable level built 11 transparent cutouts with alpha coverage 0.721 and 2 object supports. At 390 × 844 it entered Play solo at `playerY 475`, `playerGrounded 1`; at 844 × 390 the same cutouts and supports rendered with no page errors.
- **Desk photo:** Importing `/home/ubuntu/object-fixtures/desk-1600.jpg` returned 200 with 3 ledges and 14 photo objects, including “plant leaf cluster”, “glass bottle” and other desk items. The playable level built 12 cutouts with alpha coverage 0.626 and 1 object support, and Play solo opened at both 390 × 844 and 844 × 390.
- **Support collision on the public site:** A later fresh hallway import returned 16 objects, 12 cutouts and 3 supports. Dragging Start onto the real support at `x 97, y 270, width 373` and entering Play solo produced `playerX 284`, `playerY 270`, `playerGrounded 1`, `playerGround object-support-object-3`. The level kept all 12 cutouts while standing on the support.
- **Deterministic occlusion fixture:** The actual Playfield renderer was bundled with esbuild and run locally at 1200 × 844 with one known red L-shaped foreground polygon over a 320 × 180 photo. Using the renderer's own world-to-camera transform, mint receipt pixels were 0 inside the polygon, 12,807 on open floor and 12,926 through the polygon's transparent notch. This is the repeatable depth check; it does not depend on a timed keyboard route.
- **Public panorama regression on the same release:** Three overlapping mock-camera shots produced one public `POST /api/detect` of 39,711 bytes with a 200 JSON response. The full-page loading state, weak-overlap retake, camera-denial import recovery, signed-out 200 and six Mirelo audio files all passed again. A 2400 × 540 JPEG import at 320 × 710 produced one 40,735-byte request with a 200 response and a horizontally scrollable 326.6 px-high editor.
- **Public title and controls on the same release:** At 320 × 568, 390 × 844 and 844 × 390, Play solo and Make a level were the title actions, every game control center hit its own button, and the controls measured at least 48 × 48 CSS pixels with 93–132 px bottom clearance. At 320 × 710 and 844 × 390 the editor’s Play solo and Capture panorama controls also hit their own buttons.

No physical iPhone or Pixel was used; all browser checks were emulated Chromium with a synthetic rear-camera stream.

## Published domain

The game is published on the existing Manus project at `https://frameleap-q79m3aa3.manus.space`, version `e0e3c4c552d2443f851f08b7bd9a2c02372c8073`, with public visibility. It uses server/container hosting with `/api/health` as the readiness path, so `/api/detect` is served by the same HTTPS origin as the game. `GET /api/health` returned 200 with `{"ok":true}` and the game root returned 200 HTML. This version includes photo-object depth, transparent cutouts and object supports on top of the wide-editor, title, level-wording and lifted-control checkpoints; the earlier public panorama checkpoint was `a1a1bc0`.

## Public HTTPS checks (panorama checkpoint)

These checks ran against `https://frameleap-q79m3aa3.manus.space` on 2026-12-06, not against a local build.

- **Signed-out access and starter level:** A fresh browser context loaded the public root with HTTP 200, no `/login` redirect, and visible Play solo/Make a level actions. Play solo opened **Café Counter**. The unit tests cover the three starter levels plus High Shelf, including a solo clear route for each.
- **Panorama with real public vision:** Three synthetic overlapping camera shots produced a 1906 × 540 preview. **Use panorama** showed the full-page **Detecting ledges…** overlay, with `aria-busy="true"`, inert header/photo/dock, and disabled Play solo. The browser made one public `POST /api/detect` with a 39,711-byte bounded JPEG body and received 200 `application/json`. The overlay cleared, camera tracks stopped, the accepted wide editor had `scrollWidth 1382 > clientWidth 1280` at a 391.6 px editing height, Start and Door stayed aligned after scrolling, and a real pointer Play solo run reached **Level clear** for “My panorama level.”
- **Poor overlap and retake:** The public preview blocked a weak last overlap, disabled **Use panorama**, then accepted a correctly overlapping retake. The poor frame was not silently laid out as an accepted level.
- **Camera denial:** The public panorama modal showed the camera-permission explanation and a visible **Import photo instead** recovery action; cancelling closed the dialog.
- **Wide JPEG import at 320 × 710:** Importing `/home/ubuntu/wide-panorama.jpg` (2400 × 540) showed the full-viewport loading overlay before and after scrolling the wide editor to its right edge. The browser made one public `POST /api/detect` with a 40,735-byte bounded JPEG body and received 200 `application/json`. The editor had `scrollWidth 1452 > clientWidth 320`, a 326.6 px editing height, both edges reachable, and Start/Door aligned after scrolling.
- **Wide JPEG import at 390 × 844:** Importing a 1672 × 304 JPEG directly on the public site produced map left 0 relative to the scroller at `scrollLeft 0`, `scrollWidth 2135` covering the complete 2135.3 px map, maximum scroll 1745 px, map right edge +0.3 px, and identical Start/Door relative positions before and after scrolling. Computed `place-items`, `justify-items` and `align-items` were all `start`; this verifies the start-alignment correction on the direct public site, not just locally.
- **Pointer activation:** At 1280 × 720, 320 × 710 and 844 × 390, every game control center hit its own button; real pointer presses moved, jumped, spent Boost and started the editor’s Play solo run. The new **Capture panorama** button and editor **Play solo** also hit their own buttons at all three sizes. The current published page does not inject the Manus footer badge (`branding.hideManusBadge` is enabled), so the badge-intersection assertion was skipped; earlier badge-safe revisions had measured and passed that check.
- **Failure recovery:** A forced 502 on the public `/api/detect` request showed “AI detection is unavailable. Local ledges are ready to edit.” and kept local surfaces and Play solo usable.
- **Audio:** All six `/audio/*.mp3` files returned 200 `audio/mpeg`, were 29,942 bytes each, decoded to 1.00 s mono audio in Chromium, and are the bundled Mirelo effects.
- **Page errors:** No page errors were recorded in the public panorama, wide-import, pointer or signed-out checks.

The public checks used emulated mobile Chromium with a synthetic `canvas.captureStream()` rear-camera mock, not a physical Pixel 8 or iPhone. Camera denial was simulated through `getUserMedia`. iOS Safari and Android camera behavior should still be checked on real hardware before the jam. The task and the GitHub repository remain private; judges need the public site URL, not a Manus login.

## Source delivery

The private GitHub repository `WMK15/frame-leap` has a review branch named `manus/frame-leap-release`, based on `main` at `0c0b036cb2c12d6ce87c12611b0b2ce692d7ecfe`. Its commits are `4bcf262` (“Add integrated Frame Leap game and badge-safe layout”, whose Git tree matches the published badge-safe checkpoint), `7d4e917` (“Add automatic GPT-5 mini photo-ledge detection and container hosting”), and a latest release commit that adds panorama capture, title/level wording, lifted mobile controls, photo-object depth, transparent cutouts, object supports and the deterministic renderer fixture. The repository’s `main` was not changed. The private source archive is `/home/ubuntu/frame-leap-unified-source.zip`, generated with `git archive` from the final source checkpoint.
