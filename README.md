# Frame Leap

Frame Leap turns a photo into a platformer you can play alone or with a friend. Take a photo, capture a panorama from the rear camera, or import an existing image; let the automatic ledge detector suggest furniture to stand on, adjust the geometry, place the start and door, then play the level. In solo play, boost to reach higher ledges. In co-op, brace to boost your partner, pull them up and reach the door together.

The submitted jam build runs solo. The three café starter levels and the Manus-authored **High Shelf** fourth level all run locally in the browser. Photo levels use a same-origin server endpoint for automatic ledge detection. Multiplayer builds add two-player rooms on the same site using the included Node and Socket.IO server.

## Run it

Requires Node.js 22 or later.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). **Play solo** starts the four-level set and **Make a level** opens the photo editor. To run locally with rooms enabled, use `npm run dev:online` instead of `npm run dev`.

The published site runs the Next.js server and the `/api/detect` route. For a production run, build once and start the custom Node server:

```sh
npm run build
npm start
```

The included `Dockerfile` enables rooms at build time, runs the custom Node server, and exposes `/api/health` for container readiness. Pass `--build-arg NEXT_PUBLIC_FRAME_LEAP_MODE=solo` for a solo container. For a multiplayer build outside Docker, set `NEXT_PUBLIC_FRAME_LEAP_MODE=online` before `npm run build` and serve it with `npm start`. Keep `/socket.io/`, `/api/room-photo/`, and the app on the same origin and instance. Live rooms and their private photo assets are held in that server process.

Choose **Host game** to open a room with the starter levels, or choose **Open room** in the photo editor to share a custom level. Your partner enters a name and the code through **Join game**, or opens the invite link. Both players mark **Ready**, then the host starts the run. Both reach the same door to clear a level.

Automatic detection calls `POST /api/detect` with one JPEG data URL. The server uses the Manus-managed OpenAI-compatible endpoint and the `gpt-5-mini` vision model with a strict JSON schema. `MANUS_API_URL` and `MANUS_API_KEY` (or the `BUILT_IN_FORGE_*` fallbacks) are read only on the server. If they are absent, the endpoint returns a short unavailable response and the editor keeps its local contrast-based ledges. No API key is sent to the browser.

## Make a level

1. Select **Make a level → Take photo** to open the device camera through a native file input with `capture="environment"` on supported iOS and Android browsers, or select **Import photo** to choose an existing image. Both paths accept an image, scale it for the stage and keep it in the browser.
2. Select **Capture panorama** for the separate rear-camera panorama path. It starts an inline, muted camera preview with `audio: false` from the button press. Take two to four shots while panning right; the previous shot appears as a ghost guide over the right third of the preview. The shots are aligned on small grayscale copies, stitched with a blended seam, and shown in a preview before acceptance. A weak last overlap is called out and blocks **Use panorama** until that shot is retaken. **Retake last shot** removes only the final frame; **Add another shot** returns to the live preview while the stream is still running. Leaving, cancelling, or accepting stops every camera track. Camera denial or a busy/unavailable camera explains the problem and offers **Import photo instead**, which uses the normal image input for JPEG panoramas taken in the phone's Camera app.
3. A full-page, ink-bordered **Detecting ledges…** state appears for every accepted photo or panorama. It covers the header, photo and editor controls, prevents interaction underneath, marks the editor busy for assistive technology and disables **Play solo** until the request settles. The small amber indicator is indeterminate rather than a fake percentage, and it stops animating under `prefers-reduced-motion: reduce`. The draft image and layout remain in place while the request runs, then the editor returns with either the returned ledges or the local fallback.
4. Detection sends one 960 × 540 JPEG of the exact playable crop to this site's server. Canvas re-encoding strips most photo metadata. The detector returns at most eight normalized horizontal ledges and up to sixteen physical photo objects with compact 6–16-point normalized silhouettes, a foreground/midground/background depth, a wood/paper/ceramic landing material, and an optional wide, flat support. Results are validated, snapped to nearby local contrast edges where possible, and shown as editable one-way platforms. A support is added only for an appropriate non-background object, and Start/Door are nudged out of a foreground cutout so a level cannot spawn hidden. The AI result never silently replaces edits. Drawing, placing Start/Door or changing the level marks the draft as edited, and a late result is discarded with “AI result skipped to keep your edits.” New photos cancel older requests, and unmounting the editor aborts the active request. A timeout, rate limit or service error leaves the local ledges ready to edit.
5. Accepted photo objects become tight transparent cutouts on image load, capped at twelve cutouts, 720 px per edge, 520k pixels per cutout and 2.4M pixels total. Midground cutouts draw behind the platforms and actors; foreground cutouts draw after the actors, so the receipt disappears behind occupied pixels and stays visible through transparent gaps. Objects are culled off-screen and depth-sorted by their bottom edge. The original physics and editable ledges remain in charge; object supports are ordinary one-way platforms and can be erased in the editor.
6. Drag Start, Door or Checkpoint onto a landing, or select a placement tool and tap. Add one-way or solid geometry by hand at any time. A wide panorama keeps a usable editing height and scrolls horizontally inside the editor, so both edges and the Start/Door markers can be reached without shrinking the image. Start and Door positions stay in image coordinates as the editor scrolls. In play, the normal camera follow and world-edge limits still apply.
7. Select **Play solo** to run the draft yourself. On builds with the optional online server, **Test co-op** tries both characters locally and **Open room** creates a shared room.
8. Clearing a custom level in a private room can unlock Publish; published levels appear under **Join game → Browse levels**. This is only available with the custom Node server and online mode.

The editor also links to an optional MindAR map. Use the included tracking card on another screen or printed on paper. Open the map from a secure origin, grant camera access when asked, and point it at the card. Regular capture and play use the normal phone controls.

