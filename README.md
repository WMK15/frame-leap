# Frame Leap

Frame Leap turns a photo into a platformer you can play alone or with a friend. Trace the furniture, place the start and door, then play the course. In solo play, boost to reach higher ledges. In co-op, brace to boost your partner, pull them up and reach the door together.

The published jam build is the browser-only solo version. It needs no account, second device, server or network connection beyond loading the page. The three café starter courses and the Manus-authored **Counterweight** bonus course all run locally in the browser.

## Run it

Requires Node.js 22 or later.

```sh
npm ci
NEXT_PUBLIC_FRAME_LEAP_MODE=solo npm run dev
```

Open [localhost:3000](http://localhost:3000). **Play solo** starts the four-course set; **Make a course** opens the photo editor; **Play Counterweight** jumps straight to the bonus course. The static deployment is built with:

```sh
NEXT_PUBLIC_FRAME_LEAP_MODE=solo npm run build
```

`next.config.ts` uses `output: 'export'`, so the static site is written to `out/` with `index.html` at the root. The solo build hides the Join game and online room controls rather than showing a button that cannot work without the optional Socket.IO server.

## Make a course

1. Select **Make a course → Take photo** to open the device camera through a native file input with `capture="environment"` on supported iOS and Android browsers, or select **Import photo** to choose an existing image. Both paths accept an image, scale it for the stage and keep it in the browser.
2. The editor suggests horizontal ledges from the photo and lets you add one-way or solid geometry by hand. Drag Start, Door or Checkpoint onto a landing, or select the placement tool and tap.
3. Select **Play solo** to run the draft yourself. On builds with the optional online server, **Test co-op** tries both characters locally and **Open room** creates a shared room.
4. Clearing a custom course in a private room can unlock Publish; published courses appear under **Join game → Browse courses**. This is only available with the custom Node server, not the static jam deployment.

The editor also links to an optional MindAR map. Use the included tracking card on another screen or printed on paper. Open the map from a secure origin, grant camera access when asked, and point it at the card. Regular capture and play use the normal phone controls.

## The four courses

The three starter stages are **Café Counter** (960 × 540), **The Long Table** (1200 × 614) and **Last Order** (1280 × 675), all using the generated café photo. In solo play, touch a checkpoint to save it and reach the door to clear the course. In co-op, both players need to touch the checkpoint, and a fall sends only the fallen player back.

**Counterweight** is the original bonus course adapted to this engine. It uses the generated café panorama `/counterweight-cafe.webp` and a 960 × 540 world:

| Element | Geometry |
| --- | --- |
| Counter floor | `x 0, y 460, 960 × 80`, solid wood |
| High ledge | `x 600, y 350, 300 × 18`, one-way wood; 110 px above the counter |
| Start | `x 150, y 460` |
| Checkpoint | `x 620, y 301, 120 × 49`, on the high ledge |
| Door | `x 760, y 301, 100 × 49`, on the high ledge |

A normal jump rises about 85 px in this engine and cannot reach the 110 px ledge. Run to roughly `x 520`, press **Boost** (a 156 px rise) and keep moving right; the arc lands around `x 706` on the high ledge and banks the checkpoint. Walk into the door zone and hold it for 0.3 s to clear. The automated test `Counterweight: a normal jump cannot reach the 110 px ledge, but the solo boost can` scripts exactly that route. The original two-person brace, catch and pull sequence is preserved in the co-op rules and can be tried with **Test co-op** when the optional server build is running.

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
NEXT_PUBLIC_FRAME_LEAP_MODE=solo npm run build
```

The static build is the deployed jam baseline. The optional online build runs the custom Node server with Next.js and Socket.IO on the same origin:

```sh
npm run dev:online
npm start
```

For two real phones, open the server’s network address from both devices or use a published HTTPS origin. The host must permit WebSocket connections. Keep `.frame-leap-data/` on a persistent volume if you want gallery courses to survive restarts. Live room state is held in memory. Set `PORT`, `HOSTNAME_BIND`, or `FRAME_LEAP_DATA_DIR` for the local or hosted environment as needed.

The UI uses Barlow Condensed, customized Radix primitives, square buttons, a Canvas 2D playfield and stable mobile viewport sizing. Camera capture and photo import were tested in an emulated mobile Chromium viewport, not on a physical iPhone.

## Build credits

- **Manus** authored the original Counterweight bonus-course playtest and its integration into this game. The published co-op rules retain brace, boost, pull and the two-person finish.
- **Mirelo** generated six game effects for wood, paper and ceramic landings, boost, pull and the team clear. Confirmed game events trigger the files in `public/audio/`.
- The café photos (`public/cafe.jpg` and `public/counterweight-cafe.webp`) are generated demo scenery, not photographs of a real venue or personal data. Uploaded levels use the player’s selected image and stay in the browser for solo runs.
- The code is [MIT-licensed](LICENSE.md). [Barlow Condensed’s SIL Open Font License](app/fonts/OFL.txt) applies to the bundled fonts. MindAR’s example card and map assets are MIT-licensed; see `public/ar/NOTICE.txt`.

See [CREDITS.md](CREDITS.md) for the per-asset manifest and [QA.md](QA.md) for the checks actually run and the published-site visibility gate.
