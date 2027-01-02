> [← Back to README](../README.md) · [Getting Started](getting-started.md) · [Camera & Lighting](camera-and-lighting.md) · [Phone Camera](phone-camera.md) · [Settings & Configuration](settings-and-configuration.md) · **Foundry VTT Module** · [Discord & Dashboard Tools](discord-and-tools.md) · [Troubleshooting](troubleshooting.md) · [AI Use](ai-use.md)

# Foundry VTT Module Guide

The `dice-recon` Foundry module (**v1.2.0+**, Foundry **v11 – v14**) intercepts native Foundry `Roll` evaluation seamlessly — similar to how visual dice modules hook rolls — so character sheets, attack/damage macros, `/roll` chat commands, PF2e Check/Damage rolls, and Alien RPG push rolls all work out of the box.

When you activate the module and reload the Foundry instance, you will see a window asking for permission to access other services on this device. Click `Allow`:

![Foundry permission prompt](imgs/foundry_perm.jpg)

---


## 1. Rolling Workflows

### Direct Roll Interception (Default)
Whenever you trigger a roll in Foundry (from a character sheet or macro — chat `/roll` commands, inline `[[...]]` rolls, and Simple Dice Roller roll digitally by default unless changed in settings):
1. Dice Recon pauses digital evaluation, arms your local camera app for 60 seconds, and displays a floating **🎲 Physical Dice Roll** prompt showing the exact dice needed (e.g., `1 d20` or `2 d6 + 1 d8`).
2. Roll your physical dice in the tray. Once they settle, Dice Recon injects the real die values directly into Foundry's native `Roll` object so all modifiers, crits, advantage/disadvantage (`2d20kh`), and system automation resolve normally.
3. From the prompt HUD you can also:
   - Click **⚡ Scan Tray Now** to read dice already sitting in the tray without re-rolling.
   - Click **🎲 Roll Digitally (Skip)** (or press **`Esc`**) to fall back to a normal digital roll for this check.

### Sequential Multi-Throw Rolling
Don't own `8d6` for a Fireball, or want to roll `2d20` followed by `4d6`?
- With **Default Sequential Rolling** enabled (on by default), if your first throw has fewer dice than the formula requires, the HUD displays the dice collected so far as pills and tells you the exact remaining dice to roll (e.g., `Rolled 2 of 6. Roll remaining: 4 d6`).
- Keep throwing until all required dice are fulfilled — or click **🎲 Submit Current (Pad Digital)** at any time to fill the remaining dice digitally.
- All throws are seamlessly stitched together into a single roll snapshot in chat.

### Pre-Roll Buffer
Prefer to roll your physical dice *first* and click the ability on your sheet *second*?
- When **Evaluation Mode** is set to **Continuous** (or after clicking **⚡ Scan Now**), any physical roll detected outside an active prompt is buffered for **20 seconds**.
- Clicking a sheet roll within that window immediately consumes the buffered physical dice with no waiting prompt.

### Standalone Rolls & Standby Hotkey (`R`)
- **Standby Hotkey (Default: `R`, configurable):** When **Evaluation Mode** is set to **On-Demand** (Standby), press **`R`** at any time outside of a text input to arm your physical tray camera for 60 seconds and send whatever dice you roll straight into Foundry chat (even if **Auto-Post Standalone Rolls** is disabled). Press **`R`** again to cancel back to Standby.
  - To rebind or clear this shortcut, open **Configure Settings → Configure Controls → Dice Recon → Arm Physical Dice Tray (Standby Roll)**.
- **Passive Auto-Post:** When **Auto-Post Standalone Rolls to Chat** is enabled, rolling in your tray without an active Foundry prompt automatically posts a native Foundry roll card to chat (optionally whispered to the GM via **Whisper to GM**).

### Quick Toggle in the Chat Sidebar
Click the **`Dice Tray: Connected`** status pill at the bottom of the chat sidebar at any time to toggle between **Physical Mode** and **Digital Mode** without opening settings.

---

## 2. Transparent Stitched Roll Snapshots in Chat

