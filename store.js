/**
 * 資料儲存與即時同步層（Firebase Firestore + localStorage 雙模式）
 * - 未設定 Firebase 時：使用 localStorage 毫秒級讀寫，離線也能流暢運作。
 * - 已設定 Firebase 時：使用 Firestore 即時監聽（onSnapshot）與原子寫入，
 *   支援多台裝置即時同步，並自動保留本機快取以提升切換速度。
 */
(function (global) {
  const STORAGE_PREFIX = "abr_state_v1_";
  const CUSTOM_FB_KEY = "abr_custom_fb_cfg_v1";

  function createDefaultState() {
    return {
      eventTitle: "校慶晚宴摸彩盛典",
      eventSubtitle: "ANNIVERSARY GALA LUCKY DRAW",
      theme: "obsidian-gold",
      soundEnabled: true,
      currentRound: 1,
      guests: [],   // { id, name, role: 'staff' | 'volunteer', unit, note }
      prizes: [],   // { id, name, value: number, quantity: number, sponsor, tier, order }
      winners: [],  // { id, round, prizeId, prizeName, prizeValue, guestId, guestName, guestRole, guestUnit, drawnAt }
      // 控台與投影大螢幕即時同步狀態（不洩漏總數與名單）
      liveStage: {
        selectedPrizeId: null,
        status: "idle", // "idle" | "rolling" | "revealed"
        prizeName: "",
        prizeSponsor: "",
        lastWinners: [],
        actionId: 0
      },
      // 內部進階設定（以混淆鍵名存放，一般畫面不顯示）
      _ext: {
        en: true,
        sg: true,       // staff guarantee 100%
        vn: 1,          // round 1 volunteer ratio numerator (1)
        vd: 3,          // round 1 volunteer ratio denominator (3) -> 1/3
        r2p: 30,        // round 2+ volunteer max percentage (30%)
        bt: 1000,       // big prize value threshold
        pk: "2026"      // secret passcode
      },
      updatedAt: Date.now()
    };
  }

  function hasValidFirebaseConfig(cfg) {
    return Boolean(cfg && cfg.apiKey && cfg.projectId && cfg.appId);
  }

  function getEffectiveFirebaseConfig() {
    try {
      const saved = localStorage.getItem(CUSTOM_FB_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (hasValidFirebaseConfig(parsed)) return parsed;
      }
    } catch (_) {}
    if (hasValidFirebaseConfig(global.FIREBASE_CONFIG)) {
      return global.FIREBASE_CONFIG;
    }
    return null;
  }

  function saveCustomFirebaseConfig(cfg) {
    if (!cfg) {
      localStorage.removeItem(CUSTOM_FB_KEY);
    } else {
      localStorage.setItem(CUSTOM_FB_KEY, JSON.stringify(cfg));
    }
  }

  class RaffleStore {
    constructor(eventId) {
      this.eventId = eventId || global.DEFAULT_EVENT_ID || "anniversary-banquet-2026";
      this.mode = "local"; // 'local' | 'firebase'
      this.state = createDefaultState();
      this.listeners = new Set();
      this.db = null;
      this.unsubscribe = null;
      this._saveTimer = null;
    }

    get localKey() {
      return STORAGE_PREFIX + this.eventId;
    }

    subscribe(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    emit() {
      this.listeners.forEach((fn) => {
        try { fn(this.state, this.mode); } catch (e) { console.error(e); }
      });
    }

    loadLocal() {
      try {
        const raw = localStorage.getItem(this.localKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          this.state = this._mergeState(parsed);
        }
      } catch (e) {
        console.warn("讀取本機資料失敗，使用預設值", e);
      }
      return this.state;
    }

    _mergeState(incoming) {
      const base = createDefaultState();
      return {
        ...base,
        ...incoming,
        currentRound: Math.max(1, Number(incoming.currentRound || 1)),
        guests: Array.isArray(incoming.guests) ? incoming.guests : [],
        prizes: Array.isArray(incoming.prizes) ? incoming.prizes : [],
        winners: Array.isArray(incoming.winners) ? incoming.winners : [],
        liveStage: { ...base.liveStage, ...(incoming.liveStage || {}) },
        _ext: { ...base._ext, ...(incoming._ext || {}) }
      };
    }

    async init() {
      this.loadLocal();
      // 同電腦雙螢幕（控台＋投影大螢幕）透過 localStorage 事件即時同步
      if (!this._storageBound) {
        this._storageBound = true;
        global.addEventListener("storage", (e) => {
          if (e.key === this.localKey && e.newValue) {
            try {
              const incoming = JSON.parse(e.newValue);
              if (incoming && incoming.updatedAt !== this.state.updatedAt) {
                this.state = this._mergeState(incoming);
                this.emit();
              }
            } catch (_) {}
          }
        });
      }
      const fbConfig = getEffectiveFirebaseConfig();
      if (fbConfig && global.firebase && global.firebase.firestore) {
        try {
          if (!global.firebase.apps.length) {
            global.firebase.initializeApp(fbConfig);
          }
          this.db = global.firebase.firestore();
          this.mode = "firebase";
          const docRef = this.db.collection("raffle_events").doc(this.eventId);

          // 首次檢查遠端文件，若不存在則把本機狀態初始化上去
          const snap = await docRef.get();
          if (snap.exists) {
            this.state = this._mergeState(snap.data());
            this._persistLocal();
          } else {
            await docRef.set(this.state);
          }

          // 建立即時監聽（毫秒級同步）
          if (this.unsubscribe) this.unsubscribe();
          this.unsubscribe = docRef.onSnapshot(
            (doc) => {
              if (!doc.exists) return;
              const data = doc.data();
              if (data && data.updatedAt && data.updatedAt !== this.state.updatedAt) {
                this.state = this._mergeState(data);
                this._persistLocal();
                this.emit();
              }
            },
            (err) => {
              console.error("Firestore 同步監聽錯誤:", err);
            }
          );
        } catch (err) {
          console.error("Firebase 初始化失敗，切換回本機高速模式:", err);
          this.mode = "local";
          this.db = null;
        }
      } else {
        this.mode = "local";
      }
      this.emit();
      return this.mode;
    }

    _persistLocal() {
      try {
        localStorage.setItem(this.localKey, JSON.stringify(this.state));
      } catch (e) {
        console.error("寫入本機快取失敗:", e);
      }
    }

    async save(mutator) {
      if (typeof mutator === "function") {
        mutator(this.state);
      }
      this.state.updatedAt = Date.now();
      this._persistLocal();
      this.emit();

      if (this.mode === "firebase" && this.db) {
        try {
          await this.db
            .collection("raffle_events")
            .doc(this.eventId)
            .set(this.state, { merge: false });
        } catch (err) {
          console.error("寫入 Firestore 失敗:", err);
        }
      }
    }

    getFirebaseConfig() {
      return getEffectiveFirebaseConfig();
    }

    setFirebaseConfig(cfg) {
      saveCustomFirebaseConfig(cfg);
    }
  }

  global.RaffleStore = RaffleStore;
  global.createDefaultRaffleState = createDefaultState;
})(window);
