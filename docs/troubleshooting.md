> [← Back to README](../README.md) · [Getting Started](getting-started.md) · [Camera & Lighting](camera-and-lighting.md) · [Phone Camera](phone-camera.md) · [Settings & Configuration](settings-and-configuration.md) · [Foundry VTT Module](foundry-module.md) · [Discord & Dashboard Tools](discord-and-tools.md) · **Troubleshooting** · [AI Use](ai-use.md)

# Troubleshooting & FAQ

---

## App won't start
On Mac computers, the first time you launch `dice-recon`, you will see a dialog that says "Apple could not verify DiceRecon is free of malware that may harm your Mac or compromise your privacy." In order to be able to run the app, you need to launch **System Settings**, go to **Privacy & Security**, and scroll down until you see an entry that reads `"DiceRecon" was blocked to protect your Mac`. Click the **Open Anyway** button.

---

## Foundry VTT Connection Issues

### The chat pill says `Dice Tray: Offline`
1. Confirm the Dice Recon desktop app is running (`http://localhost:8765` loads in your browser).
2. Re-copy the **WebSocket Server** URL from the dashboard (**Copy** button — make sure the `?token=...` query parameter is included) and paste it into **Module Settings → Dice Recon → Dice Recon WebSocket URL**.
3. **Using Foundry over `https://`?** Some browsers block insecure `ws://localhost` connections from an `https://` page (most notably Safari; Chrome/Edge/Firefox allow `ws://localhost` as a secure loopback exception). If your browser blocks it, try Chrome, Edge, Firefox, or the Foundry Electron desktop client.

### Dice Recon doesn't appear or prompt for a player
- By default, only the **GM** is enabled until the GM selects active users.
- Have the GM open **Configure Settings → Module Settings → Dice Recon → Configure Active Users** and check that player's name.
- Also confirm the player has **Enable Dice Recon on this Device** checked in their own client settings, and that **Intercept Direct Sheet Rolls** is checked.

### Chat snapshots aren't showing (or look small/clipped)
1. Check **Module Settings → Dice Recon → Dice Roll Snapshot in Chat** is set to **Compact Thumbnail** or **Expanded Image in Chat** (not **Off**).
2. After updating the Foundry module, do a hard browser refresh (`Ctrl+Shift+R` / `Cmd+Shift+R`) so Foundry reloads the updated `dice-recon.css`.
3. Make sure your desktop app is **v1.2.0+** (older desktop builds do not send transparent stitched WebP snapshots).

---

## Camera & Detection Issues

### No camera appears in the dropdown (or stream stays black)
- **macOS:** Check *System Settings → Privacy & Security → Camera* and ensure **DiceRecon** (or your terminal if running from source) is allowed. Click **🔄** next to the camera dropdown to re-scan.
- **Windows:** Check *Settings → Privacy & security → Camera* and ensure desktop apps are allowed to access the camera. Close Zoom/Discord/OBS if another app has exclusive lock on the webcam.
- **Phone webcams (Phone Link / Iriun):** Start the companion app first, then click **🔄** in Dice Recon to refresh the camera list.

### Built-in Phone Camera (Wi-Fi QR) won't connect or shows a browser warning
*(See also **[Using Your Phone as a Camera](phone-camera.md)** for full setup steps.)*
- **"Your connection is not private" / certificate warning:** This is expected the first time because Dice Recon generates a local self-signed HTTPS certificate completely offline (mobile browsers require HTTPS for camera access). Tap **Show Details → Visit this website** (iPhone Safari) or **Advanced → Proceed** (Android Chrome). Your browser remembers this exception on the same Wi-Fi IP.
- **Phone can't reach the page (times out):**
  1. Confirm both devices are on the **same Wi-Fi network** (not guest Wi-Fi / client-isolated network).
  2. If your computer uses a VPN, Docker, or virtual network adapter, open **📱 Phone Camera** and pick your home Wi-Fi IP (typically `192.168.x.x`) from the **Network Interface (LAN IP)** dropdown.
  3. On Windows, make sure **Windows Defender Firewall** allows Dice Recon on **Private networks**.
- **"Another phone is already paired" (`403`):** For security, each Phone Camera session locks to the first phone that streams. Click **🔑 New QR** in the desktop Phone Camera modal to generate a fresh token and pair a different phone.
- **Server stopped by itself:** The LAN phone server automatically closes after **10 minutes** with no phone frames (or when you switch to a USB webcam). Click **📱 Phone Camera** again to restart it.

### Dice aren't being detected when rolled
- Check the status badge in the top-left of the dashboard:
  - **`STATUS: DORMANT`** means Foundry hasn't requested a roll yet and continuous monitoring is off. Either trigger a roll in Foundry, click **🎯 Monitor Tray** in the dashboard controls bar, or switch **Detector Evaluation Mode** to **Continuous** in Foundry VTT Module Settings.
- Confirm your **Box/Polygon ROI** actually covers where the dice landed (click **🔄 Reset ROI** and redraw if the camera moved).

### Phantom rolls trigger when nothing is moving
- **Monitor/desk shake:** Enable **Stabilize Camera** in the dashboard controls bar.
- **Noisy low-light webcam or LED flicker:** Open **Settings (`⚙️`)** (see **[Settings & Configuration](settings-and-configuration.md)**) and slightly raise **Pixel Brightness Threshold** (e.g., `25 → 35`) or **Minimum Area Change** (`0.20% → 0.40%`).

---

## Recognition Accuracy Tips

### `d20` occasionally reads an adjacent side face
- Check your camera mount angle — keep it within **`20°` of straight overhead**. At steeper angles (`30°+`), the side facet facing the camera looks nearly identical in size to the true top face.
- Switch to **`1920 × 1080`** in **Settings (`⚙️`)** so 2-digit numbers (`12`–`20`) have crisp stroke separation.

### Glossy `d10` / `d8` faces wash out or misread
- Look at the live dashboard preview — if the top face is glowing solid white, an overhead lamp is reflecting straight into the camera lens. Move or angle the light source off to the side (`30°–45°`) to remove the specular reflection.

### Pyramid `d4` is hard to read in dim light
- Make sure the whole `d4` silhouette sits cleanly inside your ROI (don't clip corners).
- Alternatively, toggle **`d8 → d4`** in the controls bar and roll any `d8` as a `d4` (`1–2 → 1`, `3–4 → 2`, `5–6 → 3`, `7–8 → 4`).

### A specific die still misreads
- Click **🐞 Report Misread** in the dashboard to preview the cropped cutout and send the correction — real-world edge cases directly improve future model releases.

---

## Resetting Configuration

If you ever want a clean slate for the desktop app, quit Dice Recon (**⏻ Quit**) and delete `service_config.json`:
- **macOS:** `~/Library/Application Support/Dice Recon/service_config.json`
- **Windows:** `%APPDATA%\Dice Recon\service_config.json`
- **Linux:** `~/.config/dice-recon/service_config.json`

On the next launch, Dice Recon generates a fresh config and pairing token (remember to paste the new WebSocket URL into Foundry VTT).

---

## Still Stuck or Found a Bug?
- **App, Foundry, or Phone Camera bug / feature idea:** Submit it via **[GitHub Issues](https://github.com/trout-k/dice-recon/issues/new/choose)**.
- **General setup question:** Ask in **[GitHub Discussions](https://github.com/trout-k/dice-recon/discussions)**.
- **Misread die:** Click **🐞 Report Misread** inside the Roll History panel in the desktop app.

---

Next: [AI Use Disclosure →](ai-use.md)

