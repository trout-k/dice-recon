> [← Back to README](../README.md) · [Getting Started](getting-started.md) · **Camera & Lighting** · [Foundry VTT Module](foundry-module.md) · [Discord & Dashboard Tools](discord-and-tools.md) · [Troubleshooting](troubleshooting.md)

# Camera, Lighting & Tray Setup

Misreads come sometimes from camera angle or light glare. Spending two minutes setting up your camera and tray can make a huge difference.

---

## 1. Camera Angle: Stay Within 20° of Overhead

- **Keep the camera within `0°–20°` of straight down over your tray.**
- Why it matters: adjacent triangular facets on a `d20` are only `41.8°` apart. Once the camera tilts beyond ~25°, it becomes hard for `dice-recon` to tell which face is "up".
- Try to aim for your camera to be as zenithal as possible: that is, vertical above the tray, pointing straight down.
- If your camera sits on the same surface as you play, typing or nudging the table during a game can potentially shift or tilt the field-of-view of the camera. In this case, you can activate the "Stabilize Camera" option. `dice-recon` will compare frames and make sure that your tray stays in the same position within the field-of-view.

---

## 2. Resolution & Framing

- Open **Settings (`⚙️`)** in the dashboard and select **`1920 × 1080`** if your camera supports it (default is `1280 × 720`).
- Frame the tray so individual `d20` dice are at least **~60–100 px wide** on screen. If the camera is very far away and dice are tiny (`<40 px`), two-digit numbers (`13`, `16`, `18`, `19`) become much more difficult to distinguish.
- Use a **solid, plain, matte tray surface**. Reflective surfaces can trick `dice-recon` as they make the edges of the die towards its own reflection really hard to define.
- For the same reason, try to avoid using dice that are the same colour as the surface of your tray.

---

## 3. Lighting & Specular Glare

- **A diffuse light source at a slight angle is the best.** But don't fret too much, most lighting is OK.
- Glossy resin dice or those made of very reflective materials (onyx dice I'm looking at you) can act like tiny mirrors under a direct overhead lamp, resulting in over-exposed faces with no detail. Tilting the light so that the reflection does not enter your camera avoids this, or covering the light with a semi-transparent material (a good ol' sheet of paper does the trick).
- If there are still problems with glare, you can try to:
  - Angle your desk lamp `30°–45°` or bounce the light off a wall.
  - Lower your webcam's auto-exposure slightly if your OS/camera app allows it.

---

## 4. Drawing Your Tray ROI (Box or Polygon)

By default, `dice-recon` scans the whole field-of-view of the camera for dice. It is good to restrict this to only the surface where you roll dice, as it will make `dice-recon` faster while also keeping the rest of your desk private. Some phone cameras have quite wide angles! By default, only the dice themselves, and a small area of a few pixels around them are sent to Discord or your VTT of choice, but it is better if you keep any sensitive material out of the field-of-view of the camera. Don't roll your dice over your credit card, or your government ID.

In order to select the region-of-interest (ROI) that `dice-recon` is going to patrol, you:

1. Click **📐 Box ROI** to click-and-drag a rectangle, **or** **⬡ Polygon ROI** to click around the exact corners of hexagonal, octagonal, or perspective-angled trays (click near the first point or press `Enter` to close; `Esc` to cancel).
2. Click **🔄 Reset ROI** if you want to clear it and redraw.

If you want to report a misread (it always helps us get better models), `dice-recon` will show you the image that will be sent to our server. No personal information, beyond whether you use the macOS/Windows/Linux app, will be stored (not even your IP).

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

## 6. Using Your Phone as a Camera

A spare phone on a stand or gooseneck mount often beats a built-in laptop webcam in sharpness and low-light clarity.

### Built-in Phone Camera over Local Wi-Fi *(Recommended — No Phone App Needed)*
Dice Recon includes a built-in local HTTPS phone camera bridge that works directly in iOS Safari and Android Chrome:

1. Make sure your computer and phone are on the **same Wi-Fi network**.
2. Click **📱 Phone Camera** in the Dice Recon dashboard toolbar to display a pairing **QR code**.
   - *(If your PC runs a VPN or virtual adapter, use the **Network Interface (LAN IP)** dropdown in the modal to pick your home Wi-Fi address — Dice Recon automatically prioritizes `192.168.x.x` addresses.)*
   - *(On Windows, if a firewall prompt appears, allow access on **Private networks only**.)*
3. Scan the QR code with your phone's camera and accept the one-time self-signed certificate prompt:
   - **iPhone (Safari):** tap **Show Details → Visit this website**.
   - **Android (Chrome):** tap **Advanced → Proceed**.
4. Grant camera permission — your phone immediately streams into Dice Recon.

**Phone page controls:**
- **Lens & Resolution:** Switch between `720p HD` / `1080p FHD` and pick the exact 1× main rear lens if your phone exposes multiple lenses.
- **🔄 Rotate:** Rotate the feed in `90°` increments (available on both the phone and the desktop modal) — ideal when placing the phone upright in a portrait stand.
- **⚡ Scan Now:** Trigger an immediate tray scan from your phone.
- **🔦 Light & 🔍 Zoom:** Shown automatically when your phone browser exposes flashlight or optical/digital zoom controls.
- **🌙 Dim Screen (Save Battery):** Keeps the camera awake via Wake Lock while darkening the screen for long OLED sessions (tap anywhere to wake).

**Local-only privacy:** The phone server is off by default, binds strictly to your chosen LAN IP, locks to the **first phone** that connects (click **🔑 New QR** in the modal to rotate the token and switch phones), and automatically closes the LAN port when you click **⏹ Stop**, switch back to a USB webcam, quit the app, or leave it idle for 10 minutes.

### Optional USB / Virtual-Webcam Alternatives
Prefer a wired USB connection or system-wide virtual webcam?
- **macOS + iPhone:** **Continuity Camera** works natively with zero extra software — just select your iPhone in the Dice Recon camera dropdown.
- **Windows 11 + Android 10+:** **Phone Link** exposes your Android camera natively as a Windows webcam ([Microsoft guide](https://support.microsoft.com/en-us/windows/apps/phonelink/use-your-mobile-device-s-camera)).
- **Cross-platform (Android on macOS, iPhone on Windows, older OS versions):** **[Iriun Webcam](https://iriun.net)** works cleanly (Camo and DroidCam are also good alternatives).

---

Next: [Foundry VTT Module Guide →](foundry-module.md)
