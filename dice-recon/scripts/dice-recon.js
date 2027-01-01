/**
 * Dice Recon — Foundry VTT Module
 * Bridges physical dice rolls detected by Dice Recon into Foundry VTT chat,
 * and enables physical roll fulfillment in native modifier & roll dialogs.
 */

// FormApplication class reference (compatible across Foundry v11, v12, v14)
const FormAppClass = foundry?.appv1?.api?.FormApplication ?? (typeof FormApplication !== "undefined" ? FormApplication : null);

// Strict die whitelist & HTML escaping to prevent code/HTML/formula injection from WS payloads
const VALID_DIE_SIDES = Object.freeze({
  d4: 4,
  d6: 6,
  d8: 8,
  d10: 10,
  d12: 12,
  d20: 20,
  d100: 100,
});
const MAX_DICE_PER_ROLL = 20;
const MAX_SNAPSHOTS_PER_ROLL = 6;
const MAX_SNAPSHOT_URI_CHARS = 180000;
const VALID_SNAPSHOT_URI_RE = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;

function sanitizeSnapshotUri(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_SNAPSHOT_URI_CHARS) return null;
  return VALID_SNAPSHOT_URI_RE.test(trimmed) ? trimmed : null;
}

function sanitizeSnapshotList(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const item of rawList.slice(0, MAX_SNAPSHOTS_PER_ROLL)) {
    if (!item || typeof item !== "object") continue;
    const img = sanitizeSnapshotUri(item.img);
    if (!img) continue;
    const summary = String(item.summary || "").slice(0, 120);
    out.push({ img, summary });
  }
  return out;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeColor(value) {
  const s = String(value ?? "").trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : "#38bdf8";
}

/**
 * Settings Submenu Application for GM to select which users have active physical trays.
 */
class DiceReconUserConfig extends (FormAppClass || class {}) {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "dice-recon-user-config",
      title: "Dice Recon: Configure Active Users",
      template: "modules/dice-recon/templates/user-config.hbs",
      width: 440,
      height: "auto",
      closeOnSubmit: true,
    });
  }

  getData() {
    const enabledUsers = game.settings.get("dice-recon", "enabledUsers") || {};
    const hasConfigured = Object.keys(enabledUsers).length > 0;
    const users = game.users.map((u) => ({
      id: u.id,
      name: u.name,
      isGM: u.isGM,
      color: u.color || "#38bdf8",
      enabled: hasConfigured ? Boolean(enabledUsers[u.id]) : Boolean(u.isGM),
    }));
    return { users };
  }

  // Fallback inline renderer in case template file isn't pre-loaded
  async _renderInner(data) {
    try {
      return await super._renderInner(data);
    } catch (_) {
      const rows = data.users
        .map(
          (u) => `
        <div class="form-group" style="display:flex;align-items:center;justify-content:space-between;padding:8px 6px;border-bottom:1px solid rgba(255,255,255,0.08);">
          <label for="user_${escapeHtml(u.id)}" style="display:flex;align-items:center;gap:10px;cursor:pointer;margin:0;">
            <span style="display:inline-block;width:12px;height:12px;border-radius:50%;background-color:${sanitizeColor(u.color)};border:1px solid rgba(255,255,255,0.3);"></span>
            <span style="font-weight:600;color:#f8fafc;">${escapeHtml(u.name)}</span>
            ${u.isGM ? '<span style="font-size:0.75em;padding:2px 6px;border-radius:4px;background:rgba(245,158,11,0.2);color:#fbbf24;font-weight:bold;">GM</span>' : ''}
          </label>
          <input type="checkbox" id="user_${escapeHtml(u.id)}" name="user_${escapeHtml(u.id)}" ${u.enabled ? 'checked' : ''} style="width:18px;height:18px;cursor:pointer;accent-color:#f59e0b;" />
        </div>
      `
        )
        .join("");

      const html = `
        <form class="dice-recon-user-config-form" autocomplete="off" style="padding:10px;">
          <p class="notes" style="color:#94a3b8;font-size:0.85em;margin-bottom:14px;line-height:1.4;">
            Select which players have an active physical dice tray camera connected. Unselected players will use normal digital rolling and will not attempt to connect to a local camera service.
          </p>
          <div class="user-list" style="margin-bottom:16px;">
            ${rows}
          </div>
          <footer class="sheet-footer" style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;">
            <button type="submit" name="submit" style="background:linear-gradient(135deg, #f59e0b, #d97706);color:#0b0f17;font-weight:bold;padding:8px 16px;border:none;border-radius:6px;cursor:pointer;display:flex;align-items:center;gap:6px;">
              <i class="fa-solid fa-save"></i> Save Active Users
            </button>
          </footer>
        </form>
      `;
      return $(html);
    }
  }

  async _updateObject(event, formData) {
    const enabledUsers = {};
    for (const [key, val] of Object.entries(formData)) {
      if (key.startsWith("user_")) {
        const userId = key.replace("user_", "");
        enabledUsers[userId] = Boolean(val);
      }
    }
    await game.settings.set("dice-recon", "enabledUsers", enabledUsers);
    ui.notifications?.info("Dice Recon: Active user configuration saved!");
    if (window.diceRecon) {
      window.diceRecon.checkActivation();
    }
  }
}

class DiceReconClient {
  constructor() {
    this.ws = null;
    this.reconnectTimer = null;
    this.isConnected = false;
    this.detectorState = "DORMANT";
    this.waitingPrompt = null;
    this.physicalDiceMode = true;
    this.pendingPhysicalDice = null;
    this._pendingDiceTimer = null;
    this._bufferedPreRollSnapshots = [];
    this._pendingChatSnapshots = null;
    this._pendingRollMeta = null;
    this._evalStatsStack = [];
    this._standbyShortcutArmed = false;
    this._standbyShortcutTimer = null;
    this._digitalBypassUntil = 0;
    this._digitalBypassDepth = 0;
    this._digitalBypassHooked = false;
  }

  init() {
    this._registerSettings();
    this._hookDigitalRollBypass();
    this._hookDiceTerm();
    this._hookRollEvaluate();
    this._hookChatSnapshots();
    this._hookDiceSoNice();
    this.checkActivation();
  }

  _registerSettings() {
    // 1. World-level setting: which users are active
    game.settings.register("dice-recon", "enabledUsers", {
      name: "Active Users List",
      scope: "world",
      config: false,
      type: Object,
      default: {},
      onChange: () => this.checkActivation(),
    });

    // 2. Submenu for GM with a tick box per user
    if (FormAppClass) {
      game.settings.registerMenu("dice-recon", "userConfig", {
        name: "Configure Active Users",
        label: "Select Users with Physical Tray",
        hint: "Choose which users have a physical dice camera setup. Users without a camera will use standard digital rolling.",
        icon: "fa-solid fa-users",
        type: DiceReconUserConfig,
        restricted: true,
      });
    }

    // 3. Client-level setting: toggle off on this device
    game.settings.register("dice-recon", "enabledForThisClient", {
      name: "Enable Dice Recon on this Device",
      hint: "Disable if this specific computer/device does not have a physical dice tray running.",
      scope: "client",
      config: true,
      type: Boolean,
      default: true,
      onChange: () => this.checkActivation(),
    });

    // 4. WebSocket URL
    game.settings.register("dice-recon", "wsUrl", {
      name: "Dice Recon WebSocket URL",
      hint: "Address of the local Dice Recon companion app (default: ws://localhost:8765/ws).",
      scope: "client",
      config: true,
      type: String,
      default: "ws://localhost:8765/ws",
      onChange: () => this.connect(),
    });

    // 5. Auto-Post Standalone Rolls
    game.settings.register("dice-recon", "autoPost", {
      name: "Auto-Post Standalone Rolls to Chat",
      hint: "Automatically send physical tray rolls to Foundry chat when rolled outside of a dialog.",
      scope: "client",
      config: true,
      type: Boolean,
      default: true,
    });

    // 6. Whisper to GM
    game.settings.register("dice-recon", "whisperGM", {
      name: "Whisper to GM",
      hint: "Send physical rolls only to the Game Master instead of public chat.",
      scope: "client",
      config: true,
      type: Boolean,
      default: false,
    });

    // 8. Flavor Text
    game.settings.register("dice-recon", "flavorText", {
      name: "Roll Flavor Text",
      hint: "Header label displayed on standalone chat message cards.",
      scope: "client",
      config: true,
      type: String,
      default: "🎲 Physical Dice Tray Roll",
    });

    // 9. Evaluation Mode (On-Demand / Continuous)
    game.settings.register("dice-recon", "evalMode", {
      name: "Detector Evaluation Mode",
      hint: "On-Demand: Detector stays dormant until a roll is requested to save computer resources. Continuous: Always active in background.",
      scope: "client",
      config: true,
      type: String,
      choices: {
        on_demand: "On-Demand (Dormant until roll requested — Saves Resources)",
        continuous: "Continuous (Always active in background)",
      },
      default: "on_demand",
      onChange: (val) => this.setMode(val),
    });

    // 10. Default Sequential Rolling Mode
    game.settings.register("dice-recon", "defaultSequential", {
      name: "Default Sequential Rolling",
      hint: "When checked, roll dialogs default to Sequential Rolling (waiting until all dice in the formula have been rolled physically across one or more throws). When unchecked, dialogs default to padding missing dice with random digital rolls.",
      scope: "client",
      config: true,
      type: Boolean,
      default: true,
    });

    // 11. Intercept Direct Sheet Rolls (Alien RPG, macros, direct clicks)
    game.settings.register("dice-recon", "interceptDirectRolls", {
      name: "Intercept Direct Sheet Rolls (Physical Dice Mode)",
      hint: "When enabled, rolls triggered without a pre-roll dialog (e.g. Alien RPG direct clicks, Push rolls, macros, or /roll) will pause and prompt for a physical dice tray roll.",
      scope: "client",
      config: true,
      type: Boolean,
      default: true,
    });

    // 12. Roll Snapshot Display in Chat
    game.settings.register("dice-recon", "rollSnapshotMode", {
      name: "Dice Roll Snapshot in Chat",
      hint: "Attach and display a compact WebP photo of your physical dice tray roll inside Foundry chat cards (click any thumbnail to enlarge).",
      scope: "client",
      config: true,
      type: String,
      choices: {
        thumbnail: "Compact Thumbnail (Click to enlarge)",
        expanded: "Expanded Image in Chat",
        off: "Off (Do not attach or display snapshots)",
      },
      default: "thumbnail",
    });

    // 13. d2 (Coin Flip) Handling
    game.settings.register("dice-recon", "d2Handling", {
      name: "d2 (Coin Flip) Handling",
      hint: "Choose how d2 rolls (and coin flips) are handled: roll any physical die in your tray (odd = 1, even = 2), or automatically roll d2 digitally without prompting.",
      scope: "client",
      config: true,
      type: String,
      choices: {
        odd_even: "Physical Odd/Even (Roll any die: odd = 1, even = 2)",
        digital: "Roll Digitally (Skip physical prompt for d2)",
      },
      default: "odd_even",
    });

    // 14. Bypass Dice So Nice for Physical Rolls
    game.settings.register("dice-recon", "bypassDiceSoNice", {
      name: "Bypass Dice So Nice for Physical Rolls",
      hint: "Skip Dice So Nice 3D dice animations when every die in a roll was physically rolled via Dice Recon. Digital, skipped, or partially digitally padded rolls still animate normally.",
      scope: "client",
      config: true,
      type: Boolean,
      default: true,
    });

    // 15. Skip Chat /roll, Inline Chat Rolls & Simple Dice Roller
    game.settings.register("dice-recon", "skipChatAndSimpleRoller", {
      name: "Roll Chat /roll, Inline Rolls & Simple Dice Roller Digitally",
      hint: "Skip physical tray interception for chat /roll commands, inline [[...]] chat rolls, and Simple Dice Roller so they roll digitally. Use your standby shortcut (default: R) for arbitrary physical rolls.",
      scope: "client",
      config: true,
      type: Boolean,
      default: true,
    });
  }

