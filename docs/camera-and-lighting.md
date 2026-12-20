> [← Back to README](../README.md) · [Getting Started](getting-started.md) · **Camera & Lighting** · [Foundry VTT Module](foundry-module.md) · [Discord & Dashboard Tools](discord-and-tools.md) · [Troubleshooting](troubleshooting.md)

# Camera, Lighting & Tray Setup

Most misreads come from camera angle or overhead glare rather than the recognition models. Spending two minutes dialing in your camera mount and tray ROI makes a huge difference.

---

## 1. Camera Angle: Stay Within 20° of Overhead

- **Keep the camera within `0°–20°` of straight down over your tray.**
- Why it matters: adjacent triangular facets on a `d20` are only `41.8°` apart. Once the camera tilts beyond ~25°, the front-sloping side face starts looking as large and camera-facing as the true top face — especially on dark or low-contrast `d20`s.
- A cheap flexible desk arm, overhead phone clamp, or angled monitor mount positioned close to the tray gives the cleanest results.

---

## 2. Resolution & Framing

- Open **Settings (`⚙️`)** in the dashboard and select **`1920 × 1080`** if your camera supports it (default is `1280 × 720`).
- Frame the tray so individual `d20` dice are at least **~60–100 px wide** on screen. If the camera is very far away and dice are tiny (`<40 px`), two-digit numbers (`13`, `16`, `18`, `19`) lose stroke detail.
- Use a **solid, non-busy matte tray surface** (felt, neoprene, wood, or plain dark/neutral mat). Avoid loud checkered or patterned cloths right next to the dice.

---

## 3. Lighting & Specular Glare

- **Diffused / side-angled light beats a bare overhead bulb.**
- Glossy resin and acrylic `d10`, `d8`, and `d20` faces act like tiny mirrors under a direct overhead lamp — turning the whole top facet solid white (`255`) and physically clipping the numeral out of the camera sensor.
- Quick fixes if you see white blown-out reflections in the dashboard preview:
  - Angle your desk lamp `30°–45°` to the side instead of straight above the tray, or bounce it off a wall.
  - Lower your webcam's auto-exposure slightly if your OS/camera app allows it.
  - High-contrast ink (light ink on dark dice, or dark ink on light dice) always reads more reliably than translucent/glitter or low-contrast metallic finishes.

---

## 4. Drawing Your Tray ROI (Box or Polygon)

Always set an ROI around the rolling surface of your tray:

1. Click **📐 Box ROI** to click-and-drag a rectangle, **or** **⬡ Polygon ROI** to click around the exact corners of hexagonal, octagonal, or perspective-angled trays (click near the first point or press `Enter` to close; `Esc` to cancel).
2. Click **🔄 Reset ROI** if you want to clear it and redraw.

**Why setting an ROI helps:**
- **Faster & cleaner motion detection**: Hands, coffee mugs, keyboards, or pets outside the tray won't trigger false roll scans.
- **Strict privacy clamping**: Both Foundry chat snapshots and Discord cutouts are hard-clamped inside your active ROI (and masked outside your polygon ROI) so nothing on your desk outside the tray is ever captured.

---

## 5. Dashboard Controls & Settings

### Controls Bar
| Control | What It Does |
| :--- | :--- |
| **📐 Box ROI / ⬡ Polygon ROI / 🔄 Reset ROI** | Define or clear the active dice tray region. |
| **⚡ Scan Now** | Immediately evaluate the current tray frame and broadcast the result (even while dormant). |
| **📸 Save Snapshot** *(shortcut: `S`)* | Saves a clean raw frame + pre-labeled JSON annotation locally (useful for collecting training samples). |
| **🎯 Test Detection (Arm)** | Manually wakes up motion detection so you can test rolling without Foundry requesting a roll. |
| **`d8 → d4`** | Maps rolled `d8` faces onto `d4` values (`1–2 → 1`, `3–4 → 2`, `5–6 → 3`, `7–8 → 4`). Handy if you prefer rolling `d8`s instead of pyramid `d4`s. |
| **`Discord`** | Quick on/off toggle for posting settled rolls to your configured Discord webhook(s). |
| **`Stabilize Camera`** | Enables ROI-only frame alignment to cancel small monitor wobble or desk bumps before motion detection. |
| **`Show HUD Overlay`** | Toggles live bounding boxes, top-face polygons, and roll labels on the dashboard video stream. |

### Motion & Settling Parameters (`⚙️ Settings`)
If rolls trigger too slowly, too eagerly, or while dice are still wobbling, tune these in **Settings (`⚙️`)**:

| Setting | Default | What It Controls |
| :--- | :--- | :--- |
| **Camera Resolution** | `1280 × 720` | Recommended: `1920 × 1080` for sharpest 2-digit numerals. |
| **Stable Frames** | `10` | Consecutive still frames required after motion stops before reading the dice. Lower (`6–8`) for snappier reads; raise (`12–16`) if dice wobble before settling. |
| **Motion Threshold** | `25` | Per-pixel brightness change needed to count as movement. Raise (`30–40`) if noisy webcams or lighting flicker cause phantom motion. |
| **Min Motion Fraction** | `0.0020` | Fraction of ROI pixels that must change to enter `ROLLING` state (`0.0020` = 0.2%). Raise slightly if tiny tray vibrations falsely arm rolling. |
| **Evaluation Mode** | `on_demand` | `on_demand` keeps the AI dormant until Foundry requests a roll (saves CPU/battery); `continuous` monitors the tray continuously (ideal for Discord-only play or standalone rolls). |

---

## 6. Using Your Phone as a Webcam

A spare phone on a cheap gooseneck mount often beats a built-in laptop webcam in sharpness and low-light clarity:

- **macOS + iPhone:** **Continuity Camera** works natively with zero extra software — just select your iPhone in the Dice Recon camera dropdown.
- **Windows 11 + Android 10+:** **Phone Link** exposes your Android camera natively as a Windows webcam ([Microsoft guide](https://support.microsoft.com/en-us/windows/apps/phonelink/use-your-mobile-device-s-camera)).
- **Cross-platform (Android on macOS, iPhone on Windows, older OS versions):** **[Iriun Webcam](https://iriun.net)** works cleanly (Camo and DroidCam are also good alternatives).

---

Next: [Foundry VTT Module Guide →](foundry-module.md)
