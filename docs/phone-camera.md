> [← Back to README](../README.md) · [Getting Started](getting-started.md) · [Camera & Lighting](camera-and-lighting.md) · **Phone Camera** · [Settings & Configuration](settings-and-configuration.md) · [Foundry VTT Module](foundry-module.md) · [Discord & Dashboard Tools](discord-and-tools.md) · [Troubleshooting](troubleshooting.md) · [AI Use](ai-use.md)

# Using Your Phone as a Camera

The camera on most phones often beats webcams in sharpness, resolution and low-light clarity. Place your phone at least 20 cm over the dice tray. Shorter distances may work, but the combination of the apparent size of the tray and the optical distortion on the edges of the field-of-view of the camera may lead to mis-reading of high-count dice, like d20s.

## Built-in Phone Camera over Local Wi-Fi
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

**Local-only privacy:** The phone server is off by default, binds strictly to your chosen LAN IP, locks to the **first phone** that connects (click **🔑 New QR** in the modal to rotate the token and switch phones), and automatically closes the LAN port when you click **⏹ Stop**, switch back to a USB webcam, quit the app, or leave it idle for 10 minutes. Even so, there is always a small risk that a malicious actor could impersonate/intercept your devices, so please do not use this on unsafe networks, like public hotspots or conventions.

## USB / Virtual-Webcam Alternatives
Dice-recon is also compatible with app based or native phone-as-webcam tools:
- **macOS + iPhone:** **Continuity Camera** works natively with zero extra software — just select your iPhone in the Dice Recon camera dropdown.
- **Windows 11 + Android 10+:** **Phone Link** exposes your Android camera natively as a Windows webcam ([Microsoft guide](https://support.microsoft.com/en-us/windows/apps/phonelink/use-your-mobile-device-s-camera)).
- **Cross-platform (Android on macOS, iPhone on Windows, older OS versions):** **[Iriun Webcam](https://iriun.net)** works cleanly (Camo and DroidCam are also good alternatives).

### A note on speed
While the native phone camera link is much easier, does not require an app and should work on any OS/Phone combination, the frame rate is slower. On a modern-ish computer, dice-recon should work at around 30 FPS, while by using the native phone camera link this drops to 10-15 FPS. Therefore there is quite small, but noticeable, sub-second lag using this configuration.

---

Next: [Settings & Configuration →](settings-and-configuration.md)