  _isDigitalBypassEnabled() {
    try {
      return game.settings.get("dice-recon", "skipChatAndSimpleRoller") ?? true;
    } catch (_) {
      return true;
    }
  }

  /**
   * Hooks chat command submission and Simple Dice Roller UI clicks so /roll,
   * inline [[...]] chat rolls, and Simple Dice Roller evaluate digitally.
   */
  _hookDigitalRollBypass() {
    if (this._digitalBypassHooked) return;
    this._digitalBypassHooked = true;

    const CHAT_ROLL_CMD_RE = /^\s*\/(?:r|roll|pr|publicroll|gmr|gmroll|br|broll|blindroll|sr|selfroll)\b/i;
    const INLINE_ROLL_RE = /\[\[[^\]]+\]\]/;

    Hooks.on("chatMessage", (_chatLog, message) => {
      if (!this._isDigitalBypassEnabled()) return;
      if (typeof message !== "string") return;
      if (CHAT_ROLL_CMD_RE.test(message) || INLINE_ROLL_RE.test(message)) {
        this._digitalBypassUntil = Math.max(this._digitalBypassUntil, Date.now() + 1000);
      }
    });

    if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
      document.addEventListener(
        "click",
        (ev) => {
          if (!this._isDigitalBypassEnabled()) return;
          const target = ev?.target;
          if (!target || typeof target.closest !== "function") return;
          const isSdr = Boolean(
            target.closest(
              '#simple-dice-roller-popup, [id*="simple-dice-roller"], .simple-dice-roller, .sdr-popup, [data-module*="simple-dice-roller"]'
            )
          );
          if (isSdr) {
            this._digitalBypassUntil = Math.max(this._digitalBypassUntil, Date.now() + 750);
          }
        },
        true
      );
    }
  }

  /**
   * Returns true if the current Roll.evaluate() call originates from a chat /roll
   * command, an inline chat [[...]] roll, or Simple Dice Roller (when enabled).
   */
  _shouldBypassForDigitalSource() {
    if (!this._isDigitalBypassEnabled()) return false;
    if (this._digitalBypassDepth > 0) return true;
    if (Date.now() <= this._digitalBypassUntil) return true;

    try {
      const stack = String(new Error().stack || "").toLowerCase();
      if (
        stack.includes("/modules/simple-dice-roller") ||
        stack.includes("simple-dice-roller") ||
        stack.includes("_processdicecommand")
      ) {
        return true;
      }
    } catch (_) {}

    return false;
  }

  _isD2OddEvenEnabled() {
    try {
      return (game.settings.get("dice-recon", "d2Handling") ?? "odd_even") === "odd_even";
    } catch (_) {
      return true;
    }
  }

  _resolvePhysicalDieFaces(d) {
    if (!d) return 20;
    const t = String(d.type || "").toLowerCase();
    if (VALID_DIE_SIDES[t]) return VALID_DIE_SIDES[t];
    return Number(d.faces) || 20;
  }

  _isSupportedPhysicalFaces(faces) {
    const n = Number(faces);
    if (n === 4 || n === 6 || n === 8 || n === 10 || n === 12 || n === 20 || n === 100) {
      return true;
    }
    if (n === 2) {
      return this._isD2OddEvenEnabled();
    }
    return false;
  }

  _mapPhysicalValueToD2(physical) {
    const raw = typeof physical?.value === "number" ? physical.value : parseInt(physical?.val_str, 10);
    let num = Number.isFinite(raw) ? Math.trunc(raw) : 1;
    const isTensDie = String(physical?.type || "").toLowerCase() === "d100" || physical?.val_str === "00";
    if (isTensDie && num % 10 === 0) {
      // Tens percentile die (10..100): divide by 10 so 10/30/50/70/90 -> odd (1), 20/40/60/80/100 -> even (2)
      num = Math.trunc(num / 10);
    }
    return Math.abs(num) % 2 === 1 ? 1 : 2;
  }

  /**
   * Two-pass matcher: assigns exact physical die faces first (d4..d100) so d2 (odd/even)
   * never steals a dedicated die from a mixed formula like "1d2 + 1d20", then assigns
   * remaining physical dice to any d2 slots.
   */
  _assignPhysicalPairs(pairs, neededList) {
    const remNeeded = [...neededList];
    const unmatchedPairs = [];
    const assigned = [];

    // Pass 1: exact physical face matches (and d10 -> d100)
    for (const pair of pairs) {
      const incFaces = this._resolvePhysicalDieFaces(pair.die);
      let idx = remNeeded.findIndex((r) => r.faces !== 2 && (r.faces === incFaces || r.type === pair.die.type));
      if (idx === -1 && (pair.die.type === "d10" || pair.die.type === "d100")) {
        idx = remNeeded.findIndex((r) => r.faces === 100);
      }
      if (idx !== -1) {
        remNeeded.splice(idx, 1);
        assigned.push({
          die: { ...pair.die, faces: incFaces },
          img: pair.img || null,
        });
      } else {
        unmatchedPairs.push(pair);
      }
    }

    // Pass 2: assign remaining physical dice to d2 (odd/even) slots if enabled
    const leftovers = [];
    for (const pair of unmatchedPairs) {
      const incFaces = this._resolvePhysicalDieFaces(pair.die);
      const d2Idx = this._isD2OddEvenEnabled() ? remNeeded.findIndex((r) => r.faces === 2) : -1;
      if (d2Idx !== -1) {
        remNeeded.splice(d2Idx, 1);
        const d2Val = this._mapPhysicalValueToD2(pair.die);
        assigned.push({
          die: { ...pair.die, faces: incFaces, assignedFaces: 2, d2Value: d2Val },
          img: pair.img || null,
        });
      } else {
        leftovers.push({
          die: { ...pair.die, faces: incFaces },
          img: pair.img || null,
        });
      }
    }

    return { assigned, remainingNeeded: remNeeded, leftovers };
  }

  /**
   * Evaluates whether the module is enabled for the currently logged-in user and device.
   */
  isModuleActiveForCurrentUser() {
    // 1. Client toggle check
    const clientEnabled = game.settings.get("dice-recon", "enabledForThisClient");
    if (!clientEnabled) return false;

    // 2. World per-user check
    const enabledUsers = game.settings.get("dice-recon", "enabledUsers") || {};
    const currentUserId = game.user?.id;

    if (Object.keys(enabledUsers).length > 0) {
      return Boolean(enabledUsers[currentUserId]);
    }

    // Default: if unconfigured, active for GM and current user
    return Boolean(game.user?.isGM);
  }

  /**
   * Applies activation state: connects/disconnects WebSocket and manages UI pills.
   */
  checkActivation() {
    const active = this.isModuleActiveForCurrentUser();
    console.log(`[DiceRecon] Module active for user "${game.user?.name}": ${active ? "YES" : "NO"}`);

    if (active) {
      this._createStatusPill();
      if (!this.ws) {
        this.connect();
      }
    } else {
      if (this.ws) {
        try {
          this.ws.close();
        } catch (_) {}
        this.ws = null;
      }
      const pill = document.getElementById("dice-recon-status-pill");
      if (pill) {
        pill.remove();
      }
      this.pendingPhysicalDice = null;
      this._clearStandbyShortcutState();
    }
  }

  _clearStandbyShortcutState() {
    this._standbyShortcutArmed = false;
    if (this._standbyShortcutTimer) {
      clearTimeout(this._standbyShortcutTimer);
      this._standbyShortcutTimer = null;
    }
  }

  /**
   * Keybinding handler (default: R, configurable in Foundry Configure Controls).
   * When Dice Recon is in Standby (DORMANT) mode, arms the companion camera for 60s
   * and posts whatever is rolled straight into Foundry chat. Pressing again while
   * shortcut-armed cancels back to Standby.
   */
  triggerStandbyRollShortcut() {
    if (!this.isModuleActiveForCurrentUser()) return false;
    if (!this.physicalDiceMode) return false;
    if (this.waitingPrompt) return false;

    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      ui.notifications?.warn("Dice Recon: Companion app is offline.");
      return true;
    }

    // Toggle off if already armed via this standby shortcut
    if (this._standbyShortcutArmed && this.detectorState !== "DORMANT") {
      this._clearStandbyShortcutState();
      this.cancelRollEvaluation();
      ui.notifications?.info("Dice Recon: Standby roll capture cancelled.");
      return true;
    }

    // Only trigger when in Standby (DORMANT) mode
    if ((this.detectorState || "DORMANT") !== "DORMANT") {
      return false;
    }

    this._clearStandbyShortcutState();
    this._standbyShortcutArmed = true;
    this._standbyShortcutTimer = setTimeout(() => {
      this._clearStandbyShortcutState();
    }, 65000);

    this.requestRollEvaluation(60);
    ui.notifications?.info("🎲 Dice Recon: Tray armed (60s) — roll your dice! Press shortcut again to cancel.");
    return true;
  }

  _createStatusPill() {
    if (!this.isModuleActiveForCurrentUser()) return;

    const chatControls = document.getElementById("chat-controls");
    if (!chatControls) return;

    let pill = document.getElementById("dice-recon-status-pill");
    if (!pill) {
      pill = document.createElement("div");
      pill.id = "dice-recon-status-pill";
      pill.className = "dice-recon-pill disconnected";
      pill.innerHTML = `<span class="pill-dot"></span> <span class="pill-text">Dice Tray: Offline</span>`;
      pill.title = "Click to toggle Physical/Digital mode. Right-click for settings.";

      pill.addEventListener("click", (e) => {
        e.preventDefault();
        this.physicalDiceMode = !this.physicalDiceMode;
        this._updateStatus(this.isConnected);
        const stateStr = this.physicalDiceMode
          ? "Physical Dice Mode (Tray Active)"
          : "Digital Mode (Physical Intercept Paused)";
        ui.notifications?.info(`Dice Recon: Switched to ${stateStr}`);
      });

      pill.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        if (game.user.isGM && FormAppClass) {
          new DiceReconUserConfig().render(true);
        } else {
          new SettingsConfig().render(true);
        }
      });

      chatControls.appendChild(pill);
    }
  }

  _updateStatus(connected) {
    this.isConnected = connected;
    const pill = document.getElementById("dice-recon-status-pill");
    if (pill) {
      if (!this.physicalDiceMode) {
        pill.className = "dice-recon-pill digital";
        pill.querySelector(".pill-text").textContent = "Dice: Digital (PRNG)";
        pill.title = "Physical interception paused. Click to activate Physical Dice Mode.";
        return;
      }

      if (this.pendingPhysicalDice && this.pendingPhysicalDice.length > 0) {
        pill.className = "dice-recon-pill armed";
        pill.querySelector(".pill-text").textContent = `Dice Tray: ${this.pendingPhysicalDice.length} buffered`;
        pill.title = "Physical dice are buffered and ready to fulfill the next roll!";
        return;
      }

      if (connected) {
        const state = this.detectorState || "DORMANT";
        if (state === "ARMED" || state === "ROLLING" || state === "SETTLING") {
          pill.className = "dice-recon-pill armed";
          pill.querySelector(".pill-text").textContent = "Dice Tray: Listening...";
          pill.title = "Detector actively processing camera frames for a roll.";
        } else {
          pill.className = "dice-recon-pill dormant";
          pill.querySelector(".pill-text").textContent = "Dice Tray: Standby";
          pill.title = "Detector dormant (saving resources). Click to toggle digital mode.";
        }
      } else {
        pill.className = "dice-recon-pill disconnected";
        pill.querySelector(".pill-text").textContent = "Dice Tray: Offline";
        pill.title = "Dice Recon companion service is not reachable.";
      }
    }
  }

  _getEndpointConfig() {
    const raw = (game.settings.get("dice-recon", "wsUrl") || "ws://localhost:8765/ws").trim();
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
        throw new Error(`Unsupported WebSocket protocol: ${parsed.protocol}`);
      }
      const token = (parsed.searchParams.get("token") || "").trim();
      const httpProto = parsed.protocol === "wss:" ? "https:" : "http:";
      const httpBase = `${httpProto}//${parsed.host}`;
      return { wsUrl: parsed.toString(), httpBase, token };
    } catch (err) {
      console.warn("[DiceRecon] Invalid wsUrl setting, falling back to default:", err);
      return { wsUrl: "ws://localhost:8765/ws", httpBase: "http://localhost:8765", token: "" };
    }
  }

  _postCompanionApi(path, payload = null) {
    const { httpBase, token } = this._getEndpointConfig();
    const headers = {};
    if (token) {
      headers["X-YORO-Token"] = token;
    }
    const opts = { method: "POST", headers };
    if (payload !== null) {
      headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(payload);
    }
    return fetch(`${httpBase}${path}`, opts);
  }

  /**
   * Strictly validates and rebuilds roll event fields from whitelisted (type, integer value)
   * pairs so untrusted WebSocket strings can never inject HTML, JS, or Roll expressions.
   */
  _sanitizeRollEvent(raw) {
    if (!raw || typeof raw !== "object" || raw.event !== "roll" || !Array.isArray(raw.dice)) {
      return null;
    }
    const cleanDice = [];
    const rawDieSnaps = Array.isArray(raw.die_snapshots) ? raw.die_snapshots : [];
    const cleanDieSnaps = [];
    const rawDiceSlice = raw.dice.slice(0, MAX_DICE_PER_ROLL);
    for (let i = 0; i < rawDiceSlice.length; i++) {
      const d = rawDiceSlice[i];
      if (!d || typeof d !== "object") continue;
      const dtype = String(d.type || "").trim().toLowerCase();
      const sides = VALID_DIE_SIDES[dtype];
      if (!sides) continue;
      const parsedVal = typeof d.value === "number" ? Math.trunc(d.value) : parseInt(String(d.val_str ?? ""), 10);
      if (!Number.isFinite(parsedVal) || parsedVal < 1 || parsedVal > sides) continue;
      const conf = Number.isFinite(Number(d.confidence)) ? Math.max(0, Math.min(100, Number(d.confidence))) : 0;
      cleanDice.push({
        type: dtype,
        faces: sides,
        value: parsedVal,
        val_str: String(parsedVal),
        confidence: conf,
      });
      cleanDieSnaps.push(sanitizeSnapshotUri(rawDieSnaps[i]));
    }
    if (cleanDice.length === 0) return null;

    const total = cleanDice.reduce((acc, d) => acc + d.value, 0);
    const formula = cleanDice.map((d) => `1${d.type}`).join(" + ");
    const summary = cleanDice.map((d) => `${d.type}=${d.value}`).join(" + ");
    const rollId = String(raw.roll_id || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || `roll_${Date.now()}`;
    const ts = Number.isFinite(Number(raw.timestamp)) ? Number(raw.timestamp) : Date.now() / 1000;
    const snapshot = sanitizeSnapshotUri(raw.snapshot);

    return {
      event: "roll",
      roll_id: rollId,
      timestamp: ts,
      dice: cleanDice,
      total,
      formula,
      summary,
      snapshot,
      die_snapshots: cleanDieSnaps,
    };
  }

  setMode(mode) {
    const safeMode = mode === "continuous" ? "continuous" : "on_demand";
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ action: "set_mode", mode: safeMode }));
      } catch (_) {}
    }
    try {
      this._postCompanionApi("/api/mode", { mode: safeMode }).catch(() => {});
    } catch (_) {}
  }

  requestRollEvaluation(timeout = 60) {
    if (!this.isModuleActiveForCurrentUser()) return;
    const safeTimeout = Math.max(5, Math.min(600, Number(timeout) || 60));
    console.log(`[DiceRecon] Arming physical tray detector (timeout: ${safeTimeout}s)...`);

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ action: "start_roll", timeout: safeTimeout }));
      } catch (err) {
        console.warn("[DiceRecon] Error sending start_roll action:", err);
      }
    }

    try {
      this._postCompanionApi("/api/start_roll", { timeout: safeTimeout }).catch(() => {});
    } catch (_) {}
  }

  cancelRollEvaluation() {
    if (!this.isModuleActiveForCurrentUser()) return;
    console.log("[DiceRecon] Disarming detector -> returning to dormant standby...");

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ action: "cancel_roll" }));
      } catch (err) {
        console.warn("[DiceRecon] Error sending cancel_roll action:", err);
      }
    }

    try {
      this._postCompanionApi("/api/cancel_roll").catch(() => {});
    } catch (_) {}
  }

  connect() {
    if (!this.isModuleActiveForCurrentUser()) return;

    if (this.ws) {
      try {
        this.ws.close();
      } catch (_) {}
      this.ws = null;
    }
    clearTimeout(this.reconnectTimer);

    const { wsUrl } = this._getEndpointConfig();
    console.log("[DiceRecon] Connecting to companion WebSocket...");

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        console.log("[DiceRecon] Successfully connected to Dice Recon companion service!");
        this._updateStatus(true);
        const evalMode = game.settings.get("dice-recon", "evalMode") || "on_demand";
        try {
          this.ws.send(JSON.stringify({ action: "set_mode", mode: evalMode }));
        } catch (_) {}
        ui.notifications?.info("Dice Recon: Connected to physical dice tray scanner (Standby mode).");
      };

      this.ws.onmessage = async (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.event === "connected") {
            if (data.state) {
              this.detectorState = data.state;
              this._updateStatus(true);
            }
          } else if (data.event === "state_change") {
            this.detectorState = data.state;
            this._updateStatus(true);
            if (data.state === "DORMANT") {
              const wasShortcutArmed = this._standbyShortcutArmed;
              this._clearStandbyShortcutState();
              if (data.reason === "timeout") {
                if (this.waitingPrompt) {
                  ui.notifications?.warn("Dice Recon: Tray roll timed out. Rolled digitally.");
                  const prompt = this.waitingPrompt;
                  prompt.cleanup();
                  prompt.resolve();
                } else if (wasShortcutArmed) {
                  ui.notifications?.warn("Dice Recon: Standby roll capture timed out.");
                }
              }
            }
          } else {
            await this._handleRollEvent(data);
          }
        } catch (err) {
          console.error("[DiceRecon] Error processing message from tray scanner:", err);
        }
      };

      this.ws.onclose = () => {
        this._clearStandbyShortcutState();
        this._updateStatus(false);
        if (this.isModuleActiveForCurrentUser()) {
          this.reconnectTimer = setTimeout(() => this.connect(), 4000);
        }
      };

      this.ws.onerror = (err) => {
        console.warn("[DiceRecon] WebSocket error:", err);
        this._updateStatus(false);
      };
    } catch (err) {
      console.warn("[DiceRecon] Connection initialization error:", err);
      this._updateStatus(false);
      if (this.isModuleActiveForCurrentUser()) {
        this.reconnectTimer = setTimeout(() => this.connect(), 4000);
      }
    }
  }

  async triggerScan() {
    try {
      console.log("[DiceRecon] Triggering manual camera scan...");
      ui.notifications?.info("Dice Recon: Scanning tray camera feed...");
      const res = await this._postCompanionApi("/api/scan");
      const data = await res.json();
      if (data.ok && data.result) {
        console.log("[DiceRecon] Manual scan result:", data.result);
      }
    } catch (err) {
      console.warn("[DiceRecon] Failed to trigger manual scan:", err);
      ui.notifications?.warn("Dice Recon: Could not reach camera companion service.");
    }
  }

  /**
   * Consumes a matching physical die result from the pending queue.
   */
  _consumePhysicalDie(faces) {
    if (!this.pendingPhysicalDice || this.pendingPhysicalDice.length === 0) return null;

    if (faces === 2) {
      if (!this._isD2OddEvenEnabled()) return null;
      let matchIdx = this.pendingPhysicalDice.findIndex((d) => d.assignedFaces === 2);
      if (matchIdx === -1) {
        matchIdx = this.pendingPhysicalDice.findIndex((d) =>
          Boolean(VALID_DIE_SIDES[String(d.type || "").toLowerCase()])
        );
      }
      if (matchIdx === -1) return null;

      const physical = this.pendingPhysicalDice.splice(matchIdx, 1)[0];
      if (this._bufferedPreRollSnapshots && this._bufferedPreRollSnapshots.length > 0) {
        this._queueChatSnapshots(this._bufferedPreRollSnapshots);
        this._bufferedPreRollSnapshots = [];
      }
      const d2Result = this._mapPhysicalValueToD2(physical);
      console.log(
        `[DiceRecon] d2 odd/even mapping: physical ${physical.type}=${physical.value ?? physical.val_str} -> ${d2Result} (${d2Result === 1 ? "odd" : "even"})`
      );
      return d2Result;
    }

    let matchIdx = this.pendingPhysicalDice.findIndex(
      (d) => d.assignedFaces !== 2 && this._resolvePhysicalDieFaces(d) === faces
    );

    if (matchIdx === -1 && faces === 100) {
      matchIdx = this.pendingPhysicalDice.findIndex(
        (d) => d.assignedFaces !== 2 && (d.type === "d10" || d.type === "d100")
      );
    }

    if (matchIdx === -1) {
      // Return null so unfulfilled dice are cleanly padded with digital PRNG
      return null;
    }

    const physical = this.pendingPhysicalDice.splice(matchIdx, 1)[0];
    if (this._bufferedPreRollSnapshots && this._bufferedPreRollSnapshots.length > 0) {
      this._queueChatSnapshots(this._bufferedPreRollSnapshots);
      this._bufferedPreRollSnapshots = [];
    }
    let val = typeof physical.value === "number" ? physical.value : parseInt(physical.val_str, 10);
    // Physical convention: on d10 face '0' represents 10; on d100 face '00' represents 100
    if ((val === 0 || physical.val_str === "0") && faces === 10) {
      val = 10;
    } else if ((val === 0 || physical.val_str === "00") && faces === 100) {
      val = 100;
    }
    const num = Number.isFinite(val) ? val : 1;
    const maxVal = typeof faces === "number" && Number.isFinite(faces) && faces > 0 ? faces : 100;
    return Math.min(maxVal, Math.max(1, num));
  }

  _recordEvaluatedDie(isPhysical) {
    const top = this._evalStatsStack[this._evalStatsStack.length - 1];
    if (!top) return;
    if (isPhysical) top.physical += 1;
    else top.digital += 1;
  }

  async _evaluateWithTracking(rollInstance, origEvaluate, evalArgs) {
    const stats = { physical: 0, digital: 0 };
    this._evalStatsStack.push(stats);
    try {
      const res = await origEvaluate.apply(rollInstance, evalArgs);
      const hasPhysical = stats.physical > 0;
      const fullyPhysical = hasPhysical && stats.digital === 0;
      if (rollInstance && typeof rollInstance === "object") {
        rollInstance._diceReconHasPhysical = hasPhysical;
        rollInstance._diceReconFullyPhysical = fullyPhysical;
        if (!rollInstance.options || typeof rollInstance.options !== "object") {
          rollInstance.options = {};
        }
        rollInstance.options._diceReconHasPhysical = hasPhysical;
        rollInstance.options._diceReconFullyPhysical = fullyPhysical;
      }
      if (hasPhysical) {
        this._pendingRollMeta = {
          physical: true,
          fullyPhysical,
          expiresAt: Date.now() + 15000,
        };
      } else {
        this._pendingRollMeta = null;
      }
      return res;
    } finally {
      this._evalStatsStack.pop();
      const parent = this._evalStatsStack[this._evalStatsStack.length - 1];
      if (parent) {
        parent.physical += stats.physical;
        parent.digital += stats.digital;
      }
    }
  }

  /**
   * Intercepts Foundry's DiceTerm fulfillment so that pending physical dice results
   * from the tray fulfill the rolled terms during native roll evaluation.
   */
  _hookDiceTerm() {
    const DiceTermClass = foundry?.dice?.terms?.DiceTerm ?? (typeof DiceTerm !== "undefined" ? DiceTerm : null);
    if (!DiceTermClass || DiceTermClass._diceReconHooked) return;

    const self = this;
    const orig_roll = DiceTermClass.prototype._roll;
    const origRoll = DiceTermClass.prototype.roll;

    // 1. In Foundry v12 / v14: Hook _roll() which is called inside DiceTerm.prototype.roll()
    if (typeof orig_roll === "function") {
      DiceTermClass.prototype._roll = async function (options = {}) {
        if (self._digitalBypassDepth === 0 && self.pendingPhysicalDice && self.pendingPhysicalDice.length > 0) {
          const val = self._consumePhysicalDie(this.faces);
          if (val !== null) {
            self._recordEvaluatedDie(true);
            console.log(`[DiceRecon] _roll() intercepted -> physical d${this.faces} result: ${val}`);
            return val;
          }
        }
        self._recordEvaluatedDie(false);
        return orig_roll.apply(this, arguments);
      };
    }

    // 2. Also hook roll() to guarantee results.push() across all Foundry versions
    DiceTermClass.prototype.roll = async function (options = {}) {
      if (typeof orig_roll === "function") {
        if (self._digitalBypassDepth === 0 && self.pendingPhysicalDice && self.pendingPhysicalDice.length > 0) {
          const res = await origRoll.apply(this, arguments);
          console.log(`[DiceRecon] Native roll() evaluated d${this.faces} = ${this.total} (results:`, this.results, ")");
          return res;
        }
        return origRoll.apply(this, arguments);
      }

      if (self._digitalBypassDepth === 0 && self.pendingPhysicalDice && self.pendingPhysicalDice.length > 0) {
        const val = self._consumePhysicalDie(this.faces);
        if (val !== null) {
          self._recordEvaluatedDie(true);
          console.log(`[DiceRecon] Direct roll() intercepted -> injecting physical d${this.faces} result: ${val}`);
          const rollResult = { result: val, active: true };
          this.results.push(rollResult);
          return rollResult;
        }
      }

      self._recordEvaluatedDie(false);
      return origRoll.apply(this, arguments);
    };

    DiceTermClass._diceReconHooked = true;
    console.log("[DiceRecon] Successfully hooked DiceTerm for native dialog fulfillment.");
  }

  /**
   * Intercepts Roll.prototype.evaluate across all roll classes (Foundry core Roll,
   * PF2e CheckRoll, PF2e DamageRoll, Alien RPG, macros, and direct clicks).
   */
  _hookRollEvaluate() {
    const rollClasses = new Set([
      typeof Roll !== "undefined" ? Roll : null,
      CONFIG.Dice?.rolls?.[0],
      ...(CONFIG.Dice?.rolls || []),
    ].filter(Boolean));

    for (const RollClass of rollClasses) {
      if (!RollClass || RollClass._diceReconHooked) continue;
      const self = this;
      const origEvaluate = RollClass.prototype.evaluate;
      if (typeof origEvaluate !== "function" || origEvaluate._diceReconHooked) continue;

      const hookedEvaluate = async function (options = {}) {
        // 1. Guard against recursive evaluation or nested sub-rolls inside an already tracked evaluation
        if (this._diceReconIntercepted || this._evaluated || self._evalStatsStack.length > 0) {
          return origEvaluate.apply(this, arguments);
        }

        // 2. Is module active for current user?
        if (!self.isModuleActiveForCurrentUser()) {
          self._pendingRollMeta = null;
          return origEvaluate.apply(this, arguments);
        }

        // 3. Is companion service connected? If offline, roll digitally without blocking
        if (!self.ws || self.ws.readyState !== WebSocket.OPEN) {
          self._pendingRollMeta = null;
          return origEvaluate.apply(this, arguments);
        }

        // 3b. Digital bypass for chat /roll, inline [[...]] chat rolls, and Simple Dice Roller
        if (self._shouldBypassForDigitalSource()) {
          self._pendingRollMeta = null;
          self._digitalBypassDepth += 1;
          try {
            return await origEvaluate.apply(this, arguments);
          } finally {
            self._digitalBypassDepth = Math.max(0, self._digitalBypassDepth - 1);
          }
        }

        // 4. Are there already pending physical dice? (From pre-roll buffer)
        if (self.pendingPhysicalDice && self.pendingPhysicalDice.length > 0) {
          const bufNeeded = self._extractDiceFromRoll(this);
          if (bufNeeded.some((r) => r.faces === 2)) {
            const { assigned, leftovers } = self._assignPhysicalPairs(
              self.pendingPhysicalDice.map((die) => ({ die, img: null })),
              bufNeeded
            );
            self.pendingPhysicalDice = [...assigned.map((p) => p.die), ...leftovers.map((p) => p.die)];
          }
          return self._evaluateWithTracking(this, origEvaluate, arguments);
        }

        // 5. Is another intercept prompt already running?
        if (self.waitingPrompt) {
          return origEvaluate.apply(this, arguments);
        }

        // 6. Is roll interception enabled in settings and physical mode active?
        const interceptEnabled = game.settings.get("dice-recon", "interceptDirectRolls") ?? true;
        if (!interceptEnabled || self.physicalDiceMode === false) {
          self._pendingRollMeta = null;
          return origEvaluate.apply(this, arguments);
        }

        // 9. Extract needed dice terms (handles core Roll, PF2e CheckRoll, PF2e DamageRoll, Alien RPG)
        const needed = self._extractDiceFromRoll(this);
        if (needed.length === 0) {
          // Roll has no supported physical dice (e.g. constant math "5 + 3" or digital-only dice like d3)
          self._pendingRollMeta = null;
          return origEvaluate.apply(this, arguments);
        }

        this._diceReconIntercepted = true;
        const rollInstance = this;
        const evalArgs = arguments;

        // 10. Pause evaluation and prompt user for physical tray roll!
        return new Promise((resolve, reject) => {
          self._showInterceptPrompt({
            roll: rollInstance,
            needed,
            evalArgs,
            onComplete: async (physicalDice, snapshots = [], dieSnaps = []) => {
              self.pendingPhysicalDice = [...physicalDice];
              let finalSnaps = snapshots;
              const snapMode = game.settings.get("dice-recon", "rollSnapshotMode") || "thumbnail";
              if (snapMode !== "off" && Array.isArray(dieSnaps) && dieSnaps.some(Boolean)) {
                const summary = physicalDice
                  .map((d) =>
                    d.assignedFaces === 2
                      ? `${d.type}=${d.value ?? d.val_str ?? "?"}→d2=${d.d2Value ?? self._mapPhysicalValueToD2(d)}`
                      : `${d.type}=${d.value ?? d.val_str ?? "?"}`
                  )
                  .join(" + ");
                const stitched = await self._stitchDieSnapshots(dieSnaps, summary);
                if (stitched) {
                  finalSnaps = [stitched];
                }
              }
              self._queueChatSnapshots(finalSnaps);
              try {
                const res = await self._evaluateWithTracking(rollInstance, origEvaluate, evalArgs);
                resolve(res);
              } catch (err) {
                reject(err);
              } finally {
                self.pendingPhysicalDice = null;
                self._updateStatus(self.isConnected);
              }
            },
            onSkip: async () => {
              self.pendingPhysicalDice = null;
              self._pendingChatSnapshots = null;
              self._pendingRollMeta = null;
              try {
                const res = await self._evaluateWithTracking(rollInstance, origEvaluate, evalArgs);
                resolve(res);
              } catch (err) {
                reject(err);
              } finally {
                self.pendingPhysicalDice = null;
                self._updateStatus(self.isConnected);
              }
            },
          });
        });
      };

      hookedEvaluate._diceReconHooked = true;
      RollClass.prototype.evaluate = hookedEvaluate;
      RollClass._diceReconHooked = true;
    }
    console.log("[DiceRecon] Successfully hooked Roll.prototype.evaluate across all roll classes.");
  }

  /**
   * Extracts an array of needed individual dice objects from a Roll instance.
   * Handles core Die terms, PF2e CheckRoll, PF2e DamageRoll (InstancePool),
   * and Alien RPG custom terms (AlienRPGBaseDie / AlienRPGStressDie).
   */
  _extractDiceFromRoll(roll) {
    const needed = [];
    if (!roll) return needed;

    // 1. Gather all dice terms: inspect roll.dice getter (present on core Roll and PF2e DamageRoll)
    let terms = [];
    try {
      if (Array.isArray(roll.dice) && roll.dice.length > 0) {
        terms = roll.dice;
      }
    } catch (_) {}

    // 2. Fallback: Recursively inspect roll.terms if roll.dice was empty
    if (terms.length === 0 && Array.isArray(roll.terms)) {
      const scan = (list) => {
        const out = [];
        for (const t of list) {
          if (!t) continue;
          const isDice =
            (foundry?.dice?.terms?.DiceTerm && t instanceof foundry.dice.terms.DiceTerm) ||
            (typeof DiceTerm !== "undefined" && t instanceof DiceTerm) ||
            t.faces !== undefined ||
            t.results !== undefined;
          if (isDice) {
            out.push(t);
          } else if (Array.isArray(t.dice) && t.dice.length > 0) {
            out.push(...t.dice);
          } else if (Array.isArray(t.rolls)) {
            for (const r of t.rolls) {
              if (Array.isArray(r.dice)) out.push(...r.dice);
              else if (Array.isArray(r.terms)) out.push(...scan(r.terms));
            }
          } else if (Array.isArray(t.terms)) {
            out.push(...scan(t.terms));
          }
        }
        return out;
      };
      terms = scan(roll.terms);
    }

    // 3. Fallback: Parse formula if still no terms found
    if (terms.length === 0 && roll.formula) {
      const diceRegex = /(\d*)d(\d+|[a-zA-Z]+)/gi;
      let match;
      while ((match = diceRegex.exec(roll.formula)) !== null) {
        const count = parseInt(match[1], 10) || 1;
        const faceStr = match[2];
        const lowerFace = String(faceStr || "").toLowerCase();
        const faces = lowerFace === "c" ? 2 : parseInt(faceStr, 10);
        const resolvedFaces = Number.isFinite(faces) && faces > 0 ? faces : 6;
        if (!this._isSupportedPhysicalFaces(resolvedFaces)) continue;

        let denomination = Number.isFinite(faces) && faces > 0 ? `d${faces}` : faceStr;
        let type = `d${resolvedFaces}`;
        let label = type;
        if (resolvedFaces === 2) label = "d2 (odd/even)";
        else if (denomination === "b") label = "Base (d6)";
        else if (denomination === "s") label = "Stress (d6)";

        for (let i = 0; i < count; i++) {
          needed.push({ type, faces: resolvedFaces, denomination, label });
        }
      }
      return needed;
    }

    // 4. Convert gathered terms into individual needed dice (skip unsupported digital-only faces like d3/d5, or d2 when set to digital)
    for (const term of terms) {
      const count = Number(term.number) || (term.results ? term.results.length : 1);
      const faces = Number(term.faces) || 6;
      if (!this._isSupportedPhysicalFaces(faces)) continue;

      const denomination =
        term.constructor?.DENOMINATION || term.denomination || (faces ? `d${faces}` : "d6");

      let type = `d${faces}`;
      let label = type;
      if (faces === 2) {
        label = "d2 (odd/even)";
      } else if (denomination === "b") {
        label = "Base (d6)";
      } else if (denomination === "s") {
        label = "Stress (d6)";
      }

      for (let i = 0; i < count; i++) {
        needed.push({
          type,
          faces,
          denomination,
          label,
        });
      }
    }
    return needed;
  }

  /**
   * Formats a friendly human-readable summary of required dice (e.g. "5 Base (d6) + 1 Stress (d6)").
   */
  _getDiceSummary(neededDice) {
    if (!neededDice || neededDice.length === 0) return "No dice";
    const groups = {};
    for (const d of neededDice) {
      const lbl = d.label || d.type || `d${d.faces}`;
      groups[lbl] = (groups[lbl] || 0) + 1;
    }
    return Object.entries(groups)
      .map(([lbl, count]) => `${count} ${lbl}`)
      .join(" + ");
  }

  /**
   * Displays the floating physical roll prompt HUD on screen and waits for tray scanner.
   */
  _showInterceptPrompt({ roll, needed, evalArgs, onComplete, onSkip }) {
    document.getElementById("dice-recon-intercept-hud")?.remove();

    this.requestRollEvaluation(60);

    const neededSummary = this._getDiceSummary(needed);
    let collectedDice = [];
    let collectedSnapshots = [];
    let collectedDieSnaps = [];
    let isCleanedUp = false;

    const hasD2Needed = needed.some((r) => r.faces === 2);
    const defaultPromptMsg = hasD2Needed
      ? "Roll your dice in the physical tray! (Any die works for d2: odd = 1, even = 2)"
      : "Roll your dice in the physical tray!";

    const hud = document.createElement("div");
    hud.id = "dice-recon-intercept-hud";
    hud.className = "dice-recon-intercept-hud";
    hud.innerHTML = `
      <div class="hud-header">
        <span class="hud-title">🎲 Physical Dice Roll</span>
        <span class="hud-timer">⏳ 60s</span>
      </div>
      <div class="hud-body">
        <div class="hud-formula">${escapeHtml(neededSummary)}</div>
        <div class="hud-prompt">${escapeHtml(defaultPromptMsg)}</div>
        <div class="dice-recon-collected-pills" id="dice-recon-intercept-pills"></div>
      </div>
      <div class="hud-actions">
        <button type="button" class="hud-btn hud-btn-scan">⚡ Scan Tray Now</button>
        <button type="button" class="hud-btn hud-btn-pad" style="display:none;">🎲 Submit Current (Pad Digital)</button>
        <button type="button" class="hud-btn hud-btn-skip">🎲 Roll Digitally (Skip)</button>
      </div>
    `;
    document.body.appendChild(hud);

    let timerSec = 60;
    const timerInterval = setInterval(() => {
      timerSec--;
      const timerEl = hud.querySelector(".hud-timer");
      if (timerEl) timerEl.textContent = `⏳ ${timerSec}s`;
      if (timerSec <= 0) {
        cleanup();
        onSkip();
      }
    }, 1000);

    const cleanup = () => {
      if (isCleanedUp) return;
      isCleanedUp = true;
      clearInterval(timerInterval);
      document.removeEventListener("keydown", onKeyDown);
      hud.remove();
      this.waitingPrompt = null;
      this.cancelRollEvaluation();
    };

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cleanup();
        onSkip();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    hud.querySelector(".hud-btn-scan")?.addEventListener("click", (e) => {
      e.preventDefault();
      this.triggerScan();
    });

    const padBtn = hud.querySelector(".hud-btn-pad");
    padBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      cleanup();
      onComplete(collectedDice, collectedSnapshots, collectedDieSnaps);
    });

    hud.querySelector(".hud-btn-skip")?.addEventListener("click", (e) => {
      e.preventDefault();
      cleanup();
      onSkip();
    });

    const renderPromptContent = () => {
      const pillsContainer = hud.querySelector("#dice-recon-intercept-pills");
      const promptText = hud.querySelector(".hud-prompt");
      if (!pillsContainer || !promptText) return;

      if (collectedDice.length > 0) {
        pillsContainer.innerHTML = collectedDice
          .map(
            (d) => `
            <span class="dice-recon-die-badge">
              <span class="badge-type">${escapeHtml(String(d.type || "").toUpperCase())}</span>
              <span class="badge-val">${escapeHtml(d.assignedFaces === 2 ? `${d.value}→d2:${d.d2Value ?? this._mapPhysicalValueToD2(d)}` : d.value)}</span>
            </span>
          `
          )
          .join("");

        const remainingNeeded = [...needed];
        for (const c of collectedDice) {
          let idx = -1;
          if (c.assignedFaces === 2) {
            idx = remainingNeeded.findIndex((r) => r.faces === 2);
          } else {
            idx = remainingNeeded.findIndex((r) => r.faces !== 2 && (r.faces === c.faces || r.type === c.type));
            if (idx === -1 && (c.type === "d10" || c.type === "d100")) {
              idx = remainingNeeded.findIndex((r) => r.faces === 100);
            }
          }
          if (idx !== -1) remainingNeeded.splice(idx, 1);
        }
        const remSummary = this._getDiceSummary(remainingNeeded);
        promptText.innerHTML = `⏳ Rolled <strong>${collectedDice.length} of ${needed.length}</strong>. Roll remaining: <strong>${escapeHtml(remSummary)}</strong>`;

        if (padBtn) padBtn.style.display = "inline-block";
      } else {
        pillsContainer.innerHTML = "";
        promptText.textContent = defaultPromptMsg;
        if (padBtn) padBtn.style.display = "none";
      }
    };

    this.waitingPrompt = {
      roll,
      evalArgs,
      resolve: onSkip,
      cleanup,
      onRollReceived: (rollData) => {
        const isSequential = game.settings.get("dice-recon", "defaultSequential") ?? true;
        const incoming = [...rollData.dice];
        const incomingSnaps = Array.isArray(rollData.die_snapshots) ? rollData.die_snapshots : [];
        const incomingPairs = incoming.map((die, idx) => ({
          die,
          img: incomingSnaps[idx] || null,
        }));
        const throwSnap = rollData.snapshot
          ? { img: rollData.snapshot, summary: rollData.summary || "" }
          : null;

        const buildSingleThrowResult = (pairs, reqList) => {
          const { assigned, leftovers } = this._assignPhysicalPairs(pairs, reqList);
          const orderedDice = [...assigned.map((p) => p.die), ...leftovers.map((p) => p.die)];
          const shouldFilterSnaps = pairs.length > reqList.length || reqList.some((r) => r.faces === 2);
          const matchedSnaps = shouldFilterSnaps
            ? assigned.map((p) => p.img).filter(Boolean)
            : [];
          return { orderedDice, matchedSnaps };
        };

        if (!isSequential) {
          cleanup();
          const { orderedDice, matchedSnaps } = buildSingleThrowResult(incomingPairs, needed);
          onComplete(orderedDice, throwSnap ? [throwSnap] : [], matchedSnaps);
          return;
        }

        if (collectedDice.length === 0 && incoming.length >= needed.length) {
          cleanup();
          const { orderedDice, matchedSnaps } = buildSingleThrowResult(incomingPairs, needed);
          onComplete(orderedDice, throwSnap ? [throwSnap] : [], matchedSnaps);
          return;
        }

        if (throwSnap && collectedSnapshots.length < MAX_SNAPSHOTS_PER_ROLL) {
          collectedSnapshots.push(throwSnap);
        }

        let newPairsFromThrow = [...incomingPairs];
        if (collectedDice.length > 0 && incomingPairs.length > collectedDice.length) {
          const tempCollected = [...collectedDice];
          const filteredIncoming = [];
          for (const item of incomingPairs) {
            const prevIdx = tempCollected.findIndex(
              (c) => c.type === item.die.type && c.value === item.die.value
            );
            if (prevIdx !== -1) {
              tempCollected.splice(prevIdx, 1);
            } else {
              filteredIncoming.push(item);
            }
          }
          if (filteredIncoming.length > 0) {
            newPairsFromThrow = filteredIncoming;
          }
        }

        const remainingNeeded = [...needed];
        for (const c of collectedDice) {
          let idx = -1;
          if (c.assignedFaces === 2) {
            idx = remainingNeeded.findIndex((r) => r.faces === 2);
          } else {
            idx = remainingNeeded.findIndex((r) => r.faces !== 2 && (r.faces === c.faces || r.type === c.type));
            if (idx === -1 && (c.type === "d10" || c.type === "d100")) {
              idx = remainingNeeded.findIndex((r) => r.faces === 100);
            }
          }
          if (idx !== -1) remainingNeeded.splice(idx, 1);
        }

        const { assigned, remainingNeeded: afterRem, leftovers } = this._assignPhysicalPairs(
          newPairsFromThrow,
          remainingNeeded
        );
        for (const item of assigned) {
          collectedDice.push(item.die);
          if (item.img) collectedDieSnaps.push(item.img);
        }
        for (const item of leftovers) {
          if (afterRem.length > 0) {
            afterRem.splice(0, 1);
            collectedDice.push(item.die);
            if (item.img) collectedDieSnaps.push(item.img);
          } else {
            collectedDice.push(item.die);
          }
        }

        if (afterRem.length === 0 || collectedDice.length >= needed.length) {
          cleanup();
          onComplete(collectedDice, collectedSnapshots, collectedDieSnaps);
        } else {
          this.requestRollEvaluation(60);
          renderPromptContent();
        }
      },
    };
  }

  async _handleRollEvent(rawData) {
    if (!this.isModuleActiveForCurrentUser()) return;
    const data = this._sanitizeRollEvent(rawData);
    if (!data) {
      return;
    }

    console.log("[DiceRecon] Physical roll detected by tray scanner:", data);

    // 1. If a direct roll intercept prompt is active, fulfill it!
    if (this.waitingPrompt) {
      console.log("[DiceRecon] Passing physical roll to active intercept prompt:", data.summary);
      this.waitingPrompt.onRollReceived(data);
      return;
    }

    const wasShortcutArmed = this._standbyShortcutArmed;
    this._clearStandbyShortcutState();

    // 2. In On-Demand mode, ignore unsolicited rolls (e.g. desktop app "Scan Now" or "Test Detection")
    //    unless Foundry explicitly armed a standby roll via the configured shortcut key.
    const evalMode = game.settings.get("dice-recon", "evalMode") || "on_demand";
    if (evalMode === "on_demand" && !wasShortcutArmed) {
      console.log("[DiceRecon] Ignoring unrequested roll in On-Demand mode:", data.summary);
      return;
    }

    // 2b. Standby Roll Shortcut (e.g. pressing R): immediately disarm the companion camera
    //     back to Standby and do NOT buffer these already-posted standalone dice into
    //     pendingPhysicalDice (which left the pill on "Dice Tray: X buffered" and hijacked
    //     subsequent sheet rolls).
    if (wasShortcutArmed) {
      clearTimeout(this._pendingDiceTimer);
      this.pendingPhysicalDice = null;
      this._bufferedPreRollSnapshots = [];
      if (evalMode === "on_demand") {
        this.cancelRollEvaluation();
      }
      this._updateStatus(this.isConnected);
    } else {
      // 3. Pre-Roll Buffer (Continuous mode): Store physical dice (and snapshot) so next
      //    sheet click consumes them immediately
      this.pendingPhysicalDice = [...data.dice];
      this._bufferedPreRollSnapshots = data.snapshot
        ? [{ img: data.snapshot, summary: data.summary || "" }]
        : [];
      clearTimeout(this._pendingDiceTimer);
      this._pendingDiceTimer = setTimeout(() => {
        this.pendingPhysicalDice = null;
        this._bufferedPreRollSnapshots = [];
        this._updateStatus(this.isConnected);
      }, 20000);
      this._updateStatus(this.isConnected);
    }

    // 4. Standalone Roll: Post to chat if autoPost is enabled OR user explicitly armed via standby shortcut
    const autoPost = game.settings.get("dice-recon", "autoPost");
    if (!autoPost && !wasShortcutArmed) {
      ui.notifications?.info(`Physical roll detected: ${data.summary} = ${data.total}`);
      return;
    }

    const snapMode = game.settings.get("dice-recon", "rollSnapshotMode") || "thumbnail";
    const standaloneSnapshots =
      snapMode !== "off" && data.snapshot
        ? [{ img: data.snapshot, summary: data.summary || "" }]
        : [];

    const whisperGM = game.settings.get("dice-recon", "whisperGM");
    const whisper = whisperGM ? ChatMessage.getWhisperRecipients("GM") : [];
    const flavor = game.settings.get("dice-recon", "flavorText") || "🎲 Physical Dice Tray Roll";

    if (CONFIG.sounds?.dice) {
      try {
        AudioHelper.play({ src: CONFIG.sounds.dice });
      } catch (_) {}
    }

    // Attempt Native Foundry Roll Object (reconstructed strictly from sanitized whitelisted dice)
    let roll = null;
    try {
      const formula = data.dice.map((d) => `1${d.type}`).join(" + ");
      roll = new Roll(formula);

      const DiceTermClass = foundry?.dice?.terms?.DiceTerm ?? (typeof DiceTerm !== "undefined" ? DiceTerm : null);

      let dieIdx = 0;
      for (const term of roll.terms) {
        const isDice = DiceTermClass ? term instanceof DiceTermClass : term.results !== undefined;
        if (isDice && data.dice && data.dice[dieIdx]) {
          const d = data.dice[dieIdx];
          term.results = [{ result: d.value, active: true }];
          term._evaluated = true;
          dieIdx++;
        }
      }
      roll._evaluated = true;
      roll._total = data.total;
      roll._diceReconHasPhysical = true;
      roll._diceReconFullyPhysical = true;
      roll.options = {
        ...(roll.options || {}),
        _diceReconHasPhysical: true,
        _diceReconFullyPhysical: true,
      };
    } catch (err) {
      console.warn("[DiceRecon] Could not construct native Roll object, will use ChatMessage fallback:", err);
      roll = null;
    }

    if (roll) {
      try {
        await roll.toMessage({
          speaker: ChatMessage.getSpeaker(),
          flavor: `${escapeHtml(flavor)} (${escapeHtml(data.summary)})`,
          whisper: whisper,
          flags: {
            "dice-recon": {
              physical: true,
              fullyPhysical: true,
              rollId: data.roll_id,
              timestamp: data.timestamp,
              dice: data.dice,
              total: data.total,
              ...(standaloneSnapshots.length > 0 ? { snapshots: standaloneSnapshots } : {}),
            },
          },
        });
        console.log(`[DiceRecon] Successfully posted standalone roll to chat: ${data.summary} = ${data.total}`);
        return;
      } catch (err) {
        console.warn("[DiceRecon] roll.toMessage() failed, using ChatMessage.create fallback:", err);
      }
    }

    // Fallback: Post formatted chat card (all fields strictly escaped)
    try {
      const dicePillsHtml = data.dice
        .map(
          (d) => `
        <span style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;margin:2px;background:#1e293b;border:1px solid #3b82f6;border-radius:6px;font-family:monospace;">
          <span style="color:#60a5fa;font-size:0.8em;font-weight:bold;">${escapeHtml(d.type.toUpperCase())}</span>
          <span style="color:#ffffff;font-size:1.1em;font-weight:bold;">${escapeHtml(d.val_str)}</span>
        </span>
      `
        )
        .join("");

      const messageContent = `
        <div class="dice-roll dice-recon-roll">
          <div class="dice-result">
            <div class="dice-formula" style="font-family:monospace;color:#94a3b8;font-size:0.85em;margin-bottom:6px;">
              ${escapeHtml(data.summary)}
            </div>
            <div class="dice-recon-pills" style="display:flex;flex-wrap:wrap;gap:4px;margin:6px 0;">
              ${dicePillsHtml}
            </div>
            <h4 class="dice-total" style="font-size:2em;font-weight:900;color:#f59e0b;margin:8px 0 0 0;text-align:center;">
              ${escapeHtml(data.total)}
            </h4>
          </div>
        </div>
      `;

      const chatData = {
        speaker: ChatMessage.getSpeaker(),
        flavor: escapeHtml(flavor),
        whisper: whisper,
        content: messageContent,
        flags: {
          "dice-recon": {
            physical: true,
            fullyPhysical: true,
            rollId: data.roll_id,
            timestamp: data.timestamp,
            dice: data.dice,
            total: data.total,
            ...(standaloneSnapshots.length > 0 ? { snapshots: standaloneSnapshots } : {}),
          },
        },
      };

      if (CONST?.CHAT_MESSAGE_STYLES?.OTHER !== undefined) {
        chatData.style = CONST.CHAT_MESSAGE_STYLES.OTHER;
      } else if (CONST?.CHAT_MESSAGE_TYPES?.OTHER !== undefined) {
        chatData.type = CONST.CHAT_MESSAGE_TYPES.OTHER;
      }

      await ChatMessage.create(chatData);
      console.log(`[DiceRecon] Successfully posted fallback chat card: ${data.summary} = ${data.total}`);
    } catch (createErr) {
      console.error("[DiceRecon] Critical: ChatMessage.create failed to post roll:", createErr);
    }
  }

  /**
   * Stitches an array of per-die transparent WebP data URIs onto a single compact transparent
   * canvas using the same balanced grid layout as the companion service, so sequential throws
   * and single-throw rolls produce identical chat cards.
   */
  async _stitchDieSnapshots(dieUris, summary = "") {
    const valid = (Array.isArray(dieUris) ? dieUris : [])
      .map((u) => sanitizeSnapshotUri(u))
      .filter(Boolean)
      .slice(0, MAX_DICE_PER_ROLL);

    if (valid.length === 0) return null;
    if (valid.length === 1) {
      return { img: valid[0], summary: String(summary || "").slice(0, 120) };
    }

    try {
      const imgs = await Promise.all(
        valid.map(
          (src) =>
            new Promise((resolve, reject) => {
              const img = new Image();
              img.onload = () => resolve(img);
              img.onerror = reject;
              img.src = src;
            })
        )
      );

      const n = imgs.length;
      const cols = n <= 3 ? n : n === 4 ? 2 : n <= 9 ? 3 : n <= 16 ? 4 : 5;
      const gap = 10;
      const outerPad = 6;

      const rows = [];
      for (let i = 0; i < n; i += cols) {
        rows.push(imgs.slice(i, i + cols));
      }

      const rowWidths = rows.map(
        (row) => row.reduce((acc, im) => acc + (im.naturalWidth || im.width), 0) + gap * Math.max(0, row.length - 1)
      );
      const rowHeights = rows.map((row) =>
        Math.max(...row.map((im) => im.naturalHeight || im.height))
      );

      const maxRowW = Math.max(...rowWidths);
      const canvasW = maxRowW + outerPad * 2;
      const canvasH = rowHeights.reduce((a, b) => a + b, 0) + gap * Math.max(0, rows.length - 1) + outerPad * 2;
      if (canvasW <= 0 || canvasH <= 0) return null;

      const canvas = document.createElement("canvas");
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.clearRect(0, 0, canvasW, canvasH);

      let yCursor = outerPad;
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        const rw = rowWidths[r];
        const rh = rowHeights[r];
        let xCursor = outerPad + Math.floor((maxRowW - rw) / 2);
        for (const im of row) {
          const w = im.naturalWidth || im.width;
          const h = im.naturalHeight || im.height;
          const ty = yCursor + Math.floor((rh - h) / 2);
          ctx.drawImage(im, xCursor, ty, w, h);
          xCursor += w + gap;
        }
        yCursor += rh + gap;
      }

      const stitchedUri = sanitizeSnapshotUri(canvas.toDataURL("image/webp", 0.84));
      if (!stitchedUri) return null;
      return { img: stitchedUri, summary: String(summary || "").slice(0, 120) };
    } catch (err) {
      console.warn("[DiceRecon] Could not stitch sequential die snapshots on canvas:", err);
      return null;
    }
  }

  /**
   * Queues sanitized WebP snapshots from an intercepted physical roll so the next
   * roll ChatMessage created by this user receives them via preCreateChatMessage.
   */
  _queueChatSnapshots(rawSnapshots) {
    const snapMode = game.settings.get("dice-recon", "rollSnapshotMode") || "thumbnail";
    if (snapMode === "off") {
      this._pendingChatSnapshots = null;
      return;
    }
    const clean = sanitizeSnapshotList(rawSnapshots);
    if (clean.length === 0) {
      this._pendingChatSnapshots = null;
      return;
    }
    this._pendingChatSnapshots = {
      snapshots: clean,
      expiresAt: Date.now() + 15000,
    };
  }

  _rollHasDice(roll) {
    if (!roll || typeof roll !== "object") return false;
    try {
      if (Array.isArray(roll.dice) && roll.dice.length > 0) return true;
    } catch (_) {}
    const scanTerms = (list) => {
      if (!Array.isArray(list)) return false;
      for (const t of list) {
        if (!t || typeof t !== "object") continue;
        if (t.faces !== undefined || (Array.isArray(t.results) && t.results.length > 0)) return true;
        if (Array.isArray(t.dice) && t.dice.length > 0) return true;
        if (Array.isArray(t.rolls) && t.rolls.some((r) => this._rollHasDice(r))) return true;
        if (Array.isArray(t.terms) && scanTerms(t.terms)) return true;
      }
      return false;
    };
    return scanTerms(roll.terms);
  }

  _extractMessageRolls(message, data) {
    const raw =
      (Array.isArray(message?.rolls) && message.rolls.length > 0 ? message.rolls : null) ??
      (Array.isArray(data?.rolls) && data.rolls.length > 0 ? data.rolls : []);
    const out = [];
    for (const item of raw) {
      if (!item) continue;
      if (typeof item === "string") {
        try {
          const parsed = JSON.parse(item);
          if (parsed && typeof parsed === "object") out.push(parsed);
        } catch (_) {}
      } else if (typeof item === "object") {
        out.push(item);
      }
    }
    return out;
  }

  /**
   * Hooks ChatMessage creation (for intercepted system rolls) and chat rendering
   * (for all players & GM across Foundry v11-v14) to attach physical roll flags and snapshots.
   */
  _hookChatSnapshots() {
    if (DiceReconClient._chatHooksInstalled) return;
    DiceReconClient._chatHooksInstalled = true;

    Hooks.on("preCreateChatMessage", (message, data, options, userId) => {
      try {
        if (userId && game.user?.id && userId !== game.user.id) return;

        // Only process messages that carry dice rolls (avoid touching unrelated chat text)
        const hasRolls =
          (Array.isArray(message?.rolls) && message.rolls.length > 0) ||
          (Array.isArray(data?.rolls) && data.rolls.length > 0) ||
          Boolean(message?.isRoll);
        if (!hasRolls) return;

        const existingFlags = message?.flags?.["dice-recon"] ?? data?.flags?.["dice-recon"] ?? {};
        const updates = {};

        // 1. Determine physical / fullyPhysical status (works even if rollSnapshotMode is "off")
        if (typeof existingFlags.fullyPhysical !== "boolean") {
          const msgRolls = this._extractMessageRolls(message, data);
          const diceRolls = msgRolls.filter((r) => this._rollHasDice(r));
          const hasRollTracking = diceRolls.some(
            (r) =>
              typeof r?.options?._diceReconFullyPhysical === "boolean" ||
              typeof r?._diceReconFullyPhysical === "boolean"
          );

          let isPhysical = false;
          let fullyPhysical = false;
          if (hasRollTracking && diceRolls.length > 0) {
            isPhysical = diceRolls.some((r) =>
              Boolean(
                r?.options?._diceReconHasPhysical ??
                  r?._diceReconHasPhysical ??
                  r?.options?._diceReconFullyPhysical ??
                  r?._diceReconFullyPhysical
              )
            );
            fullyPhysical = diceRolls.every((r) =>
              Boolean(r?.options?._diceReconFullyPhysical ?? r?._diceReconFullyPhysical)
            );
            this._pendingRollMeta = null;
          } else if (this._pendingRollMeta) {
            if (Date.now() <= this._pendingRollMeta.expiresAt) {
              isPhysical = Boolean(this._pendingRollMeta.physical);
              fullyPhysical = Boolean(this._pendingRollMeta.fullyPhysical);
            }
            this._pendingRollMeta = null;
          }

          if (isPhysical) {
            updates.physical = true;
            updates.fullyPhysical = fullyPhysical;
          }
        }

        // 2. Attach queued roll snapshots if not already attached (e.g. by standalone roll)
        const pendingSnaps = this._pendingChatSnapshots;
        if (pendingSnaps) {
          if (Date.now() > pendingSnaps.expiresAt) {
            this._pendingChatSnapshots = null;
          } else if (!Array.isArray(existingFlags.snapshots) || existingFlags.snapshots.length === 0) {
            updates.physical = true;
            updates.snapshots = pendingSnaps.snapshots;
            this._pendingChatSnapshots = null;
          }
        }

        if (Object.keys(updates).length === 0) return;

        if (typeof message?.updateSource === "function") {
          const sourceUpdates = {};
          for (const [k, v] of Object.entries(updates)) {
            sourceUpdates[`flags.dice-recon.${k}`] = v;
          }
          message.updateSource(sourceUpdates);
        } else if (data) {
          data.flags = data.flags || {};
          data.flags["dice-recon"] = {
            ...(data.flags["dice-recon"] || {}),
            ...updates,
          };
        }
      } catch (err) {
        console.warn("[DiceRecon] Failed to attach roll flags/snapshots in preCreateChatMessage:", err);
      }
    });

    const onRender = (message, html) => {
      try {
        const rootEl = html instanceof HTMLElement ? html : html?.[0];
        if (rootEl) {
          this._renderMessageSnapshots(message, rootEl);
        }
      } catch (err) {
        console.warn("[DiceRecon] Error rendering roll snapshot in chat card:", err);
      }
    };

    // Compatible with Foundry v11/v12 (renderChatMessage) and v13/v14 (renderChatMessageHTML)
    Hooks.on("renderChatMessageHTML", onRender);
    Hooks.on("renderChatMessage", onRender);
  }

  _isBypassDiceSoNiceEnabled() {
    try {
      return Boolean(game.settings.get("dice-recon", "bypassDiceSoNice") ?? true);
    } catch (_) {
      return true;
    }
  }

  _isRollFullyPhysical(roll) {
    if (!roll || typeof roll !== "object") return false;
    return roll._diceReconFullyPhysical === true || roll.options?._diceReconFullyPhysical === true;
  }

  _shouldBypassDsn(messageId = null, roll = null) {
    if (!this._isBypassDiceSoNiceEnabled()) return false;
    if (messageId) {
      const msg = game.messages?.get(messageId);
      const flagVal = msg?.flags?.["dice-recon"]?.fullyPhysical;
      if (typeof flagVal === "boolean") {
        return flagVal;
      }
    }
    if (roll && this._isRollFullyPhysical(roll)) {
      return true;
    }
    return false;
  }

  /**
   * Hooks Dice So Nice on all clients so 3D animations are skipped for rolls that were
   * 100% physically handled by Dice Recon (while digital or partially padded rolls still animate).
   */
  _hookDiceSoNice() {
    if (DiceReconClient._dsnHooksInstalled) return;
    DiceReconClient._dsnHooksInstalled = true;

    const onDsnMessagePreProcess = (messageId, interception) => {
      try {
        if (!this._shouldBypassDsn(messageId)) return;
        if (interception && typeof interception === "object") {
          interception.willTrigger3DRoll = false;
        }
        console.log(`[DiceRecon] Bypassed Dice So Nice animation for fully physical roll (message ${messageId}).`);
      } catch (err) {
        console.warn("[DiceRecon] Error in Dice So Nice pre-process hook:", err);
      }
    };

    // DSN v5.1+ uses diceSoNiceMessagePreProcess; earlier v5/v4 builds used diceSoNiceMessageProcessed
    Hooks.on("diceSoNiceMessagePreProcess", onDsnMessagePreProcess);
    Hooks.on("diceSoNiceMessageProcessed", onDsnMessagePreProcess);

    // Fallback for DSN v4.x or systems/modules invoking game.dice3d.showForRoll directly
    const wrapDice3d = (dice3d) => {
      if (!dice3d || typeof dice3d.showForRoll !== "function" || dice3d._diceReconWrapped) return;
      const self = this;
      const origShowForRoll = dice3d.showForRoll;
      dice3d.showForRoll = async function (roll, user, synchronize, whisper, blind, chatMessageID) {
        if (self._shouldBypassDsn(chatMessageID, roll)) {
          console.log(
            `[DiceRecon] Bypassed game.dice3d.showForRoll for fully physical roll${chatMessageID ? ` (message ${chatMessageID})` : ""}.`
          );
          return false;
        }
        return origShowForRoll.apply(this, arguments);
      };
      dice3d._diceReconWrapped = true;
      console.log("[DiceRecon] Installed Dice So Nice bypass integration.");
    };

    if (game.dice3d) {
      wrapDice3d(game.dice3d);
    }
    Hooks.on("diceSoNiceReady", (dice3d) => wrapDice3d(dice3d || game.dice3d));
  }

  /**
   * Injects Dice Recon roll snapshot thumbnail(s) into a rendered ChatMessage element.
   */
  _renderMessageSnapshots(message, rootEl) {
    const mode = game.settings.get("dice-recon", "rollSnapshotMode") || "thumbnail";
    if (mode === "off") return;
    if (rootEl.querySelector(".dice-recon-chat-snapshots")) return;

    const rawSnaps = message?.flags?.["dice-recon"]?.snapshots;
    const snapshots = sanitizeSnapshotList(rawSnaps);
    if (snapshots.length === 0) return;

    const targetContainer = rootEl.querySelector(".message-content") || rootEl;
    const wrap = document.createElement("div");
    wrap.className = `dice-recon-chat-snapshots mode-${mode} ${snapshots.length > 1 ? "multi-throw" : "single-throw"}`;

    const header = document.createElement("div");
    header.className = "dice-recon-snap-header";
    header.textContent =
      snapshots.length > 1
        ? `📷 Physical Roll (${snapshots.length} throws)`
        : "📷 Physical Roll";
    wrap.appendChild(header);

    const grid = document.createElement("div");
    grid.className = "dice-recon-snap-grid";

    snapshots.forEach((snap, idx) => {
      const card = document.createElement("div");
      card.setAttribute("role", "button");
      card.tabIndex = 0;
      card.className = "dice-recon-snap-card";
      card.title = snap.summary
        ? `Throw ${idx + 1}: ${snap.summary} — Click to enlarge`
        : `Physical Roll${snapshots.length > 1 ? ` #${idx + 1}` : ""} — Click to enlarge`;

      const img = document.createElement("img");
      img.src = snap.img;
      img.alt = snap.summary || `Dice Recon roll snapshot ${idx + 1}`;
      img.loading = "lazy";
      card.appendChild(img);

      if (snapshots.length > 1) {
        const badge = document.createElement("span");
        badge.className = "dice-recon-snap-badge";
        badge.textContent = `#${idx + 1}`;
        card.appendChild(badge);
      }

      const openLightbox = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._openSnapshotLightbox(snapshots, idx);
      };
      card.addEventListener("click", openLightbox);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          openLightbox(e);
        }
      });

      grid.appendChild(card);
    });

    wrap.appendChild(grid);
    targetContainer.appendChild(wrap);
  }

  /**
   * Displays a clean full-size lightbox for one or more WebP roll snapshots (supports Prev/Next & Esc).
   */
  _openSnapshotLightbox(snapshots, startIdx = 0) {
    document.getElementById("dice-recon-snapshot-lightbox")?.remove();
    let curIdx = Math.max(0, Math.min(snapshots.length - 1, startIdx));

    const overlay = document.createElement("div");
    overlay.id = "dice-recon-snapshot-lightbox";
    overlay.className = "dice-recon-lightbox";

    const box = document.createElement("div");
    box.className = "dice-recon-lightbox-box";

    const imgEl = document.createElement("img");
    imgEl.className = "dice-recon-lightbox-img";

    const footer = document.createElement("div");
    footer.className = "dice-recon-lightbox-footer";

    const caption = document.createElement("span");
    caption.className = "dice-recon-lightbox-caption";

    const nav = document.createElement("div");
    nav.className = "dice-recon-lightbox-nav";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "dice-recon-lb-btn";
    prevBtn.textContent = "◀ Prev";

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "dice-recon-lb-btn";
    nextBtn.textContent = "Next ▶";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "dice-recon-lb-btn close";
    closeBtn.textContent = "✕ Close";

    const close = () => {
      document.removeEventListener("keydown", onKey);
      overlay.remove();
    };

    const render = () => {
      const s = snapshots[curIdx];
      imgEl.src = s.img;
      const prefix = snapshots.length > 1 ? `Throw ${curIdx + 1}/${snapshots.length}` : "Physical Roll";
      caption.textContent = s.summary ? `${prefix} — ${s.summary}` : prefix;
      prevBtn.style.display = snapshots.length > 1 ? "inline-flex" : "none";
      nextBtn.style.display = snapshots.length > 1 ? "inline-flex" : "none";
      prevBtn.disabled = curIdx <= 0;
      nextBtn.disabled = curIdx >= snapshots.length - 1;
    };

    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "ArrowLeft" && curIdx > 0) {
        curIdx--;
        render();
      } else if (e.key === "ArrowRight" && curIdx < snapshots.length - 1) {
        curIdx++;
        render();
      }
    };

    prevBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (curIdx > 0) {
        curIdx--;
        render();
      }
    });
    nextBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (curIdx < snapshots.length - 1) {
        curIdx++;
        render();
      }
    });
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      close();
    });
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
    document.addEventListener("keydown", onKey);

    nav.appendChild(prevBtn);
    nav.appendChild(nextBtn);
    nav.appendChild(closeBtn);
    footer.appendChild(caption);
    footer.appendChild(nav);
    box.appendChild(imgEl);
    box.appendChild(footer);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    render();
  }
}

// Foundry VTT Init Hook — register configurable keybindings (must run in init, before ready)
Hooks.once("init", () => {
  if (!game?.keybindings?.register) return;
  game.keybindings.register("dice-recon", "armTrayRoll", {
    name: "Arm Physical Dice Tray (Standby Roll)",
    hint: "When Dice Recon is in Standby mode, press this key to arm the camera for 60s and send whatever is rolled to Foundry chat. Press again to cancel.",
    editable: [{ key: "KeyR" }],
    onDown: () => {
      if (!window.diceRecon) return false;
      return window.diceRecon.triggerStandbyRollShortcut();
    },
    restricted: false,
    precedence: CONST?.KEYBINDING_PRECEDENCE?.NORMAL ?? 0,
  });
});

// Foundry VTT Ready Hook
Hooks.once("ready", () => {
  window.diceRecon = new DiceReconClient();
  window.diceRecon.init();
});

// Re-inject status pill if chat tab re-renders
Hooks.on("renderChatLog", () => {
  if (window.diceRecon) {
    window.diceRecon._createStatusPill();
  }
});
