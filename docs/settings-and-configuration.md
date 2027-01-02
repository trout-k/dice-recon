> [← Back to README](../README.md) · [Getting Started](getting-started.md) · [Camera & Lighting](camera-and-lighting.md) · [Phone Camera](phone-camera.md) · **Settings & Configuration** · [Foundry VTT Module](foundry-module.md) · [Discord & Dashboard Tools](discord-and-tools.md) · [Troubleshooting](troubleshooting.md) · [AI Use](ai-use.md)

# Settings and Configuration

## Main window
### Top window options
| Control | What It Does |
| :--- | :--- |
| **📷  Select Camera** | Choose from all available cameras in the system. If the list is empty, hit the refresh button. |
| **📱 Phone Camera** | Use dice-recon own phone cam app (see **[Using Your Phone as a Camera](phone-camera.md)**). |
| **🧪 Test Rolls** | Use pre-loaded dice images for testing. |
| **⚙ Settings** | Brings up the Settings window. |


### Controls Bar
| Control | What It Does |
| :--- | :--- |
| **📐 Box ROI / ⬡ Polygon ROI / 🔄 Reset ROI** | Define or clear the active dice tray region. |
| **⚡ Scan Now** | Immediately evaluate the current tray frame and broadcast the result (even while dormant). |
| **📸 Save Snapshot** *(shortcut: `S`)* | Saves a clean raw frame + pre-labeled JSON annotation locally (useful for collecting training samples). |
| **🎯 Monitor Tray / Stop Monitoring** | Activates/deactivates continuous roll detection. |
| **`d8 → d4`** | Maps rolled `d8` faces onto `d4` values (`1–2 → 1`, `3–4 → 2`, `5–6 → 3`, `7–8 → 4`). Handy if you prefer rolling `d8`s instead of pyramid `d4`s. |
| **`Post to Discord`** | Quick on/off toggle for posting settled rolls to your configured Discord webhook(s). |
| **`Stabilize Camera`** | Enables ROI-only frame alignment to cancel small monitor wobble or desk bumps before motion detection. |
| **`Show HUD Overlay`** | Toggles live bounding boxes, top-face polygons, and roll labels on the dashboard video stream. |

### Drawing Your Tray ROI (Box or Polygon)

By default, `dice-recon` scans the whole field-of-view of the camera for dice. It is good to restrict this to only the surface where you roll dice, as it will make `dice-recon` faster while also keeping the rest of your desk private. Some phone cameras have quite wide angles! By default, only the dice themselves, and a small area of a few pixels around them are sent to Discord or your VTT of choice, but it is better if you keep any sensitive material out of the field-of-view of the camera. Don't roll your dice over your credit card, or your government ID.

In order to select the region-of-interest (ROI) that `dice-recon` is going to patrol, you:

1. Click **📐 Box ROI** to click-and-drag a rectangle, **or** **⬡ Polygon ROI** to click around the exact corners of hexagonal, octagonal, or perspective-angled trays (click near the first point or press `Enter` to close; `Esc` to cancel).
2. Click **🔄 Reset ROI** if you want to clear it and redraw.

## Roll History
In this panel you can review the last few recorded rolls. If you want to report a misread (it always helps us get better models), `dice-recon` will show you the image that will be sent to our server. No personal information, beyond whether you use the macOS/Windows/Linux app, will be stored (not even your IP).

## ⚙️ Settings

| Setting | Default | What It Controls |
| :--- | :--- | :--- |
| **Video Camera Device** | -- | Camera used for dice detection. |
| **Capture Resolution** | `1280 × 720` | Recommended: `1920 × 1080` for sharpest 2-digit numerals. |
| **Pixel Brightness Threshold** | `25` | Minimum change in intensity in a pixel for it to be considered to have changed. Lower values increase sensitivity, higher values will reduce the effects of light flickering. |
| **Minimum Area Change** | `0.20%` | Percentage of ROI pixels that must change to enter `ROLLING` state (`0.20%` = `0.0020`). Raise to avoid small tray vibrations falsely triggering a detection. |
| **Minimum Stable Frames** | `10` | Consecutive still frames required after motion stops before reading the dice. Lower (`6–8`) for snappier reads; raise (`12–16`) if dice wobble before settling. |
| **Display HUD, Stabilize and Use d8** | -- | These are the same as in the main window. |
| **Ask where to save snapshots** | `yes` | Ask to save each snapshot or store them all in the same folder. |
| **Default Snapshot Folder** | OS dependent | You can save snapshots of the camera FOV to this folder. These could be useful for debugging, for example. |
| **Post Roll Results to Discord Channels** | `No` | Same as in the main window. |
| **Webhook Channels** | -- | List of available webhooks for Discord. See [Discord & Dashboard Tools](discord-and-tools.md). |
| **Cached Roll Captures on Disk** | `5` | How many rolls are stored on disk. |

---

Next: [Foundry VTT Module Guide →](foundry-module.md)
