# Frame Leap

Frame Leap turns a photo into a platformer you can play alone or with a friend. Trace the furniture, place the start and door, then play the course. In solo play, boost to reach higher ledges. In co-op, brace to boost your partner, pull them up and reach the door together.

## Run it

Requires Node.js 22 or later.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) and select **Play solo** to start the three-course set. For co-op, choose **Make a course** and **Play starter set**. Give the second player the room code to enter under **Join game**. Both mark Ready, then the host starts.

Players can choose a display name when joining or creating a room and edit it in the lobby. There are no game accounts. Use a separate browser profile or device for each seat if your browser duplicates the tab’s session storage.

## Make a course

1. Take a picture or import a photo or panorama. The editor suggests horizontal ledges and lets you add or erase geometry by hand.
2. Drag Start, Door or Checkpoint onto a landing, or select the placement tool and tap. Leave room for both players if you plan to play together.
3. Select **Play solo** to run the draft yourself. Use **Test co-op** to try both characters locally, or **Open room** to play with a friend.
4. Clear a custom course with both players to unlock Publish. Published courses appear under **Join game → Browse courses**. Selecting a course creates a fresh private room.

The host can also open an optional MindAR map in the editor. Use the included tracking card on another screen or printed on paper. Open the map from a secure origin, grant camera access when asked, and point it at the card. Regular capture and play use the normal phone controls.

The starter set has three levels. In solo play, touch a checkpoint to save it and reach the door to clear the course. In co-op, both players need to touch the checkpoint, and a fall sends only the fallen player back. The host advances the pair after each shared clear.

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
npm start
```

The custom Node server runs Next.js and Socket.IO on the same origin. For two real phones, open the server’s network address from both devices or use a published HTTPS origin. The host must permit WebSocket connections. Keep `.frame-leap-data/` on a persistent volume if you want gallery courses to survive restarts. Live room state is held in memory. Set `PORT`, `HOSTNAME_BIND`, or `FRAME_LEAP_DATA_DIR` for the local or hosted environment as needed.

To host the solo build on Vercel, use the Next.js framework preset and set `NEXT_PUBLIC_FRAME_LEAP_MODE=solo` in the deployment environment before building. The starter set and photo editor run in the browser. Private rooms and the shared course gallery are available when running the custom Node server with the default build.

The UI uses Barlow Condensed, customized Radix primitives, square buttons, a Canvas 2D playfield and stable mobile viewport sizing. The phone run should check real Safari with the browser bars visible, the join keyboard, simultaneous movement and jumping, and returning to the room after an app switch.

## Build credits

- **Manus** started a separate bonus-course playtest for the boost, pull and finish sequence. [Manus playtest task](https://manus.im/app/6qpPYrTBcUTCRBkxsScmCW)
- **Mirelo** generated six game effects for wood, paper and ceramic landings, boost, pull and the team clear. Confirmed game events trigger the files in `public/audio/`.
- The sample café photo is a generated demo asset. Uploaded levels use the player’s selected image.

The code is [MIT-licensed](LICENSE.md). [Barlow Condensed’s SIL Open Font License](app/fonts/OFL.txt) applies to the bundled fonts.
