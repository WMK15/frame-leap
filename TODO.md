# Frame Leap — unified jam build

## Source and design

- [x] Replace the earlier standalone Vite Counterweight playtest with the working Next.js source from archive commit `0c0b036cb2c12d6ce87c12611b0b2ce692d7ecfe`, preserving the cream/ink square-button design, Barlow Condensed typography, three café starter stages, photo editor, camera/import inputs, detected and editable ledges, draggable Start and Door, solo Boost, and all six bundled Mirelo effects.
  - Evidence: `app/`, `components/`, `lib/`, `public/audio/` and `tests/` now come from the archive; `npm run typecheck`, `npm test` and `NEXT_PUBLIC_FRAME_LEAP_MODE=solo npm run build` pass.
- [x] Use the browser-only solo build as the deployable baseline and remove the non-working online entry point from the static title screen.
  - Evidence: `ONLINE_ROOMS` is false when `NEXT_PUBLIC_FRAME_LEAP_MODE=solo`; the static export contains Play solo, Make a course and Play Counterweight, with no Join game. The optional custom Node/Socket.IO build remains available through `npm run dev:online`.

## Title and course flow

- [x] Put Play solo and Make a course on the title screen, plus a direct Play Counterweight shortcut. Play solo launches alone and runs the three starter stages followed by Counterweight; no second device is required.
  - Evidence: browser QA opened Café Counter from Play solo and Counterweight from the shortcut; `PLAY_LEVELS` is covered by a unit test.
- [x] Keep the photo editor usable from the top-level game: Make a course > Take photo uses a native `input[type=file][accept="image/*"][capture="environment"]`; Import photo remains a separate input. A selected photo appears on the stage, generates editable ledges, and can enter Play solo locally.
  - Evidence: Playwright imported `/home/ubuntu/test-table.jpg`, found five editable surfaces, dragged Start, and entered a local run in desktop and 390 × 844 emulated mobile Chromium. Physical iPhone testing was not performed.

## Counterweight integration

- [x] Add the original Counterweight course as a fourth course in the same engine, with generated café-panorama scenery and adapted geometry: counter at `y 460`, high ledge at `y 350` (110 px above), start at `x 150`, checkpoint `620–740`, door `760–860`.
  - Evidence: `COUNTERWEIGHT_LEVEL` in `lib/levels.ts`; the scripted browser run cleared it, and the unit test proves a normal jump cannot reach the ledge while the solo boost can.
- [x] Preserve the original brace, boost, pull and two-person finish rules for optional local/co-op testing, and document the solo proof route.
  - Evidence: existing `lib/game.ts` co-op rules are unchanged; README documents the 110 px ledge, 85 px normal jump and 156 px boost.

## Assets and credits

- [x] Mark generated and licensed assets and credit the Manus-authored Counterweight integration and Mirelo audio visibly and in project docs.
  - Evidence: title-screen credit line; `CREDITS.md` asset table; README build credits; Barlow OFL and MindAR notices retained.

## Deployment and delivery

- [x] Publish the updated game on the existing Manus Webdev project and HTTPS domain; leave task and repository private.
  - Evidence: version `15bd854c4a900df7cbeb863bcc01c99283c42b7d` published at `https://frameleap-q79m3aa3.manus.space` with owner visibility; see `QA.md` for the direct-access gate.
- [x] Provide the updated source as a private downloadable archive from this task, excluding dependencies, build output and Git history.
  - Evidence: `/home/ubuntu/frame-leap-unified-source.zip` (735 KB), built with `git archive` from the checkpoint.
- [x] Report the live URL, checks actually run, and the explicit judge visibility requirement.
  - Evidence: `QA.md` and the final delivery report; judges need Change visibility → Public on the publish result card.
