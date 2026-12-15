# Budget burner

A virtual fireplace that burns euro notes at your team's hourly spend rate. It’s a visual timer, not a financial ledger.

**Total budget burnt** counts the full value of every note that lands in the fire, not the exact cost of the meeting so far. End the meeting early and you still can’t pull half a note back out.

[Open Budget Burner in your browser](https://alecalanis.github.io/budget-burner-app/budget-burner.html)

## Run locally

Open [budget-burner.html](./budget-burner.html) in a modern browser with WebGL 2, WebP and `DecompressionStream` support. The file contains the engine, styles, shaders, banknotes, textures and audio. No server, internet connection or installation is needed to run it. The budget controls still work if 3D rendering is unavailable.

- **Top right:** Set the number of people (1–50) and the hourly rate per person. New sessions default to five people at €150 per hour each (€750/hour total). Saved sessions retain their own rate.
- **Middle right:** Click the bill icon to throw the last selected denomination. Hover for one second or use the **⋯** button to choose another.
- **Bottom right:** Pause or resume automatic burning, or toggle fire audio. Hover over the speaker or press **↓** while it is focused to open the volume controls. Audio starts muted.
- **Picture-in-Picture:** The first button in the bottom row moves the live fireplace and its controls into an always-on-top window. Close it or select **Return to this tab** to bring the same session back. The button only appears in browsers with Document Picture-in-Picture support, and closing the original tab also closes the floating window.
- **Restart:** The circular arrow next to the speaker clears the timer, budget, and ash without changing your settings. If auto burn is running, it immediately throws a new opening bill. If paused, it waits until you resume.
- **Status line:** See elapsed burn time, the next denomination, and how long the current bills will cover. Pause freezes both timers, but manual throws and the fireplace animation remain available. The total updates when a note lands.

## Fire quality

Choose **Budget settings → Fire quality → Apply settings**. No restart or separate download is needed. The selection is saved in the session URL. It does not change the budget, timing or sound.

| Mode | Frame cap | Rendering |
| --- | --- | --- |
| Auto (default) | 30 fps | Starts at Medium. Drops a level under sustained load and raises detail after sustained spare capacity. |
| Low | 20 fps | Best for older laptops and screen sharing. Half-resolution flames, 20 samples per ray. |
| Medium | 30 fps | 68% flame resolution, 32 samples per ray. |
| High | 60 fps | Full-resolution flames, 44 samples per ray, bloom and heat shimmer. |

Low and Medium skip the full-frame effects pass and render notes and logs at higher resolution than the flames. The interface stays at the display's native CSS resolution. Frame caps are limits, not guaranteed frame rates.

## Resume or share a session

Copy the current URL. It contains a versioned, gzip-compressed snapshot encoded as URL-safe Base64 in `?state=…`. If your browser restricts query updates for local files, the app uses `#state=…` instead. To guarantee a query URL locally, run `python3 -m http.server 8000` from this folder and open `http://localhost:8000/budget-burner.html`.

The URL stores the total, timer, pause state, remaining prepaid budget, next note, and control settings. It updates when a note is thrown or lands, when settings change, and after one minute without a checkpoint while the timer is running. The on-screen timers still update every second. No browser storage is required. Time spent with the page closed does not count. A note already in flight is added to the total when resuming from the URL without buying time twice; transient animations are not replayed. Older links retain their totals and settings and start a fresh prepaid balance. Restored audio still needs a click to start.

## Development

Edit [src/](./src/) and [assets/](./assets/), not the generated HTML. Build with Node.js 20+, npm and FFmpeg with the `libwebp` encoder on your PATH:

```sh
npm ci
npm run build
npm test
```

Only dependency installation needs a network connection. [build.js](./build.js) bundles the modules with esbuild and fills the template to produce **one file**, [budget-burner.html](./budget-burner.html). Open it directly to preview. Rebuild after editing.

Before Base64 encoding, the build gzips the renderer and converts the source JPEGs to WebP at their original dimensions, keeping the JPEG when smaller. The MP3 is embedded unchanged. The browser decompresses the renderer locally; the controls load independently.

- [main.js](./src/main.js) wires the timer, controls and budget to [session.js](./src/session.js) and [pip.js](./src/pip.js).
- [fireplace.js](./src/fireplace.js) coordinates the hearth, bills, particles, flame volume and heat passes. The GLSL files are bundled as shader strings.
- [audio.js](./src/audio.js) mixes the recording and procedural effects. [crackles.js](./src/crackles.js) detects the sharp attacks and handles loop timing.

## How it works

- **Timing:** Auto burn throws a weighted-random note on startup. Its value buys time at the team's current spend rate: a €50 note buys four minutes at €750/hour, regardless of the next denomination. The next note is thrown when the balance runs out. Manual throws buy extra time, and changing the rate recalculates how long the remaining budget will last.
- **Throws:** Each note rises from below the view and briefly shows its front before fluttering along a randomized arc. Notes can flip, turn upside down or land reverse-side up. The total still changes only on landing.
- **Rendering:** Three.js renders the hearth and deforming banknotes. A reduced-resolution depth pass clips the ray-marched fire and smoke against logs, notes, and burned-through holes. Up to six simultaneous paper flames follow the curling notes in the same volume as the wood fire. Sparks and tumbling flakes rise from the burn front. Paper ash accumulates over a permanent bed of wood ash, soot and charcoal.
- **Heat:** A 160 × 128 GPU simulation carries velocity and heat upwards from the logs and burning paper. It bends the flame volume at all quality levels. Only High detail adds heat shimmer and localized bloom. The renderer reuses the logs' depth buffer between throws, refreshing it for moving or burning paper and camera changes.
- **Audio:** Web Audio decodes a 29-second stereo fireplace loop on first activation. Treble transients in the decoded samples drive spark showers using the playback clock. The stereo balance and intensity influence their location and size. Landing bills add a synthesized rustle. Muted playback uses independent visual showers. A synthetic fire remains available if MP3 decoding fails.
- **Picture-in-Picture:** The original tab owns the session and its shareable URL. The floating window hosts the same fireplace and controls, so there is no second timer or budget.

## License and third-party notices

The original Budget Burner code and documentation are licensed under the [GNU Affero General Public License, version 3 only](./LICENSE) (`AGPL-3.0-only`). Keep the license and notices with redistributed copies.

- **Banknotes:** The embedded photographs are the European Central Bank's [72 dpi specimen images](https://www.ecb.europa.eu/euro/banknotes/images/html/index.en.html): Europa-series notes from €5 to €200, plus the first-series €500. Both sides retain the ECB specimen markings. These images are not relicensed under the AGPL; the ECB's reproduction rules apply.
- **Three.js:** [Three.js 0.169.0](https://github.com/mrdoob/three.js/blob/r169/LICENSE) is bundled with its MIT license.
- **Audio:** [Fireplace Sound loop](https://opengameart.org/content/fireplace-sound-loop) by PagDev, CC0. Converted from stereo WAV to 128 kbps MP3 with +12 dB gain.
- **Textures:** [Bark Brown 01](https://polyhaven.com/a/bark_brown_01) (Poly Haven, color and displacement) and [Burnt wood texture](https://libreshot.com/burnt-wood-texture/) (Martin Vorel, LibreShot), CC0. Resized and JPEG-compressed.
- **Branding:** The software license does not grant permission to imply that a fork is the official Budget Burner project or that its maintainers endorse it. You may identify Budget Burner as the source of a fork.