When **Dice Roll Snapshot in Chat** is enabled (default: **Compact Thumbnail**):
- Dice Recon extracts each detected die cleanly using its AI silhouette mask on a **transparent background** (zero tray clutter) and stitches all dice in the roll into a compact, balanced WebP grid (`~2–7 KB` per roll).
- **All-in-one rolls and sequential multi-throw rolls look identical**: rolling `4d6` at once or `2d6 + 2d6` across two throws produces the exact same stitched transparent `2×2` image.
- **Click any snapshot** in chat (or focus and press `Enter`/`Space`) to open the full-size lightbox (`Esc` to close; arrow buttons for legacy multi-card throws).
- Snapshots are stored on the chat message so **every player and the GM** sees the rolled dice in chat — even players who do not have a camera or the desktop app running.
- Change display size anytime under **Dice Roll Snapshot in Chat**:
  - **Compact Thumbnail** *(default)* — neat inline preview, click to enlarge.
  - **Expanded Image in Chat** — larger inline preview.
  - **Off** — disables attaching and displaying roll images.

---

## 3. Multi-Player `dice-recon`

Not everyone at your virtual table needs a physical dice tray. Dice Recon uses a two-level activation check so players without cameras are never interrupted:

1. **World Setting (`Configure Active Users`)**:
   - Open **Configure Settings → Module Settings → Dice Recon → Select Users with Physical Tray**.
   - Check only the players (and/or GM) who have a physical dice camera setup and click **Save Active Users**.
   - Unchecked players roll digitally as usual and their browser never attempts to connect to `localhost:8765`.
   - *(Note: If the GM has never configured this list, Dice Recon defaults to active for the GM only.)*
2. **Per-Device Client Toggle (`Enable Dice Recon on this Device`)**:
   - Checked players who occasionally log in from a laptop or tablet without their camera can uncheck **Enable Dice Recon on this Device** locally without affecting their desktop setup.

---

## 4. Complete Module Settings Reference

| Setting | Scope | Default | Description |
| :--- | :--- | :--- | :--- |
| **Configure Active Users** | World (GM) | GM only | Choose which Foundry users have a physical dice tray. |
| **Enable Dice Recon on this Device** | Client | `true` | Turn Dice Recon off on a specific device without changing world settings. |
| **Dice Recon WebSocket URL** | Client | `ws://localhost:8765/ws` | Full local WebSocket URL copied from the desktop dashboard (include `?token=...`). |
| **Auto-Post Standalone Rolls to Chat** | Client | `true` | Post tray rolls directly to chat when rolled outside an active roll prompt. |
| **Whisper to GM** | Client | `false` | Send standalone physical rolls as GM whispers instead of public chat. |
| **Roll Flavor Text** | Client | `🎲 Physical Dice Tray Roll` | Header flavor text shown on standalone roll chat cards. |
| **Detector Evaluation Mode** | Client | `on_demand` | `on_demand` stays dormant until a roll is requested (saves CPU); `continuous` keeps motion detection running continuously. |
| **Default Sequential Rolling** | Client | `true` | Accumulate dice across multiple throws until a multi-die formula is complete (unchecked pads missing dice digitally after one throw). |
| **Intercept Direct Sheet Rolls** | Client | `true` | Pause sheet clicks, macros, and `/roll` commands to prompt for a physical roll. |
| **Dice Roll Snapshot in Chat** | Client | `thumbnail` | Show transparent stitched WebP roll snapshots in chat (`thumbnail`, `expanded`, or `off`). |
| **d2 (Coin Flip) Handling** | Client | `odd_even` | Roll any physical die for `d2`/`dc` rolls (`odd = 1`, `even = 2`), or switch to `digital` to auto-roll `d2` digitally without prompting. |
| **Bypass Dice So Nice for Physical Rolls** | Client | `true` | Skip Dice So Nice 3D animations when every die in a roll was physically handled by Dice Recon (digital, skipped, or partially padded rolls still animate normally). |
| **Roll Chat `/roll`, Inline Rolls & Simple Dice Roller Digitally** | Client | `true` | Skip physical tray interception for chat `/roll` commands, inline `[[...]]` chat rolls, and Simple Dice Roller so they roll digitally (use the `R` standby shortcut for arbitrary physical rolls). |

---

Next: [Discord Webhooks & Dashboard Tools →](discord-and-tools.md)
