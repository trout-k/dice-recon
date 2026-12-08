# Dice Recon — Foundry VTT Module

This module connects **Foundry VTT** to your physical dice rolling tray via the **Dice Recon** companion service.

Whenever dice are rolled and settle in your physical tray, the recognized dice values (e.g. `d20=17`, `d6=4`) are automatically pushed into Foundry VTT chat as evaluated rolls with dice animations and sounds!

---

## Quick Installation

### Option 1 — Install via Manifest URL (Recommended)
1. In **Foundry VTT**, go to **Add-on Modules → Install Module**.
2. Paste this Manifest URL and click **Install**:
   ```
   https://raw.githubusercontent.com/trout-k/dice-recon/main/dice-recon/module.json
   ```
3. In your world settings, go to **Manage Modules** and enable **Dice Recon (Physical Tray Scanner)**.

### Option 2 — Manual Copy
1. Copy this `dice-recon` folder into your Foundry VTT modules directory:
   - **macOS**: `~/Library/Application Support/FoundryVTT/Data/modules/dice-recon`
   - **Windows**: `%localappdata%\FoundryVTT\Data\modules\dice-recon`
   - **Linux**: `~/.local/share/FoundryVTT/Data/modules/dice-recon`
2. Restart **Foundry VTT** and enable **Dice Recon (Physical Tray Scanner)** in **Manage Modules**.

---

## How It Works

1. Start the **Dice Recon / YORO** local companion app on your computer.
2. Open the dashboard at `http://localhost:8765`:
   - Click **Draw ROI** and drag a box around your dice tray.
   - Click **Copy** next to the **WebSocket Server** URL (it includes your local pairing token: `ws://localhost:8765/ws?token=...`).
3. In **Foundry VTT → Configure Settings → Module Settings → Dice Recon**, paste that WebSocket URL and save.
4. A green **`Dice Tray: Connected`** pill appears at the bottom of the chat log — roll your dice!

---

## Module Settings (In Foundry VTT)

Under **Configure Settings ⟶ Module Settings ⟶ Dice Recon**:
- **Dice Recon WebSocket URL**: Defaults to `ws://localhost:8765/ws`. If running the camera on another PC on your local network, change `localhost` to that machine's local IP address.
- **Auto-Post Rolls to Chat**: Enabled by default. When disabled, displays a notification prompt with the recognized roll instead of immediately posting.
- **Whisper to GM**: Only send physical rolls privately to the Game Master.
- **Roll Flavor Text**: Custom header text (default: `🎲 Physical Dice Tray Roll`).
