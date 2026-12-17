# Dice Recon — Physical Dice Recognition for Foundry VTT & Discord

Roll real physical polyhedral dice (`d4`, `d6`, `d8`, `d10`, `d12`, `d20`, `d100`) in front of your webcam or phone camera and automatically send settled results into **Foundry VTT** and **Discord** — running 100% locally on your computer.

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

1. Select your webcam or phone camera from the top dropdown (use **Settings `⚙️` → 1920 × 1080** for best `d20` 2-digit readability).
2. **Keep camera tilt at 20° or less from straight overhead** for best accuracy (steep angles cause side faces on `d20` and `d10` dice to point more directly at the lens than the top face) and avoid direct overhead glare on glossy dice.
3. Click **📐 Draw ROI** (box or polygon) around your dice tray.
4. If your webcam is mounted on a monitor and shakes slightly, enable **Stabilize Camera**.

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
   - Optional cutout photos are strictly clamped inside your tray ROI so nothing outside the tray is ever shared.

---

## Privacy & Security
- Runs **100% locally** on `127.0.0.1:8765` (loopback only — never exposed to your local Wi-Fi).
- Foundry VTT connections require your per-install local pairing token.
- User settings (camera, ROI, Discord webhooks) are stored locally in your OS application data directory.

---

## Use of AI
- This software has been created partially using Gemini.

## Using Your Phone as a Webcam
1. **Android:**
   - For Windows 11 and Android 10+, this runs natively via Phone Link: https://support.microsoft.com/en-us/windows/apps/phonelink/use-your-mobile-device-s-camera
   - For other combinations of versions (and iPhone), Iriun Webcam works well: https://iriun.net (Camo or DroidCam may also work).
2. **macOS:**
   - With an iPhone, Continuity Camera works natively as a webcam.
   - For Android, Iriun Webcam works cleanly.

---

## License
- **Dice Recon Desktop App & Models** (`DiceRecon.app`, `DiceRecon.exe`, Linux binary): **All Rights Reserved — Freeware** ([LICENSE](LICENSE)). Free to use for personal games, monetized streams/videos, and paid GMing. Reselling, repackaging, bundling into other products/services, mirroring, or extracting models without written permission is prohibited.
- **Foundry VTT Companion Module** (`dice-recon/`): **MIT License** ([dice-recon/LICENSE](dice-recon/LICENSE)).
- **Third-Party Runtime Libraries**: See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
