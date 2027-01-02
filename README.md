# Dice Recon — Physical Dice Recognition for Foundry VTT & Discord

[![Support me on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/troutk)

Roll real physical polyhedral dice (`d4`, `d6`, `d8`, `d10`, `d12`, `d20`, `d100`) in front of your webcam or phone camera and automatically send settled results — complete with **transparent stitched WebP roll snapshots** — into **Foundry VTT** and **Discord**, running 100% locally on your computer.

## Documentation

| Guide | What's Inside |
| :--- | :--- |
| **[Getting Started](docs/getting-started.md)** | Installing the desktop app & Foundry module (v11–v14), pairing tokens, camera-free test rolls, supported dice |
| **[Camera & Lighting](docs/camera-and-lighting.md)** | `≤20°` overhead angle tip, avoiding specular glare, framing & tray surfaces |
| **[Phone Camera](docs/phone-camera.md)** | Built-in local Wi-Fi QR phone camera, controls, privacy, and USB/virtual-webcam alternatives |
| **[Settings & Configuration](docs/settings-and-configuration.md)** | Main window controls, Box/Polygon ROI, roll history, motion tuning, and desktop settings reference |
| **[Foundry VTT Module](docs/foundry-module.md)** | Direct roll interception, sequential multi-throw rolls, pre-roll buffer, transparent chat snapshots, GM user config, full settings reference |
| **[Discord & Dashboard Tools](docs/discord-and-tools.md)** | Multi-channel Discord webhooks, stitched WebP cutouts, `🧪 Test Rolls`, `🐞 Report Misread`, local snapshots |
| **[Troubleshooting & FAQ](docs/troubleshooting.md)** | Offline pill fixes, player activation, camera permissions, glare/tilt tips, config reset |
| **[AI Use Disclosure](docs/ai-use.md)** | Transparency note on how AI was used in building Dice Recon |

---

## 1. Download the Companion App

Download the latest release for your OS from the **[Releases](https://github.com/trout-k/dice-recon/releases/latest)** page:

| Platform | Download | How to Run |
| :--- | :--- | :--- |
| **macOS (Apple Silicon)** | `DiceRecon-<version>-macOS-arm64.zip` | Unzip and open `DiceRecon.app` *(first launch: right-click → **Open** if macOS Gatekeeper prompts)* |
| **Windows (x64)** | `DiceRecon-<version>-Windows-x64.zip` | Unzip and double-click `DiceRecon.exe` *(first launch: **More info → Run anyway** if SmartScreen prompts)* |
| **Linux (x64)** | `DiceRecon-<version>-Linux-x64.tar.gz` | Extract (`tar -xzf DiceRecon-<version>-Linux-x64.tar.gz`) and run `./DiceRecon/DiceRecon` |

Once running, the dashboard opens automatically at **http://localhost:8765**.

---

## 2. Quick Camera Setup

1. Select your webcam from the top dropdown (use **Settings `⚙️` → 1920 × 1080** for best `d20` 2-digit readability) — **or** click **📱 Phone Camera** to connect your iPhone or Android camera directly over local Wi-Fi via QR code (no third-party phone app required).
2. **Keep camera tilt at 20° or less from straight overhead** for best accuracy (steep angles cause side faces on `d20` and `d10` dice to point more directly at the lens than the top face) and avoid direct overhead glare on glossy dice.
3. Click **📐 Box ROI** or **⬡ Polygon ROI** around your dice tray.
4. If your webcam is mounted on an unstable surface, enable **Stabilize Camera**.
5. If you want to simply test the Discord/Foundry integration, click **🧪 Test Rolls** in the dashboard toolbar to use synthetic pre-loaded images.

---

## 3. Connect Foundry VTT

### Install the Module (1-Click Manifest URL)
1. In **Foundry VTT**, open **Add-on Modules → Install Module**.
2. Paste this Manifest URL and click **Install**:
   ```text
   https://raw.githubusercontent.com/trout-k/dice-recon/main/dice-recon/module.json
   ```
3. Enable **Dice Recon (Physical Tray Scanner)** inside your world's **Manage Modules**.

### Pair with Your Local App
1. In the Dice Recon dashboard (`http://localhost:8765`), click **Copy** next to the **WebSocket Server** URL (`ws://localhost:8765/ws?token=...`).
2. In **Foundry VTT → Configure Settings → Module Settings → Dice Recon**, paste that URL into **Dice Recon WebSocket URL** and save.
3. A green **`Dice Tray: Connected`** pill will appear at the bottom of your chat log.

---

## 4. Connect Discord (Optional)

1. In Discord: **Channel Settings → Integrations → Webhooks → New Webhook → Copy Webhook URL**.
2. In the Dice Recon dashboard, open **Settings (`⚙️`) → DISCORD WEBHOOKS**.
3. Click **`+ Add Webhook`** to add one or more channels, click **🧪 Test**, enable posting, and click **Save & Apply**.
   - Optional transparent stitched WebP cutout photos are strictly clamped inside your tray ROI so nothing outside the tray is ever shared.

---

## Privacy & Security
- Main dashboard and Foundry WebSocket run **100% locally** on `127.0.0.1:8765` (loopback only — never exposed to your local Wi-Fi).
- The optional **📱 Phone Camera** mode opens an encrypted local HTTPS port (`8766`) bound strictly to your chosen LAN IP only while active, authenticated with a fresh per-session 128-bit token, locked to the first phone that connects, and auto-closed when stopped, switched to a USB camera, or idle for 10 minutes. No video ever leaves your local Wi-Fi.
- Foundry VTT connections require your per-install local pairing token.
- User settings (camera, ROI, Discord webhooks) are stored locally in your OS application data directory.

---

## Use of AI
- This software has been created using Gemini. See **[AI Use](docs/ai-use.md)**.

## Using Your Phone as a Camera
See the full **[Phone Camera Guide](docs/phone-camera.md)** for setup tips, controls, and frame-rate notes.

1. **Built-in Phone Camera (Recommended — No Third-Party App Needed):**
   - Click **📱 Phone Camera** in the Dice Recon dashboard toolbar and scan the QR code with your iPhone or Android camera on the same Wi-Fi network.
   - Accept the one-time local self-signed HTTPS prompt (*Safari: Show Details → Visit this website* / *Chrome: Advanced → Proceed*) and grant camera permission.
   - Includes `720p`/`1080p` switching, rear lens selector, **🔄 Rotate**, **⚡ Scan Now**, **🔦 Light** / **🔍 Zoom** (when supported), and **🌙 Dim Screen** battery saver.
2. **Optional USB / Virtual-Webcam Alternatives:**
   - **macOS + iPhone:** Continuity Camera works natively as a webcam.
   - **Windows 11 + Android 10+:** Phone Link works natively ([Microsoft guide](https://support.microsoft.com/en-us/windows/apps/phonelink/use-your-mobile-device-s-camera)).
   - **Cross-platform:** [Iriun Webcam](https://iriun.net) (or Camo / DroidCam) also works cleanly.

---

## Feedback, Bugs & Feature Requests
- **Bugs & Feature Requests:** Open an issue on **[GitHub Issues](https://github.com/trout-k/dice-recon/issues/new/choose)**.
- **Questions & Setup Help:** Check the **[Troubleshooting Guide](docs/troubleshooting.md)** or start a thread in **[GitHub Discussions](https://github.com/trout-k/dice-recon/discussions)**.
- **Misread Dice:** Use the in-app **🐞 Report Misread** button in the Roll History panel — it previews the cropped tray image and sends only the cutout + correction with zero personal info.
- **Support Development:** Dice Recon is completely free. If it saves you time at the table and you'd like to help cover development & training costs, you can **[Support me on Ko-fi](https://ko-fi.com/troutk)**.

---

## License
- **Dice Recon Desktop App & Models** (`DiceRecon.app`, `DiceRecon.exe`, Linux binary): **All Rights Reserved — Freeware** ([LICENSE](LICENSE)). Free to use for personal games, monetized streams/videos, and paid GMing. Reselling, repackaging, bundling into other products/services, mirroring, or extracting models without written permission is prohibited.
- **Foundry VTT Companion Module** (`dice-recon/`): **MIT License** ([dice-recon/LICENSE](dice-recon/LICENSE)).
- **Third-Party Runtime Libraries**: See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
