# Budget burner

A virtual fireplace that burns euro notes at your team's hourly spend rate. It’s a visual timer, not a financial ledger.

[Open Budget Burner in your browser](https://alecalanis.github.io/budget-burner-app/budget-burner.html)

## Run locally

Open [budget-burner.html](./budget-burner.html) in a browser with WebGL 2. There’s no build step, package installation, or server. The page loads pinned Three.js 0.169.0 from a CDN, so it needs an internet connection to render the fireplace. The budget controls still work if 3D rendering is unavailable.

- **Top right:** Set the number of people (1–50) and the hourly rate per person. The default is five people at €100 per hour each.
- **Middle right:** Click the bill icon to throw the last selected denomination. Hover for one second or use the **⋯** button to choose another.
- **Bottom right:** Pause or resume automatic burning, or toggle fire audio. Hover over the speaker or press **↓** while it is focused to open the volume controls. Audio starts muted.
- **Picture-in-Picture:** The first button in the bottom row moves the live fireplace and its controls into an always-on-top window. Close it or select **Return to this tab** to bring the same session back. The button only appears in browsers with Document Picture-in-Picture support, and closing the original tab also closes the floating window.
- **Restart:** The circular arrow next to the speaker clears the timer, budget, and ash without changing your settings. If auto burn is running, it immediately throws a new opening bill. If paused, it waits until you resume.
- **Status line:** See elapsed burn time, the next denomination, and how long the current bills will cover. Pause freezes both timers, but manual throws and the fireplace animation remain available. The total updates when a note lands.

## Resume or share a session

Copy the current URL. It contains a versioned, gzip-compressed snapshot encoded as URL-safe Base64 in `?state=…`. If your browser restricts query updates for local files, the app uses `#state=…` instead. To guarantee a query URL locally, run `python3 -m http.server 8000` from this folder and open `http://localhost:8000/budget-burner.html`.

The URL stores the total, timer, pause state, remaining prepaid budget, next note, and control settings. It updates when a note is thrown or lands, when settings change, and after one minute without a checkpoint while the timer is running. The on-screen timers still update every second. No browser storage is required. Time spent with the page closed does not count. A note already in flight is added to the total when resuming from the URL without buying time twice; transient animations are not replayed. Older links retain their totals and settings and start a fresh prepaid balance. Restored audio still needs a click to start.

## How it works

- **Timing:** Auto burn throws a weighted-random note on startup. Its value buys time at the team's current spend rate: a €50 note buys six minutes at €500/hour, regardless of the next denomination. The next note is thrown when the balance runs out. Manual throws buy extra time, and changing the rate recalculates how long the remaining budget will last.
- **Rendering:** Three.js renders the hearth and deforming banknotes. A reduced-resolution depth pass lets the ray-marched flame volume respect the logs, notes, and burned-through holes. Each note has a randomized trajectory, a collision-aware landing, and a procedural burn front. Landing notes kick up sparks, smoke, and ash; the ash bed builds as the total rises.
- **Audio:** Web Audio synthesizes the fire bed and crackles. The output meter measures the generated audio after applying the volume setting.
- **Picture-in-Picture:** The original tab owns the session and its shareable URL. The floating window hosts the same fireplace and controls, so there is no second timer or budget.

## License and third-party notices

The original Budget Burner code and documentation are licensed under the [GNU Affero General Public License, version 3 only](./LICENSE) (`AGPL-3.0-only`). Keep the license and notices with redistributed copies.

- **Banknotes:** The embedded photographs are the European Central Bank's [72 dpi specimen images](https://www.ecb.europa.eu/euro/banknotes/images/html/index.en.html): Europa-series notes from €5 to €200, plus the first-series €500. Both sides retain the ECB specimen markings. These images are not relicensed under the AGPL; the ECB's reproduction rules apply.
- **Three.js:** The separately loaded [Three.js 0.169.0](https://github.com/mrdoob/three.js/blob/r169/LICENSE) library is under the MIT license.
- **Branding:** The software license does not grant permission to imply that a fork is the official Budget Burner project or that its maintainers endorse it. You may identify Budget Burner as the source of a fork.
