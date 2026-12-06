# Asset and build credits

This file marks the origin and license of the assets bundled with the unified Frame Leap game. The published solo build keeps the full user-selected photo in browser memory; it sends one resized JPEG to this site's server for automatic ledge detection and does not publish it to a gallery.

| Asset | Origin | Marking / license |
| --- | --- | --- |
| `public/audio/boost.mp3`, `clear.mp3`, `land-wood.mp3`, `land-paper.mp3`, `land-ceramic.mp3`, `pull.mp3` | Six game effects generated with **Mirelo AI** | Bundled with the Frame Leap source archive at commit `0c0b036`; credited in the title screen, README and this manifest. |
| `public/cafe.jpg` | Generated demo café scenery used by the three starter levels | Generated asset, not a photograph of a real venue. Included with the source archive. |
| `public/counterweight-cafe.webp` | Generated café panorama (1920 × 1080) used by the High Shelf fourth level | Original demo scenery generated for the Manus Counterweight playtest; not a photograph of a real venue. |
| `app/fonts/barlow-condensed-700.woff2`, `barlow-condensed-900.woff2` | Barlow Condensed by Jeremy Tribby | SIL Open Font License 1.1; full text in `app/fonts/OFL.txt`. |
| `public/ar/card.png`, `public/ar/card.mind` | MindAR 1.2.5 example tracking card | MIT License, Copyright (c) 2020 hiukim; full notice in `public/ar/NOTICE.txt`. |
| `public/ar/map.html`, `public/ar/map.js` | Project AR map page using MindAR | Part of this MIT-licensed project; MindAR notices apply to the tracking assets. |
| High Shelf level design and integration | **Manus** | Original Counterweight playtest authored by Manus and adapted as the High Shelf fourth level. The geometry and solo proof route are documented in the README and covered by `tests/game.test.ts`. |
| Automatic photo-ledge and photo-object detection | **OpenAI GPT-5 mini**, called through the Manus-managed OpenAI-compatible API | Server-side only, using a strict JSON schema and a resized JPEG of the exact playable crop. Returns up to eight ledges and sixteen physical objects with compact normalized silhouettes, depth, material and optional supports. No browser-side model call and no image persistence; results are validated and capped by `lib/vision.ts`, `lib/object-data.ts` and `app/api/detect/route.ts`. |
| Photo-object cutouts and 2.5D depth rendering | **Manus** | Original client code in `lib/cutouts.ts` and `components/playfield.tsx`. Tight transparent cutouts are built on image load with a bounded total pixel budget, drawn behind or in front of actors by depth, culled off-screen and sorted by bottom edge. Detected supports become ordinary editable one-way platforms. |
| Panorama capture, stitching and full-page detection state | **Manus** | Original client code in `components/panorama-capture.tsx`, `lib/panorama.ts` and `components/photo-editor.tsx`. The rear-camera stream is muted and browser-only; frames are aligned and stitched locally. The final accepted panorama is capped at 2500 × 540, and only one resized 960 × 540 JPEG is sent to the detector. |
| Application code | Frame Leap contributors | MIT License; see `LICENSE.md`. |

## Music and sound behavior

The game fetches and decodes the six MP3 files after the first user gesture. The files are 128 kbps, 48 kHz mono MP3s. Landing sounds are selected by platform material; boost, pull and clear are mapped to the corresponding game events.

## Photos and privacy

The starter and High Shelf scenery are generated demo images. **Take photo** and **Import photo** use native file inputs. **Capture panorama** uses a separate rear-facing camera preview with no microphone; its two to four frames stay in browser memory and are aligned and stitched locally. The browser keeps the selected image for the local editor and run; after a photo or panorama is accepted, it re-encodes one 960 × 540 JPEG of the exact playable crop and posts it to the same-origin `/api/detect` route. Canvas re-encoding strips most metadata. The route does not fetch remote URLs, log or save the image bytes, and applies a 45-second timeout plus per-client and global rate limits. The optional online room server is not enabled by default. No accounts, third-party sign-in, analytics, or public gallery are required by the deployed build.

## Controls

The phone control layout keeps both thumb clusters above a 64 px hosted-badge clearance and lifts them into the lower-middle grip area with a viewport-responsive clamp: 40–70 px in portrait and 16–32 px on short landscape screens. Directions stay on the left, Jump/Boost on the right, each at least 48 × 48 CSS pixels. Pointer capture keeps held directions and Jump/Boost independent; pointer cancellation, menu, focus and keyboard controls remain in place.
