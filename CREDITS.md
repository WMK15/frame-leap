# Asset and build credits

This file marks the origin and license of the assets bundled with the unified Frame Leap game. The published solo build keeps user-selected photos in browser memory; it does not upload them to a gallery.

| Asset | Origin | Marking / license |
| --- | --- | --- |
| `public/audio/boost.mp3`, `clear.mp3`, `land-wood.mp3`, `land-paper.mp3`, `land-ceramic.mp3`, `pull.mp3` | Six game effects generated with **Mirelo AI** | Bundled with the Frame Leap source archive at commit `0c0b036`; credited in the title screen, README and this manifest. |
| `public/cafe.jpg` | Generated demo café scenery used by the three starter courses | Generated asset, not a photograph of a real venue. Included with the source archive. |
| `public/counterweight-cafe.webp` | Generated café panorama (1920 × 1080) used by the Counterweight course | Original demo scenery generated for the Manus Counterweight playtest; not a photograph of a real venue. |
| `app/fonts/barlow-condensed-700.woff2`, `barlow-condensed-900.woff2` | Barlow Condensed by Jeremy Tribby | SIL Open Font License 1.1; full text in `app/fonts/OFL.txt`. |
| `public/ar/card.png`, `public/ar/card.mind` | MindAR 1.2.5 example tracking card | MIT License, Copyright (c) 2020 hiukim; full notice in `public/ar/NOTICE.txt`. |
| `public/ar/map.html`, `public/ar/map.js` | Project AR map page using MindAR | Part of this MIT-licensed project; MindAR notices apply to the tracking assets. |
| Counterweight course design and integration | **Manus** | Original bonus-course playtest authored by Manus and adapted to this engine. The geometry and solo proof route are documented in the README and covered by `tests/game.test.ts`. |
| Application code | Frame Leap contributors | MIT License; see `LICENSE.md`. |

## Music and sound behavior

The game fetches and decodes the six MP3 files after the first user gesture. The files are 128 kbps, 48 kHz mono MP3s. Landing sounds are selected by platform material; boost, pull and clear are mapped to the corresponding game events.

## Photos and privacy

The starter and Counterweight scenery are generated demo images. **Take photo** and **Import photo** use native file inputs and keep the selected image in the browser for the local solo editor and run. The optional online room server is not part of the static jam deployment. No accounts, third-party sign-in, analytics, or public gallery are required by the deployed build.
