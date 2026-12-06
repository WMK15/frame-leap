# Validation record

## Automated checks

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed with no TypeScript errors. |
| `npm test` | 11 of 11 tests passed: the three starter stages, solo checkpoint/boost/fall rules, the Counterweight normal-jump limitation and boost clear, the four-course playlist, and vision response validation, capping, material filtering and nearby-edge snapping. |
| Production build | `npm run build` succeeded. The route table contains `/`, the `_next` assets, and dynamic `ƒ /api/detect` and `ƒ /api/health`; there is no static-export output. |

## Server-side vision checks

| Check | Result |
| --- | --- |
| Managed live endpoint | Actual image requests through the Manus-managed OpenAI-compatible endpoint returned distinct, plausible ledge sets for three different photos. The café photo produced 2 AI ledges and the Counterweight panorama produced 4; the normalized geometry differed between photos. |
| Local production server | `npm start` ran on `127.0.0.1:3100`; `GET /api/health` returned 200 and `POST /api/detect` returned 200 with validated ledges for a real photo. |
| Browser success path | Playwright imported a photo, observed “Detecting ledges…”, received AI ledges, and found them as editable one-way platforms in the editor. |
| Failure recovery | A forced 502 response showed the short unavailable message and left the local contrast ledges ready to edit. |
| Race handling | With overlapping requests, the latest request won and the earlier result was discarded. |
| Edit preservation | A detection result arriving after Start was moved was skipped with “AI result skipped to keep your edits.” |
| Request bounds | The route accepts only JSON with a JPEG/PNG data URL under 480 KB, rejects a body over 700,000 characters, caps results at 8 ledges, uses a 20-second upstream timeout, allows 3 concurrent upstream calls, and applies 4 requests/minute per hashed client and 24/minute globally. Image bytes are not logged or saved. |

## Browser checks (Chromium)

The earlier 28-check local static pass covered title actions, starter solo, the scripted Counterweight clear, all six `/audio/*.mp3` files (200, `audio/mpeg`, 29,942 bytes each, 1.00 s mono), the camera input (`accept="image/*"`, `capture="environment"`), a separate Import photo input, five generated local ledges, draggable Start, and Play solo on desktop, 390 × 844 and landscape 844 × 390 emulated viewports.

For the badge-safe revision, public-site checks at 1280 × 720, 320 × 710 and 844 × 390 verified that each of the four game controls and the editor’s Play solo button hit their own button rather than the Manus content root, did not intersect the badge, and responded to real pointer presses. The measured badge rectangles were `1118,664,146×40` at 1280, `158,654` at 320 and `682,334` at 844; the game controls were kept clear of them. Moving, jumping, spending Boost and starting Play solo all worked.

This is emulated mobile Chromium, not a physical iPhone. iOS Safari and Android camera behavior should still be checked on real hardware before the jam.

## Published domain

The game is published on the existing Manus project at `https://frameleap-q79m3aa3.manus.space`, version `81fe8ca4d4ee37f0a9f5d3a6c8425138825d5fe4`, with public visibility. It uses server/container hosting with `/api/health` as the readiness path, so `/api/detect` is served by the same HTTPS origin as the game. `GET /api/health` returned 200 with `{"ok":true}` and the game root returned 200 HTML.

## Final public HTTPS checks

These checks ran against `https://frameleap-q79m3aa3.manus.space` on 2026-12-06, not against a local build.

- **Two-photo vision:** Importing `/home/ubuntu/test-table.jpg` produced “AI suggested 3 ledges” with 4 one-way surfaces after preserved local support geometry; the browser sent an 84,459-byte JSON body containing only a JPEG data URL. Importing `public/counterweight-cafe.webp` produced “AI suggested 4 ledges” with 5 one-way surfaces and a 91,839-byte request. Both `/api/detect` responses were 200 `application/json`; the geometry differed between photos. The screenshots show AI-ledges on the café table and the counter panorama.
- **Failure recovery:** A forced 502 on the public `/api/detect` request showed “AI detection is unavailable. Local ledges are ready to edit.” and kept the local surfaces and Play solo usable.
- **Complete photo run:** After successful detection, the Door tool and map were clicked with the mouse, Play solo was clicked, and Move right was held with a real pointer press. The run ended on the public “Course clear” screen for “My photo course.”
- **Badge and pointer activation:** The public badge rectangles measured `1118,664,146×40` at 1280 × 720, `158,654,146×40` at 320 × 710 and `682,334,146×40` at 844 × 390. Every game control center hit its own button (never `MANUS-CONTENT-ROOT`), every control box avoided the badge, and real pointer presses moved, jumped, spent Boost and started the editor’s Play solo run. The editor Play solo button also avoided the badge at all three sizes.
- **Audio:** All six `/audio/*.mp3` files returned 200 `audio/mpeg`, were 29,942 bytes each, decoded to 1.00 s mono audio in Chromium, and are the bundled Mirelo effects.
- **Page errors:** No page errors were recorded in the public vision, photo-run or badge checks.

The public checks used emulated mobile Chromium, not a physical iPhone. The task and the GitHub repository remain private; judges need the public site URL, not a Manus login.
