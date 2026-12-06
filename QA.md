# Validation record

## Automated checks

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed with no TypeScript errors. |
| `npm test` | 10 of 10 tests passed, including all three starter stages, the solo checkpoint/boost/fall rules, the Counterweight normal-jump limitation, the scripted Counterweight boost clear, and the four-course playlist. |
| Clean-checkout rehearsal | `npm ci --no-audit --no-fund && NEXT_PUBLIC_FRAME_LEAP_MODE=solo npm run build` succeeded from the source archive; `out/index.html` and all six MP3 files were present. |
| Static solo export | Built with `output: 'export'`; the title markup contains Play solo, Make a course and Play Counterweight, with no Join game button. |

## Browser checks (Chromium, local static build)

Run with Playwright-core 1.65.2 and `/usr/bin/chromium` against the exported `out/` directory. All 28 checks passed with no page errors, no console errors and no failed responses.

- Desktop 1280 × 800: title actions, visible Manus/Mirelo credit line, no horizontal overflow, and no Join button.
- Starter solo: Café Counter opens with the Canvas playfield and Boost control.
- Counterweight: the direct shortcut opens the course; a scripted run to the launch mark, a Boost and a walk into the door produces **Course clear**.
- Audio: all six `/audio/*.mp3` files return 200, have `audio/mpeg` content type, are 29,942 bytes each, and decode to 1.00 s mono audio in Chromium.
- Editor: the rear-camera input exists with `accept="image/*"` and `capture="environment"`; Import photo is a separate input. Importing `/home/ubuntu/test-table.jpg` shows the photo, generates five editable surfaces, and dragging Start changes its position. The draft enters Play solo as **My photo course**.
- Mobile 390 × 844 (emulated): title actions are visible with no horizontal overflow; the camera input keeps `capture="environment"`; Import photo is separate; the imported photo generates five surfaces and enters Play solo.
- Landscape 844 × 390 (emulated): title actions, editor import, generated stage and Play solo all work with no page errors.

This is emulated mobile Chromium, not a physical iPhone. iOS Safari and Android camera behavior should still be checked on real hardware before the jam.

## Published domain

The Manus publication succeeded at `https://frameleap-q79m3aa3.manus.space` (version `15bd854c4a900df7cbeb863bcc01c99283c42b7d`) with **owner** visibility. A direct anonymous request returns a 302 to the Manus login page, and the six audio URLs are gated the same way. The published game therefore cannot be exercised anonymously until the owner uses **Change visibility → Public** on the publish result card. The same checkpoint was exercised through the local static build above. No public visibility change was made by the agent.
