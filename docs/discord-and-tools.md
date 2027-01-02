> [← Back to README](../README.md) · [Getting Started](getting-started.md) · [Camera & Lighting](camera-and-lighting.md) · [Phone Camera](phone-camera.md) · [Settings & Configuration](settings-and-configuration.md) · [Foundry VTT Module](foundry-module.md) · **Discord & Dashboard Tools** · [Troubleshooting](troubleshooting.md) · [AI Use](ai-use.md)

# Discord Webhooks & Dashboard Tools

You can use Dice Recon with **Discord alone** (no Foundry VTT needed) or alongside Foundry VTT simultaneously.

---

## 1. Discord Webhooks

Dice Recon posts clean rich embeds to one or more Discord channels with:
- Grouped roll formula (`3d6`, `1d20 + 2d6`), bold total, and per-die breakdown.
- Automatic **✨ Natural 20** (emerald embed) and **💀 Natural 1** (crimson embed) callouts on `d20` rolls.
- **Stitched transparent WebP dice cutouts** matching Foundry VTT (`roll.webp`) — strictly clamped inside your tray ROI so nothing on your desk outside the tray is ever shared.

### Setup
1. In Discord, open your target channel's **Edit Channel → Integrations → Webhooks → New Webhook → Copy Webhook URL**.
2. In the Dice Recon dashboard (`http://localhost:8765`), click **Settings (`⚙️`)** (or click the **DISCORD** header badge).
3. Scroll to **DISCORD WEBHOOKS**, click **`+ Add Webhook`**, give it a channel label, and paste the webhook URL (`https://discord.com/api/webhooks/...`).
   - You can add multiple channels and individually check/uncheck which ones are active.
4. Click **🧪 Test** to verify delivery with a sample embed.
5. Customize **Webhook Display Name** (default: `Dice Recon`) and toggle **Attach Cutout Photo** if desired.
6. Click **Save & Apply**.

Unlike Foundry, there is no call from Discord to trigger a roll, so for the integration to work, you need to click the **🎯 Monitor Tray** button in the main window so that `dice-recon` operates in continuous mode.

---

## 2. Camera-Free Test Rolls (`🧪 Test Rolls`)

Bundled inside the app are three synthetic dice test images (`2d20`, `4d6`, and `1d100 + 1d10`) so you can test Foundry VTT chat cards, sequential roll stitching, or Discord webhooks without a camera connected:

- Click **🧪 Test Rolls** in the camera toolbar to reveal the preset bar:
  - **🎲 Roll 2d20** (two `d20` dice)
  - **🎲 Roll 4d6** (four `d6` dice)
  - **🎲 Roll 1d100 + 1d10** (paired percentile tens + ones)
- You can also launch the desktop app directly into test mode via `--test-images` (or `--demo`).
- Switching back to your physical camera automatically restores your saved tray ROI.

---

## 3. Reporting a Misread (`🐞 Report Misread`)

If Dice Recon misreads an unusual die (metallic, translucent, glitter, custom font, or tricky lighting), you can help improve future model releases:

1. Click **🐞 Report Misread** in the **Roll History** panel.
2. A preview modal shows the **exact ROI-clamped cutout** that would be shared — verify nothing outside your dice tray is visible before submitting.
3. Type the actual rolled values (e.g., `d20=16, d8=7`) and an optional short note, then click **Submit Report**.

Nothing is ever uploaded automatically; reports are strictly manual opt-in.

---

## 4. Saving Local Snapshots (`📸 Save Snapshot`)

Press **`S`** (or click **📸 Save Snapshot**) in the dashboard to save the current frame + auto-detected JSON annotations locally to disk for your own records or dataset curation. You can configure the output folder and whether to prompt for a folder each time in **Settings (`⚙️`)**.

---

Next: [Troubleshooting & FAQ →](troubleshooting.md)
