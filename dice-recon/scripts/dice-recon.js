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
const MAX_DICE_PER_ROLL = 50;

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
    this.waitingDialog = null;
    this.waitingPrompt = null;
    this.physicalDiceMode = true;
    this._skipNextIntercept = false;
    this.pendingPhysicalDice = null;
    this._pendingDiceTimer = null;
  }

  init() {
    this._registerSettings();
    this._hookDiceTerm();
    this._hookRollEvaluate();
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

    // 6. Dialog Physical Roll Button Toggle (Legacy)
    game.settings.register("dice-recon", "enableLegacyDialogButton", {
      name: "Show Injected Physical Roll Button in Dialogs (Legacy)",
      hint: "Legacy mode: Injects a secondary 'Roll Physical Dice' button directly into dialogs. When disabled (default & recommended), all rolls in Pathfinder 2e, Alien RPG, and other systems are captured cleanly via the universal roll prompt hook.",
      scope: "client",
      config: true,
      type: Boolean,
      default: false,
    });

    // 7. Whisper to GM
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
      this.waitingDialog = null;
    }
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
    for (const d of raw.dice.slice(0, MAX_DICE_PER_ROLL)) {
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
    }
    if (cleanDice.length === 0) return null;

    const total = cleanDice.reduce((acc, d) => acc + d.value, 0);
    const formula = cleanDice.map((d) => `1${d.type}`).join(" + ");
    const summary = cleanDice.map((d) => `${d.type}=${d.value}`).join(" + ");
    const rollId = String(raw.roll_id || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || `roll_${Date.now()}`;
    const ts = Number.isFinite(Number(raw.timestamp)) ? Number(raw.timestamp) : Date.now() / 1000;

    return {
      event: "roll",
      roll_id: rollId,
      timestamp: ts,
      dice: cleanDice,
      total,
      formula,
      summary,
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
            if (data.state === "DORMANT" && data.reason === "timeout") {
              if (this.waitingDialog) {
                ui.notifications?.warn("Dice Recon: Roll detection timed out. Click Scan Tray Now or roll again.");
              }
              if (this.waitingPrompt) {
                ui.notifications?.warn("Dice Recon: Tray roll timed out. Rolled digitally.");
                const prompt = this.waitingPrompt;
                prompt.cleanup();
                prompt.resolve();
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

    let matchIdx = this.pendingPhysicalDice.findIndex((d) => {
      let f = d.faces || 20;
      if (d.type === "d4") f = 4;
      else if (d.type === "d6") f = 6;
      else if (d.type === "d8") f = 8;
      else if (d.type === "d10") f = 10;
      else if (d.type === "d100") f = 100;
      else if (d.type === "d12") f = 12;
      else if (d.type === "d20") f = 20;
      return f === faces;
    });

    if (matchIdx === -1 && faces === 100) {
      matchIdx = this.pendingPhysicalDice.findIndex((d) => d.type === "d10" || d.type === "d100");
    }

    if (matchIdx === -1) {
      // Return null so unfulfilled dice are cleanly padded with digital PRNG
      return null;
    }

    const physical = this.pendingPhysicalDice.splice(matchIdx, 1)[0];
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
        if (self.pendingPhysicalDice && self.pendingPhysicalDice.length > 0) {
          const val = self._consumePhysicalDie(this.faces);
          if (val !== null) {
            console.log(`[DiceRecon] _roll() intercepted -> physical d${this.faces} result: ${val}`);
            return val;
          }
        }
        return orig_roll.apply(this, arguments);
      };
    }

    // 2. Also hook roll() to guarantee results.push() across all Foundry versions
    DiceTermClass.prototype.roll = async function (options = {}) {
      if (self.pendingPhysicalDice && self.pendingPhysicalDice.length > 0) {
        if (typeof orig_roll === "function") {
          const res = await origRoll.apply(this, arguments);
          console.log(`[DiceRecon] Native roll() evaluated d${this.faces} = ${this.total} (results:`, this.results, ")");
          return res;
        }

        const val = self._consumePhysicalDie(this.faces);
        if (val !== null) {
          console.log(`[DiceRecon] Direct roll() intercepted -> injecting physical d${this.faces} result: ${val}`);
          const rollResult = { result: val, active: true };
          this.results.push(rollResult);
          return rollResult;
        }
      }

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
        // 1. Guard against recursive evaluation
        if (this._diceReconIntercepted || this._evaluated) {
          return origEvaluate.apply(this, arguments);
        }

        // 2. Is module active for current user?
        if (!self.isModuleActiveForCurrentUser()) {
          return origEvaluate.apply(this, arguments);
        }

        // 3. Is companion service connected? If offline, roll digitally without blocking
        if (!self.ws || self.ws.readyState !== WebSocket.OPEN) {
          return origEvaluate.apply(this, arguments);
        }

        // 4. Was this roll triggered by clicking a digital button in an open dialog?
        if (self._skipNextIntercept) {
          self._skipNextIntercept = false;
          return origEvaluate.apply(this, arguments);
        }

        // 5. Are there already pending physical dice? (From dialog or pre-roll buffer)
        if (self.pendingPhysicalDice && self.pendingPhysicalDice.length > 0) {
          return origEvaluate.apply(this, arguments);
        }

        // 6. Is an active waiting dialog currently open?
        if (self.waitingDialog) {
          return origEvaluate.apply(this, arguments);
        }

        // 7. Is another intercept prompt already running?
        if (self.waitingPrompt) {
          return origEvaluate.apply(this, arguments);
        }

        // 8. Is roll interception enabled in settings and physical mode active?
        const interceptEnabled = game.settings.get("dice-recon", "interceptDirectRolls") ?? true;
        if (!interceptEnabled || self.physicalDiceMode === false) {
          return origEvaluate.apply(this, arguments);
        }

        // 9. Extract needed dice terms (handles core Roll, PF2e CheckRoll, PF2e DamageRoll, Alien RPG)
        const needed = self._extractDiceFromRoll(this);
        if (needed.length === 0) {
          // Roll has no dice (e.g. constant math "5 + 3")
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
            onComplete: async (physicalDice) => {
              self.pendingPhysicalDice = [...physicalDice];
              try {
                const res = await origEvaluate.apply(rollInstance, evalArgs);
                resolve(res);
              } catch (err) {
                reject(err);
              }
            },
            onSkip: async () => {
              self.pendingPhysicalDice = null;
              try {
                const res = await origEvaluate.apply(rollInstance, evalArgs);
                resolve(res);
              } catch (err) {
                reject(err);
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
        const faces = parseInt(faceStr, 10);
        let denomination = faces ? `d${faces}` : faceStr;
        let type = faces ? `d${faces}` : `d6`;
        let label = type;
        if (denomination === "b") label = "Base (d6)";
        else if (denomination === "s") label = "Stress (d6)";

        for (let i = 0; i < count; i++) {
          needed.push({ type, faces: faces || 6, denomination, label });
        }
      }
      return needed;
    }

    // 4. Convert gathered terms into individual needed dice
    for (const term of terms) {
      const count = Number(term.number) || (term.results ? term.results.length : 1);
      const faces = Number(term.faces) || 6;
      const denomination =
        term.constructor?.DENOMINATION || term.denomination || (faces ? `d${faces}` : "d6");

      let type = `d${faces}`;
      let label = type;
      if (denomination === "b") {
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
    let isCleanedUp = false;

    const hud = document.createElement("div");
    hud.id = "dice-recon-intercept-hud";
    hud.className = "dice-recon-intercept-hud";
    hud.innerHTML = `
      <div class="hud-header">
        <span class="hud-title">🎲 Physical Dice Roll</span>
        <span class="hud-timer">⏳ 60s</span>
      </div>
      <div class="hud-body">
        <div class="hud-formula">${neededSummary}</div>
        <div class="hud-prompt">Roll your dice in the physical tray!</div>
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
      onComplete(collectedDice);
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
              <span class="badge-val">${escapeHtml(d.value)}</span>
            </span>
          `
          )
          .join("");

        const remainingNeeded = [...needed];
        for (const c of collectedDice) {
          const idx = remainingNeeded.findIndex((r) => r.faces === c.faces || r.type === c.type);
          if (idx !== -1) remainingNeeded.splice(idx, 1);
        }
        const remSummary = this._getDiceSummary(remainingNeeded);
        promptText.innerHTML = `⏳ Rolled <strong>${collectedDice.length} of ${needed.length}</strong>. Roll remaining: <strong>${escapeHtml(remSummary)}</strong>`;

        if (padBtn) padBtn.style.display = "inline-block";
      } else {
        pillsContainer.innerHTML = "";
        promptText.textContent = "Roll your dice in the physical tray!";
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

        if (!isSequential) {
          cleanup();
          onComplete(incoming);
          return;
        }

        if (incoming.length >= needed.length) {
          cleanup();
          onComplete(incoming);
          return;
        }

        let newDiceFromThrow = [...incoming];
        if (collectedDice.length > 0 && incoming.length > collectedDice.length) {
          const tempCollected = [...collectedDice];
          const filteredIncoming = [];
          for (const inc of incoming) {
            const prevIdx = tempCollected.findIndex((c) => c.type === inc.type && c.value === inc.value);
            if (prevIdx !== -1) {
              tempCollected.splice(prevIdx, 1);
            } else {
              filteredIncoming.push(inc);
            }
          }
          if (filteredIncoming.length > 0) {
            newDiceFromThrow = filteredIncoming;
          }
        }

        const remainingNeeded = [...needed];
        for (const c of collectedDice) {
          const idx = remainingNeeded.findIndex((r) => r.faces === c.faces || r.type === c.type);
          if (idx !== -1) remainingNeeded.splice(idx, 1);
        }

        for (const inc of newDiceFromThrow) {
          let incFaces = 20;
          if (inc.type === "d4") incFaces = 4;
          else if (inc.type === "d6") incFaces = 6;
          else if (inc.type === "d8") incFaces = 8;
          else if (inc.type === "d10") incFaces = 10;
          else if (inc.type === "d100") incFaces = 100;
          else if (inc.type === "d12") incFaces = 12;
          else if (inc.type === "d20") incFaces = 20;

          const val = typeof inc.value === "number" ? inc.value : parseInt(inc.val_str, 10) || 1;
          const dieObj = { type: inc.type, faces: incFaces, value: val, val_str: String(val) };

          const matchIdx = remainingNeeded.findIndex((r) => r.faces === incFaces || r.type === inc.type);
          if (matchIdx !== -1) {
            remainingNeeded.splice(matchIdx, 1);
            collectedDice.push(dieObj);
          } else if (remainingNeeded.length > 0) {
            remainingNeeded.splice(0, 1);
            collectedDice.push(dieObj);
          } else {
            collectedDice.push(dieObj);
          }
        }

        if (remainingNeeded.length === 0 || collectedDice.length >= needed.length) {
          cleanup();
          onComplete(collectedDice);
        } else {
          this.requestRollEvaluation(60);
          renderPromptContent();
        }
      },
    };
  }

  /**
   * Resizes a dialog window so that all elements (including the physical roll button)
   * fit on screen without vertical scrolling.
   */
  _autoResizeDialog(app, root) {
    if (!app && !root) return;

    const doResize = () => {
      const windowApp =
        (app?.element instanceof HTMLElement ? app.element : app?.element?.[0]) ||
        root?.closest?.(".window-app, .application");

      if (!windowApp) return;

      // 1. Tell Foundry to recalculate window height dynamically based on contents
      if (typeof app?.setPosition === "function") {
        try {
          app.setPosition({ height: "auto" });
        } catch (_) {}
      }

      // 2. Measure actual scroll overflow on .window-content or windowApp
      const windowContent = windowApp.querySelector?.(".window-content") || windowApp;
      if (windowContent) {
        const overflow = windowContent.scrollHeight - windowContent.clientHeight;
        if (overflow > 1) {
          const currentHeight = windowApp.offsetHeight || windowApp.getBoundingClientRect().height;
          const targetHeight = Math.ceil(currentHeight + overflow + 8);

          if (typeof app?.setPosition === "function") {
            try {
              app.setPosition({ height: targetHeight });
            } catch (_) {
              windowApp.style.height = `${targetHeight}px`;
            }
          } else {
            windowApp.style.height = `${targetHeight}px`;
          }
        }
      }

      // 3. Keep window within viewport bounds so both buttons stay visible
      const rect = windowApp.getBoundingClientRect();
      if (rect.bottom > window.innerHeight) {
        const overflowBottom = rect.bottom - window.innerHeight + 16;
        const currentTop = parseFloat(windowApp.style.top) || rect.top;
        const newTop = Math.max(10, currentTop - overflowBottom);
        if (typeof app?.setPosition === "function") {
          try {
            app.setPosition({ top: newTop });
          } catch (_) {
            windowApp.style.top = `${newTop}px`;
          }
        } else {
          windowApp.style.top = `${newTop}px`;
        }
      }
    };

    // Execute immediately and in subsequent frames to catch font/CSS reflows
    doResize();
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(doResize);
    }
    setTimeout(doResize, 35);
    setTimeout(doResize, 100);
  }

  /**
   * Identifies the dice required by the current roll dialog (e.g. 2d8, 1d20, 1d12+1d6).
   */
  _extractNeededDice(app, root) {
    const needed = [];

    // 1. PF2e DamageModifierDialog: inspect app.formulaData
    if (app?.formulaData) {
      const base = app.formulaData.base || [];
      for (const b of base) {
        const count = Number(b.diceNumber) || 1;
        const faces = parseInt(String(b.dieSize || "d6").replace("d", ""), 10) || 6;
        for (let i = 0; i < count; i++) {
          needed.push({ type: `d${faces}`, faces });
        }
      }
      const extraDice = app.formulaData.dice || [];
      for (const d of extraDice) {
        if (d.enabled && !d.ignored) {
          const count = Number(d.diceNumber) || 1;
          const faces = parseInt(String(d.dieSize || "d6").replace("d", ""), 10) || 6;
          for (let i = 0; i < count; i++) {
            needed.push({ type: `d${faces}`, faces });
          }
        }
      }
      if (needed.length > 0) return needed;
    }

    // 2. PF2e CheckModifiersDialog: check app.check or rollTwice (Fortune/Misfortune)
    if (
      app?.check ||
      root.classList?.contains("roll-modifiers-dialog") ||
      root.querySelector?.(".modifiers-dialog, .check-modifiers-content")
    ) {
      const isDamage =
        root.querySelector?.(".damage-dialog, .modifier-container.dice") ||
        app?.constructor?.name?.includes("Damage");
      if (!isDamage) {
        const rollTwiceInput = root.querySelector?.('input[name="rollTwice"]:checked');
        const rollTwiceVal = rollTwiceInput ? rollTwiceInput.value : app?.context?.rollTwice;
        const isFortuneOrMisfortune = rollTwiceVal === "keep-higher" || rollTwiceVal === "keep-lower";
        const count = isFortuneOrMisfortune ? 2 : 1;
        for (let i = 0; i < count; i++) {
          needed.push({ type: "d20", faces: 20 });
        }
        return needed;
      }
    }

    // 3. Scan submit button text and inputs for formula notation like "2d8", "1d12+2d6"
    const submitBtn = root.querySelector?.(
      "button[type=submit], button.roll, .dialog-buttons button.default, .dialog-buttons button"
    );
    const formulaInput = root.querySelector?.('input[name="formula"], input.formula');
    const textSources = [
      formulaInput?.value,
      submitBtn?.textContent,
      app?.data?.formula,
      app?.roll?.formula,
      root.querySelector?.(".base-damage .value")?.textContent,
    ].filter(Boolean);

    for (const text of textSources) {
      const diceRegex = /(\d*)d(\d+)/gi;
      let match;
      let foundInText = false;
      while ((match = diceRegex.exec(text)) !== null) {
        const count = parseInt(match[1], 10) || 1;
        const faces = parseInt(match[2], 10);
        if (faces && count > 0) {
          foundInText = true;
          for (let i = 0; i < Math.min(count, 50); i++) {
            needed.push({ type: `d${faces}`, faces });
          }
        }
      }
      if (foundInText && needed.length > 0) return needed;
    }

    // 4. Default fallback: 1d20
    return [{ type: "d20", faces: 20 }];
  }

  /**
   * Injects the "Roll Physical Dice" button into modifier / check dialogs.
   */
  injectPhysicalButton(app, html) {
    if (!this.isModuleActiveForCurrentUser()) return;
    const enableLegacy = Boolean(game.settings.get("dice-recon", "enableLegacyDialogButton"));
    if (!enableLegacy) return;

    const root = html instanceof HTMLElement ? html : html[0] || null;
    if (!root) return;

    if (root.querySelector(".dice-recon-physical-btn")) return;

    // Find the submit/roll button in the dialog (e.g. in PF2e CheckModifiersDialog, generic Dialog, or DialogV2)
    const submitBtn = root.querySelector(
      "button[type=submit], button.roll, .dialog-buttons button.default, .dialog-buttons button, button[data-action=roll], button[data-action=ok], footer button"
    );
    if (!submitBtn) return;

    submitBtn.addEventListener("click", () => {
      this._skipNextIntercept = true;
      setTimeout(() => {
        this._skipNextIntercept = false;
      }, 2000);
    });

    const form = root.tagName === "FORM" ? root : root.querySelector("form");

    // 1. Create the physical roll button
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dice-recon-physical-btn";
    btn.innerHTML = `<span class="btn-icon">🎲</span> <span class="btn-text">Roll Physical Dice</span>`;

    // 2. Create the Sequential Rolling toggle row
    const defaultSequential = game.settings.get("dice-recon", "defaultSequential") ?? true;
    const toggleRow = document.createElement("div");
    toggleRow.className = "dice-recon-toggle-row";
    toggleRow.innerHTML = `
      <label class="dice-recon-toggle-label" title="Sequential: Wait for all required dice to be rolled across multiple throws. Pad with random: Take what is in the tray and randomly roll the rest.">
        <input type="checkbox" class="dice-recon-sequential-chk" ${defaultSequential ? "checked" : ""} />
        <span class="toggle-text">Sequential Rolling (Wait for all dice)</span>
      </label>
    `;
    const sequentialChk = toggleRow.querySelector(".dice-recon-sequential-chk");

    let waitingBox = null;
    let collectedDice = [];

    const cancelWaiting = () => {
      if (this.waitingDialog && this.waitingDialog.app === app) {
        this.waitingDialog = null;
      }
      this.cancelRollEvaluation();
      collectedDice = [];
      btn.classList.remove("waiting", "success");
      btn.innerHTML = `<span class="btn-icon">🎲</span> <span class="btn-text">Roll Physical Dice</span>`;
      if (waitingBox) {
        waitingBox.remove();
        waitingBox = null;
        this._autoResizeDialog(app, root);
      }
    };

    const submitCollectedRoll = (finalDice) => {
      if (this.waitingDialog && this.waitingDialog.app === app) {
        this.waitingDialog = null;
      }
      this.cancelRollEvaluation(); // Disarm detector back to DORMANT now that roll is finished!
      btn.classList.remove("waiting");
      btn.classList.add("success");
      const summaryStr =
        finalDice.length > 0 ? finalDice.map((d) => `${d.type}=${d.value}`).join(", ") : "Digital Pad";
      btn.innerHTML = `<span class="btn-icon">✓</span> <span class="btn-text">Rolled ${escapeHtml(summaryStr)}!</span>`;

      if (waitingBox) {
        waitingBox.remove();
        waitingBox = null;
      }

      this.pendingPhysicalDice = [...finalDice];

      clearTimeout(this._pendingDiceTimer);
      this._pendingDiceTimer = setTimeout(() => {
        this.pendingPhysicalDice = null;
      }, 8000);

      setTimeout(() => {
        if (form && form.requestSubmit) {
          try {
            form.requestSubmit(submitBtn);
          } catch (_) {
            submitBtn.click();
          }
        } else {
          submitBtn.click();
        }
      }, 150);
    };

    const renderWaitingBoxContent = (neededDice) => {
      if (!waitingBox) return;

      // Group needed dice into a summary like "2d8 + 1d6"
      const neededCounts = {};
      for (const n of neededDice) {
        neededCounts[n.type] = (neededCounts[n.type] || 0) + 1;
      }
      const neededSummary = Object.entries(neededCounts)
        .map(([type, count]) => `${count}${type}`)
        .join(" + ");

      // Calculate remaining needed dice
      const remainingNeeded = [...neededDice];
      for (const c of collectedDice) {
        const idx = remainingNeeded.findIndex((r) => r.faces === c.faces || r.type === c.type);
        if (idx !== -1) remainingNeeded.splice(idx, 1);
      }
      const remainingCounts = {};
      for (const r of remainingNeeded) {
        remainingCounts[r.type] = (remainingCounts[r.type] || 0) + 1;
      }
      const remainingSummary =
        Object.entries(remainingCounts)
          .map(([type, count]) => `${count}${type}`)
          .join(" + ") || "none";

      let collectedHtml = "";
      if (collectedDice.length > 0) {
        collectedHtml = `
          <div class="dice-recon-collected-pills">
            ${collectedDice
              .map(
                (d) => `
              <span class="dice-recon-die-badge">
                <span class="badge-type">${d.type.toUpperCase()}</span>
                <span class="badge-val">${d.value}</span>
              </span>
            `
              )
              .join("")}
          </div>
        `;
      }

      const isSequential = sequentialChk.checked;
      let promptText = "🎲 Roll your dice in the tray!";
      let padActionHtml = "";

      if (isSequential && neededDice.length > 1) {
        if (collectedDice.length > 0) {
          promptText = `⏳ Rolled ${collectedDice.length} of ${neededDice.length}. <strong>Roll remaining: ${remainingSummary}</strong>`;
          padActionHtml = `<span><a class="pad-link">🎲 Submit Now (Pad Remaining with Random)</a></span>`;
        } else {
          promptText = `🎲 Roll <strong>${neededSummary}</strong> (Sequential Rolling active)`;
        }
      }

      waitingBox.innerHTML = `
        <span>${promptText}</span>
        ${collectedHtml}
        <span><a class="scan-link">⚡ Or click here to Scan Tray Now</a></span>
        ${padActionHtml}
        <span><a class="cancel-link">Cancel</a></span>
      `;

      waitingBox.querySelector(".scan-link")?.addEventListener("click", (ev) => {
        ev.preventDefault();
        this.triggerScan();
      });

      waitingBox.querySelector(".pad-link")?.addEventListener("click", (ev) => {
        ev.preventDefault();
        submitCollectedRoll(collectedDice);
      });

      waitingBox.querySelector(".cancel-link")?.addEventListener("click", (ev) => {
        ev.preventDefault();
        cancelWaiting();
      });

      this._autoResizeDialog(app, root);
    };

    // If user unchecks sequential while waiting and already has collected dice, they can submit immediately
    sequentialChk.addEventListener("change", () => {
      if (this.waitingDialog && this.waitingDialog.app === app) {
        if (!sequentialChk.checked && collectedDice.length > 0) {
          submitCollectedRoll(collectedDice);
        } else {
          const needed = this._extractNeededDice(app, root);
          renderWaitingBoxContent(needed);
        }
      }
    });

    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();

      // If already waiting on this dialog, clicking again cancels
      if (this.waitingDialog && this.waitingDialog.app === app) {
        cancelWaiting();
        return;
      }

      // Extract required dice
      const neededDice = this._extractNeededDice(app, root);
      collectedDice = [];

      // Request detector to wake up and start evaluating frames
      this.requestRollEvaluation(60);

      // Enter waiting state
      btn.classList.add("waiting");
      btn.innerHTML = `<span class="btn-icon">🎲</span> <span class="btn-text">Waiting for Tray Roll...</span>`;

      if (!waitingBox) {
        waitingBox = document.createElement("div");
        waitingBox.className = "dice-recon-waiting-box";
        toggleRow.insertAdjacentElement("afterend", waitingBox);
      }
      renderWaitingBoxContent(neededDice);

      // Register this dialog as actively awaiting a physical roll
      this.waitingDialog = {
        app,
        form,
        submitBtn,
        cancelWaiting,
        onRollReceived: (rollData) => {
          const isSequential = sequentialChk.checked;
          const incoming = [...rollData.dice];

          if (!isSequential) {
            // Sequential is OFF -> immediately fulfill with incoming dice and pad remainder
            submitCollectedRoll(incoming);
            return;
          }

          const needed = this._extractNeededDice(app, root);

          // If the tray currently contains enough dice to fulfill all needed dice, submit immediately!
          if (incoming.length >= needed.length) {
            submitCollectedRoll(incoming);
            return;
          }

          // If incoming includes previously collected dice (user left dice in tray), only take the newly added dice
          let newDiceFromThrow = [...incoming];
          if (collectedDice.length > 0 && incoming.length > collectedDice.length) {
            const tempCollected = [...collectedDice];
            const filteredIncoming = [];
            for (const inc of incoming) {
              const prevIdx = tempCollected.findIndex((c) => c.type === inc.type && c.value === inc.value);
              if (prevIdx !== -1) {
                tempCollected.splice(prevIdx, 1);
              } else {
                filteredIncoming.push(inc);
              }
            }
            if (filteredIncoming.length > 0) {
              newDiceFromThrow = filteredIncoming;
            }
          }

          // Sequential is ON -> match new dice against unfulfilled needed dice
          const remainingNeeded = [...needed];
          for (const c of collectedDice) {
            const idx = remainingNeeded.findIndex((r) => r.faces === c.faces || r.type === c.type);
            if (idx !== -1) remainingNeeded.splice(idx, 1);
          }

          for (const inc of newDiceFromThrow) {
            let incFaces = 20;
            if (inc.type === "d4") incFaces = 4;
            else if (inc.type === "d6") incFaces = 6;
            else if (inc.type === "d8") incFaces = 8;
            else if (inc.type === "d10") incFaces = 10;
            else if (inc.type === "d100") incFaces = 100;
            else if (inc.type === "d12") incFaces = 12;
            else if (inc.type === "d20") incFaces = 20;

            const val = typeof inc.value === "number" ? inc.value : parseInt(inc.val_str, 10) || 1;
            const dieObj = { type: inc.type, faces: incFaces, value: val, val_str: String(val) };

            const matchIdx = remainingNeeded.findIndex((r) => r.faces === incFaces || r.type === inc.type);
            if (matchIdx !== -1) {
              remainingNeeded.splice(matchIdx, 1);
              collectedDice.push(dieObj);
            } else if (remainingNeeded.length > 0) {
              remainingNeeded.splice(0, 1);
              collectedDice.push(dieObj);
            } else {
              collectedDice.push(dieObj);
            }
          }

          if (remainingNeeded.length === 0 || collectedDice.length >= needed.length) {
            // All dice fulfilled! Submit!
            submitCollectedRoll(collectedDice);
          } else {
            // More dice needed -> keep waiting, re-arm detector for next throw
            this.requestRollEvaluation(60);
            renderWaitingBoxContent(needed);
          }
        },
      };
    });

    // Clean up when the dialog closes
    const origClose = app.close.bind(app);
    app.close = async (...args) => {
      cancelWaiting();
      return origClose(...args);
    };

    // Insert button and toggle row after the native Roll button
    submitBtn.insertAdjacentElement("afterend", toggleRow);
    submitBtn.insertAdjacentElement("afterend", btn);

    // Auto-resize dialog to guarantee both buttons fit on screen without scrolling
    this._autoResizeDialog(app, root);
  }

  async _handleRollEvent(rawData) {
    if (!this.isModuleActiveForCurrentUser()) return;
    const data = this._sanitizeRollEvent(rawData);
    if (!data) {
      return;
    }

    console.log("[DiceRecon] Physical roll detected by tray scanner:", data);

    // 1. If a dialog is actively waiting for this physical roll, fulfill it and skip standalone chat post!
    if (this.waitingDialog) {
      console.log("[DiceRecon] Passing physical roll to active dialog:", data.summary);
      this.waitingDialog.onRollReceived(data);
      return;
    }

    // 2. If a direct roll intercept prompt is active, fulfill it!
    if (this.waitingPrompt) {
      console.log("[DiceRecon] Passing physical roll to active intercept prompt:", data.summary);
      this.waitingPrompt.onRollReceived(data);
      return;
    }

    // 3. Pre-Roll Buffer: Store physical dice in buffer so next sheet click consumes them immediately
    this.pendingPhysicalDice = [...data.dice];
    clearTimeout(this._pendingDiceTimer);
    this._pendingDiceTimer = setTimeout(() => {
      this.pendingPhysicalDice = null;
      this._updateStatus(this.isConnected);
    }, 20000);
    this._updateStatus(this.isConnected);

    // 4. Standalone Roll: Post to chat if autoPost is enabled
    const autoPost = game.settings.get("dice-recon", "autoPost");
    if (!autoPost) {
      ui.notifications?.info(`Physical roll detected: ${data.summary} = ${data.total}`);
      return;
    }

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
              rollId: data.roll_id,
              timestamp: data.timestamp,
              dice: data.dice,
              total: data.total,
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
            rollId: data.roll_id,
            timestamp: data.timestamp,
            dice: data.dice,
            total: data.total,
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
}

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

// Dialog Hooks: Inject "Roll Physical Dice" button into check and roll dialogs
Hooks.on("renderCheckModifiersDialog", (app, html) => {
  window.diceRecon?.injectPhysicalButton(app, html);
});

Hooks.on("renderDialog", (app, html) => {
  window.diceRecon?.injectPhysicalButton(app, html);
});

Hooks.on("renderRollConfigurationDialog", (app, html) => {
  window.diceRecon?.injectPhysicalButton(app, html);
});

Hooks.on("renderApplication", (app, html) => {
  if (app?.options?.classes?.some((c) => c.includes("modifier") || c.includes("roll") || c.includes("check"))) {
    window.diceRecon?.injectPhysicalButton(app, html);
  }
});

// Foundry v12 / v14 DialogV2 Hooks (e.g. Alien RPG right-click modifier dialog)
Hooks.on("renderDialogV2", (app, element) => {
  window.diceRecon?.injectPhysicalButton(app, element);
});

Hooks.on("renderApplicationV2", (app, element) => {
  const classes = app?.options?.classes || [];
  if (classes.some((c) => c.includes("dialog") || c.includes("modifier") || c.includes("roll") || c.includes("check"))) {
    window.diceRecon?.injectPhysicalButton(app, element);
  }
});
