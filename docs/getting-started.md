> [← Back to README](../README.md) · **Getting Started** · [Camera & Lighting](camera-and-lighting.md) · [Phone Camera](phone-camera.md) · [Settings & Configuration](settings-and-configuration.md) · [Foundry VTT Module](foundry-module.md) · [Discord & Dashboard Tools](discord-and-tools.md) · [Troubleshooting](troubleshooting.md) · [AI Use](ai-use.md)

# Getting Started

Dice Recon has two parts that work together locally on your computer:

1. **Dice Recon Desktop App** — runs the local camera vision pipeline and dashboard at `http://localhost:8765`.
2. **Dice Recon Foundry VTT Module** — connects to the local app over WebSocket so physical rolls fulfill Foundry rolls and post to chat. *(Optional if you only use Discord webhooks.)*

Everything runs **100% locally** on `127.0.0.1:8765` (loopback only) — your webcam stream never leaves your computer, and only dice cutouts are ever posted anywhere.

---

## 1. Install & Run the Desktop App

Download the latest release for your platform from **[Releases](https://github.com/trout-k/dice-recon/releases/latest)**:

| Platform | Archive | First-Launch Notes |
| :--- | :--- | :--- |
| **macOS (Apple Silicon)** | `DiceRecon-<version>-macOS-arm64.zip` | Unzip and move `DiceRecon.app` to Applications. On first launch, **right-click → Open** (or allow in *System Settings → Privacy & Security*) if Gatekeeper prompts, and grant Camera permission when asked. |
| **Windows (x64)** | `DiceRecon-<version>-Windows-x64.zip` | Unzip to a folder and run `DiceRecon.exe`. If Windows SmartScreen appears, click **More info → Run anyway**. |
| **Linux (x64)** | `DiceRecon-<version>-Linux-x64.tar.gz` | Extract with `tar -xzf DiceRecon-<version>-Linux-x64.tar.gz` and run `./DiceRecon/DiceRecon`. |

When launched, your default browser opens the live dashboard at **http://localhost:8765**.

### Where Your Settings Live
Settings (camera choice, resolution, tray ROI, motion tuning, Discord webhooks, and your local Foundry pairing token) are stored outside the app bundle so they survive upgrades:
- **macOS:** `~/Library/Application Support/Dice Recon/service_config.json`
- **Windows:** `%APPDATA%\Dice Recon\service_config.json`
- **Linux:** `~/.config/dice-recon/service_config.json`

### Shutting Down Cleanly
Click **⏻ Quit** in the top-right corner of the dashboard to stop the camera and shut down the background server completely.

---

## 2. Install the Foundry VTT Module

Compatible with **Foundry VTT v11 – v14**.

1. In Foundry VTT's setup screen, go to **Add-on Modules → Install Module**.
2. Paste the manifest URL into **Manifest URL** and click **Install**:
   ```text
   https://raw.githubusercontent.com/trout-k/dice-recon/main/dice-recon/module.json
   ```
3. Launch your world, open **Game Settings → Manage Modules**, enable **Dice Recon (Physical Tray Scanner)**, and save.

Future module updates appear automatically in Foundry's built-in **Check for Updates** dialog.

---

## 3. Pair Foundry VTT with Your Local App

Each Dice Recon installation generates a random local authentication token so other sites or browser tabs cannot talk to your scanner without permission.

1. In the Dice Recon dashboard (`http://localhost:8765`), find the **FOUNDRY VTT INTEGRATION** panel on the right and click **Copy** next to the **WebSocket Server** URL (`ws://localhost:8765/ws?token=...`).
2. In **Foundry VTT → Configure Settings → Module Settings → Dice Recon**, paste the full URL (including `?token=...`) into **Dice Recon WebSocket URL** and save.
3. If you are a **player** (not the GM), ask the GM to tick your name under **Configure Settings → Module Settings → Dice Recon → Configure Active Users → Select Users with Physical Tray**. *(By default, only the GM is active until configured.)*
4. A green **`Dice Tray: Connected`** pill appears at the bottom of the Foundry chat sidebar, and the dashboard header updates to **`FOUNDRY VTT: 1 CONNECTED`**.

---

## 4. Try It Without a Camera (Optional)

Want to verify Foundry VTT or Discord integration before mounting your webcam?

1. In the Dice Recon dashboard, click **🧪 Test Rolls** in the camera toolbar (or start the app from a terminal with `--test-images`).
2. Trigger a roll in Foundry (e.g., from a character sheet or by pressing **`R`**) — or test standalone posting.
3. Click **🎲 Roll 2d20**, **🎲 Roll 4d6**, or **🎲 Roll 1d100 + 1d10** in the Test Rolls bar to run synthetic dice images through the full AI pipeline and broadcast the roll (including transparent stitched WebP snapshots) into Foundry and Discord.
4. When finished, pick your physical webcam again from the camera dropdown — your saved physical tray ROI is restored automatically.

---

## Supported Dice Types

At the moment, only numeral dice are supported. Proprietary dice like those used in many Fantasy Flight games or in the Fate system won't be recognised by `dice-recon`. You can still play these games on Foundry, but will have to roll regular dice, and Foundry maps these to the adequate formatting internally.

Dice with special symbols in the 1/20 face, for example, won't work either (I'm looking at you, Pirate Borg box dice). The only exception to this rule are pip-face d6s, which are compatible with the `dice-recon` dice reader.

Currently, `dice-recon` only works with pyramidal d4s, as these are the most common. If there is enough demand for them, bullet and teardrop style d4s can be added to the engine.

For d2 dice, you can roll any dice and `dice-recon` will use an odd/even rule.


---

Next: [Camera & Lighting Setup →](camera-and-lighting.md)
