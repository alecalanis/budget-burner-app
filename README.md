# Budget burner

A virtual fireplace that burns euro notes at your team's hourly spend rate. It’s a visual timer, not a financial ledger.

## Run locally

Open [budget-burner.html](./budget-burner.html) in a browser with WebGL 2. There’s no build step, package installation, or server. The page loads pinned Three.js 0.169.0 from a CDN, so it needs an internet connection to render the fireplace. The budget controls still work if 3D rendering is unavailable.

- **Top right:** Set the number of people (1–50) and the hourly rate per person. The default is five people at €100 per hour each.
- **Middle right:** Click the bill icon to throw the last selected denomination. Hover for one second or use the **⋯** button to choose another.
- **Bottom right:** Pause or resume automatic burning, or toggle fire audio. Hover over the speaker or press **↓** while it is focused to open the volume controls. Audio starts muted.
- **Status line:** See the next denomination and its countdown. The total updates when a note lands.

## How it works

- **Timing:** Auto burn chooses a weighted-random denomination, accrues spend from elapsed wall-clock time, and throws the note once its value is covered. At €500/hour, a €50 note is due in six minutes. Manual throws add to the total without changing the automatic countdown. The total resets on reload; preferences are saved locally when browser storage is available.
- **Rendering:** Three.js renders the hearth and deforming banknotes. A reduced-resolution depth pass lets the ray-marched flame volume respect the logs, notes, and burned-through holes. Each note has a randomized trajectory, a collision-aware landing, and a procedural burn front.
- **Audio:** Web Audio synthesizes the fire bed and crackles. The output meter measures the generated audio after applying the volume setting.

The embedded banknote photographs are the European Central Bank's [72 dpi specimen images](https://www.ecb.europa.eu/euro/banknotes/images/html/index.en.html): Europa-series notes from €5 to €200, plus the first-series €500. Both sides retain the ECB specimen markings.
