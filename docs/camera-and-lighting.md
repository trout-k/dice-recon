> [← Back to README](../README.md) · [Getting Started](getting-started.md) · **Camera & Lighting** · [Phone Camera](phone-camera.md) · [Settings & Configuration](settings-and-configuration.md) · [Foundry VTT Module](foundry-module.md) · [Discord & Dashboard Tools](discord-and-tools.md) · [Troubleshooting](troubleshooting.md) · [AI Use](ai-use.md)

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

Next: [Using Your Phone as a Camera →](phone-camera.md)