## Detection privacy and limits

The detection route accepts only `application/json` with a JPEG or PNG data URL of at most 480 KB, a request body of at most 700,000 characters, and at most eight returned ledges plus sixteen objects. It does not fetch remote URLs and does not save, log or publish image bytes. The endpoint applies a 45-second upstream timeout, three concurrent upstream calls, four requests per minute per hashed client address and 24 per minute globally. A failure returns a short error and never blocks local editing. Panorama frames stay in browser memory; only the single resized JPEG of the accepted, playable panorama is sent to the detector. The final world image is capped at 2500 × 540, while the detection request remains capped at 960 × 540. Stored room and gallery levels validate optional object data and drop malformed objects, so levels created before photo objects remain playable.

## The four levels

The three starter stages are **Café Counter** (960 × 540), **The Long Table** (1200 × 614) and **Last Order** (1280 × 675), all using the generated café photo. In solo play, touch a checkpoint to save it and reach the door to clear the level. In co-op, both players need to touch the checkpoint, and a fall sends only the fallen player back.

**High Shelf** is the fourth level, adapted from the original Counterweight playtest for this engine. It uses the generated café panorama `/counterweight-cafe.webp` and a 960 × 540 world:

| Element | Geometry |
| --- | --- |
| Counter floor | `x 0, y 460, 960 × 80`, solid wood |
| High ledge | `x 600, y 350, 300 × 18`, one-way wood; 110 px above the counter |
| Start | `x 150, y 460` |
| Checkpoint | `x 620, y 301, 120 × 49`, on the high ledge |
| Door | `x 760, y 301, 100 × 49`, on the high ledge |

A normal jump rises about 85 px in this engine and cannot reach the 110 px ledge. Run to roughly `x 520`, press **Boost** (a 156 px rise) and keep moving right; the arc lands around `x 706` on the high ledge and banks the checkpoint. Walk into the door zone and hold it for 0.3 s to clear. The automated test `High Shelf: a normal jump cannot reach the 110 px ledge, but the solo boost can` scripts exactly that route. The original two-person brace, catch and pull sequence is preserved in the co-op rules and can be tried with **Test co-op** when the optional server build is running.

## Controls

| Action | Phone | Keyboard |
| --- | --- | --- |
| Move | Left and right | Arrow keys or A/D |
| Jump | Jump | Space, Up, or W |
| Boost in solo, brace or pull in co-op | Boost or contextual Help | H, E, or Shift |

Boost recharges on landing. In **Test co-op**, use A/D/W/E for player one and Left/Right/Up/Shift for player two. On one phone, use **Switch player** in the game menu. The menu also offers sound, checkpoint return and a way to leave the run.

## Checks and hosting

```sh
npm run typecheck
npm test
npm run build
```

The production server serves the game and the vision route from one origin. The optional online build runs the custom Node server with Next.js and Socket.IO on the same origin:

```sh
npm run dev:online
npm start
```

For two real phones, open the server’s network address from both devices or use a published HTTPS origin. The host must permit WebSocket connections. Keep `.frame-leap-data/` on a persistent volume if you want gallery levels to survive restarts. Live room state is held in memory. Set `PORT`, `HOSTNAME_BIND`, or `FRAME_LEAP_DATA_DIR` for the local or hosted environment as needed.

The UI uses Barlow Condensed, customized Radix primitives, square buttons, a Canvas 2D playfield and stable mobile viewport sizing. On phone-sized portrait screens the two thumb clusters sit in the lower-middle grip area, lifted by a viewport-responsive 40–70 px clamp above the existing 64 px badge clearance; short landscape screens use a smaller 16–32 px lift. Both clusters stay at least 48 × 48 CSS pixels, with directions on the left and Jump/Boost on the right. Camera capture, panorama stitching and photo import were tested in emulated Chromium with a synthetic camera stream, not on a physical iPhone or Pixel. The panorama tests use actually overlapping synthetic frames, a deliberately poor overlap, camera denial and a 2400 × 540 import at a 320 × 710 viewport. The public badge-safe checks used Chromium at 1280 × 720, 320 × 710 and 844 × 390; see `QA.md`.

## Build credits

- **Manus** authored the original Counterweight playtest and its adaptation as the **High Shelf** fourth level. The published co-op rules retain brace, boost, pull and the two-person finish.
- **Manus** authored the panorama capture workflow and the full-page AI detection state in this build. The panorama code aligns bounded grayscale copies, stitches at most four shots, keeps the output within the existing world limits, and never uploads the individual camera frames.
- **Manus** authored the photo-object renderer and cutout pipeline: validated object data, depth ordering, transparent silhouettes, bounded cutout caching, culling and optional one-way supports. The objects come from the same OpenAI GPT-5 mini scene request; there is no separate model or app.
- **Mirelo** generated six game effects for wood, paper and ceramic landings, boost, pull and the team clear. Confirmed game events trigger the files in `public/audio/`.
- Automatic photo-ledge detection uses **OpenAI GPT-5 mini** through the Manus-managed OpenAI-compatible API. The model runs only on the server; the browser sends one resized, metadata-reduced JPEG to `/api/detect`.
- The café photos (`public/cafe.jpg` and `public/counterweight-cafe.webp`) are generated demo scenery, not photographs of a real venue or personal data. Uploaded levels use the player’s selected image and stay in the browser for solo runs.
- The code is [MIT-licensed](LICENSE.md). [Barlow Condensed’s SIL Open Font License](app/fonts/OFL.txt) applies to the bundled fonts. MindAR’s example card and map assets are MIT-licensed; see `public/ar/NOTICE.txt`.

See [CREDITS.md](CREDITS.md) for the per-asset manifest and [QA.md](QA.md) for the checks actually run and the published-site visibility gate.
