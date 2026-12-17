/**
 * 校慶晚宴摸彩系統 - 主控與大螢幕互動邏輯
 */
(function () {
  const {
    normalizeRole,
    roleLabel,
    parseCurrency,
    getCurrentRound,
    getRoundWinners,
    getPrizeRemaining,
    getInternalStats,
    drawWinnersForPrize,
    pickRandomItem
  } = window.RaffleEngine;

  // 從網址參數讀取活動代碼（支援 ?event=xxx 多台同步）
  const urlParams = new URLSearchParams(window.location.search);
  const initialEventId = urlParams.get("event") || window.DEFAULT_EVENT_ID || "anniversary-banquet-2026";
  const store = new window.RaffleStore(initialEventId);

  let selectedPrizeId = null;
  let editingGuestId = null;
  let editingPrizeId = null;
  let isRolling = false;
  let rollTimer = null;
  let rollStep = 0;
  let audioCtx = null;
  let noiseBuffer = null;

  // DOM 參照
  const el = {
    displayTitle: document.getElementById("displayTitle"),
    displaySubtitle: document.getElementById("displaySubtitle"),
    syncBadge: document.getElementById("syncBadge"),
    mainLayout: document.getElementById("mainLayout"),
    btnToggleSidebar: document.getElementById("btnToggleSidebar"),
    btnSound: document.getElementById("btnSound"),
    btnFullscreen: document.getElementById("btnFullscreen"),
    btnOpenStageWindow: document.getElementById("btnOpenStageWindow"),
    btnOpenAdmin: document.getElementById("btnOpenAdmin"),

    prizeList: document.getElementById("prizeList"),
    sidebarSummary: document.getElementById("sidebarSummary"),
    stageRoundBadge: document.getElementById("stageRoundBadge"),
    stagePrizeTier: document.getElementById("stagePrizeTier"),
    stagePrizeSponsor: document.getElementById("stagePrizeSponsor"),
    stagePrizeName: document.getElementById("stagePrizeName"),
    stagePrizeRem: document.getElementById("stagePrizeRem"),
    stagePrizeTotal: document.getElementById("stagePrizeTotal"),
    stageGuestRem: document.getElementById("stageGuestRem"),
    drawStageCard: document.getElementById("drawStageCard"),
    drawDisplay: document.getElementById("drawDisplay"),
    drawCountSelect: document.getElementById("drawCountSelect"),
    btnDraw: document.getElementById("btnDraw"),
    btnDrawLabel: document.getElementById("btnDrawLabel"),
    btnNextRoundQuick: document.getElementById("btnNextRoundQuick"),
    nextRoundNumLabel: document.getElementById("nextRoundNumLabel"),
    btnShowPrizeWinners: document.getElementById("btnShowPrizeWinners"),
    currentPrizeWonCount: document.getElementById("currentPrizeWonCount"),
    stageWinnersStrip: document.getElementById("stageWinnersStrip"),
    stageWinnersList: document.getElementById("stageWinnersList"),
    btnCloseStrip: document.getElementById("btnCloseStrip"),

    nextRoundModal: document.getElementById("nextRoundModal"),
    nextRoundTitle: document.getElementById("nextRoundTitle"),
    nextRoundDesc: document.getElementById("nextRoundDesc"),
    btnDismissNextRound: document.getElementById("btnDismissNextRound"),
    btnConfirmNextRound: document.getElementById("btnConfirmNextRound"),

    revokeModal: document.getElementById("revokeModal"),
    revokeModalDesc: document.getElementById("revokeModalDesc"),
    btnRevokeAndDelete: document.getElementById("btnRevokeAndDelete"),
    btnRevokeKeep: document.getElementById("btnRevokeKeep"),
    btnRevokeCancel: document.getElementById("btnRevokeCancel"),

    adminModal: document.getElementById("adminModal"),
    btnCloseAdmin: document.getElementById("btnCloseAdmin"),
    sysVersionLabel: document.getElementById("sysVersionLabel"),
    sysMaintHost: document.getElementById("sysMaintHost"),

    // 來賓分頁
    inputImportGuests: document.getElementById("inputImportGuests"),
    guestImportMode: document.getElementById("guestImportMode"),
    btnDownloadGuestTpl: document.getElementById("btnDownloadGuestTpl"),
    btnExportGuests: document.getElementById("btnExportGuests"),
    btnLoadDemoData: document.getElementById("btnLoadDemoData"),
    guestSearch: document.getElementById("guestSearch"),
    guestRoleFilter: document.getElementById("guestRoleFilter"),
    guestWinFilter: document.getElementById("guestWinFilter"),
    btnClearGuests: document.getElementById("btnClearGuests"),
    formAddGuest: document.getElementById("formAddGuest"),
    newGuestName: document.getElementById("newGuestName"),
    newGuestRole: document.getElementById("newGuestRole"),
    newGuestUnit: document.getElementById("newGuestUnit"),
    guestSummaryBar: document.getElementById("guestSummaryBar"),
    guestTableBody: document.getElementById("guestTableBody"),

    // 禮品分頁
    inputImportPrizes: document.getElementById("inputImportPrizes"),
    prizeImportMode: document.getElementById("prizeImportMode"),
    btnDownloadPrizeTpl: document.getElementById("btnDownloadPrizeTpl"),
    btnExportPrizes: document.getElementById("btnExportPrizes"),
    btnClearPrizes: document.getElementById("btnClearPrizes"),
    formAddPrize: document.getElementById("formAddPrize"),
    newPrizeName: document.getElementById("newPrizeName"),
    newPrizeValue: document.getElementById("newPrizeValue"),
    newPrizeQty: document.getElementById("newPrizeQty"),
    newPrizeSponsor: document.getElementById("newPrizeSponsor"),
    prizeSummaryBar: document.getElementById("prizeSummaryBar"),
    prizeTableBody: document.getElementById("prizeTableBody"),

    // 中獎紀錄分頁
    btnExportWinners: document.getElementById("btnExportWinners"),
    winnerSearch: document.getElementById("winnerSearch"),
    btnResetWinners: document.getElementById("btnResetWinners"),
    winnerSummaryBar: document.getElementById("winnerSummaryBar"),
    winnerTableBody: document.getElementById("winnerTableBody"),

    // 雲端與外觀分頁
    inputEventTitle: document.getElementById("inputEventTitle"),
    inputEventSubtitle: document.getElementById("inputEventSubtitle"),
    btnSaveAppearance: document.getElementById("btnSaveAppearance"),
    inputEventId: document.getElementById("inputEventId"),
    btnCopyShareUrl: document.getElementById("btnCopyShareUrl"),
    inputFbJson: document.getElementById("inputFbJson"),
    btnSaveFirebase: document.getElementById("btnSaveFirebase"),
    btnClearFirebase: document.getElementById("btnClearFirebase"),

    toastContainer: document.getElementById("toastContainer"),
    confettiCanvas: document.getElementById("confettiCanvas")
  };

  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toast(msg) {
    const div = document.createElement("div");
    div.className = "toast";
    div.textContent = msg;
    el.toastContainer.appendChild(div);
    setTimeout(() => {
      div.style.opacity = "0";
      div.style.transition = "opacity 0.25s";
      setTimeout(() => div.remove(), 260);
    }, 2600);
  }

  /* =========================================================
     高刺激感典禮音效合成（Web Audio API，免外部音檔）
     - 滾動中：鼓聲連擊（Snare Drumroll）＋ 低音心跳 ＋ 緊張漸升音階
     - 揭曉時：禮炮重低音衝擊 ＋ 銅管勝利號角和弦 ＋ 星光風鈴琶音
     ========================================================= */
  function ensureAudio() {
    if (!store.state.soundEnabled) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    if (audioCtx && !noiseBuffer) {
      const len = audioCtx.sampleRate * 0.6;
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      noiseBuffer = buf;
    }
    return audioCtx;
  }

  function playTickSound(step = 0) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. 緊張遞增音階（隨滾動步數緩慢拉高音高，營造屏息刺激感）
    const scale = [330, 370, 415, 440, 494, 554, 622, 659, 740, 831];
    const baseFreq = scale[step % scale.length] * (1 + Math.min(0.45, step * 0.012));
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.08, now + 0.05);
    oscGain.gain.setValueAtTime(0.085, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);

    // 2. 小鼓連擊（Snare Roll）
    if (noiseBuffer) {
      const snare = ctx.createBufferSource();
      snare.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1800, now);
      filter.Q.setValueAtTime(1.2, now);
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(step % 2 === 0 ? 0.09 : 0.055, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      snare.connect(filter);
      filter.connect(sGain);
      sGain.connect(ctx.destination);
      snare.start(now);
      snare.stop(now + 0.06);
    }

    // 3. 每 4 拍重低音心跳鼓（Kick）
    if (step % 4 === 0) {
      const kick = ctx.createOscillator();
      const kGain = ctx.createGain();
      kick.type = "sine";
      kick.frequency.setValueAtTime(130, now);
      kick.frequency.exponentialRampToValueAtTime(42, now + 0.09);
      kGain.gain.setValueAtTime(0.18, now);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      kick.connect(kGain);
      kGain.connect(ctx.destination);
      kick.start(now);
      kick.stop(now + 0.11);
    }
  }

  function playWinSound() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. 禮炮重低音衝擊（Sub-bass Boom）
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = "sine";
    boom.frequency.setValueAtTime(140, now);
    boom.frequency.exponentialRampToValueAtTime(34, now + 0.42);
    boomGain.gain.setValueAtTime(0.35, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    boom.connect(boomGain);
    boomGain.connect(ctx.destination);
    boom.start(now);
    boom.stop(now + 0.5);

    // 2. 禮炮鈸聲（Cymbal / Confetti Pop Crash）
    if (noiseBuffer) {
      const crash = ctx.createBufferSource();
      crash.buffer = noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(3200, now);
      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.22, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      crash.connect(hp);
      hp.connect(cGain);
      cGain.connect(ctx.destination);
      crash.start(now);
      crash.stop(now + 0.55);
    }

    // 3. 交響銅管勝利號角（Brass Fanfare）
    const fanfare = [
      { freq: 523.25, t: 0.02, dur: 0.18, vol: 0.15 }, // C5
      { freq: 659.25, t: 0.13, dur: 0.18, vol: 0.16 }, // E5
      { freq: 783.99, t: 0.24, dur: 0.22, vol: 0.17 }, // G5
      { freq: 1046.5, t: 0.36, dur: 0.95, vol: 0.22 }, // C6 主高音
      { freq: 523.25, t: 0.36, dur: 0.92, vol: 0.13 }, // C5 和聲
      { freq: 659.25, t: 0.36, dur: 0.92, vol: 0.13 }, // E5 和聲
      { freq: 783.99, t: 0.36, dur: 0.92, vol: 0.13 }  // G5 和聲
    ];
    fanfare.forEach((n) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(n.freq, now + n.t);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2400, now + n.t);
      filter.frequency.exponentialRampToValueAtTime(1100, now + n.t + n.dur);
      gain.gain.setValueAtTime(0.001, now + n.t);
      gain.gain.linearRampToValueAtTime(n.vol, now + n.t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.dur + 0.05);
    });

    // 4. 星光風鈴高音琶音（Sparkle Chimes）
    const chimes = [1046.5, 1318.5, 1567.98, 2093.0, 2637.02];
    chimes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + 0.48 + idx * 0.065;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  /* =========================================================
     三層豪華禮炮＋星光煙火＋金箔彩帶特效
     ========================================================= */
  let confettiParticles = [];
  let confettiAnimId = null;

  function spawnConfettiBurst(originX, originY, count, spreadAngle, baseAngle, speedMin, speedMax) {
    const colors = ["#fff7d6", "#fde047", "#f4c869", "#d99b26", "#fb7185", "#f97316", "#ffffff", "#38bdf8"];
    const shapes = ["rect", "ribbon", "star"];
    for (let i = 0; i < count; i++) {
      const angle = baseAngle + (Math.random() - 0.5) * spreadAngle;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      confettiParticles.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 6 + Math.random() * 8,
        color: colors[Math.floor(Math.random() * colors.length)],
        shape: shapes[Math.floor(Math.random() * shapes.length)],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.3,
        gravity: 0.24 + Math.random() * 0.12,
        alpha: 1,
        decay: 0.0055 + Math.random() * 0.004
      });
    }
  }

  function launchConfetti() {
    const canvas = el.confettiCanvas;
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    confettiParticles = [];

    // 第一波：左右雙側斜上禮炮 ＋ 中央星光大爆發
    spawnConfettiBurst(canvas.width * 0.08, canvas.height * 0.82, 75, 0.9, -Math.PI * 0.34, 12, 24);
    spawnConfettiBurst(canvas.width * 0.92, canvas.height * 0.82, 75, 0.9, -Math.PI * 0.66, 12, 24);
    spawnConfettiBurst(canvas.width * 0.5, canvas.height * 0.42, 95, Math.PI * 2, 0, 5, 17);

    // 第二波（延遲 420ms）：上方雙點金箔煙火補射
    setTimeout(() => {
      spawnConfettiBurst(canvas.width * 0.28, canvas.height * 0.28, 55, Math.PI * 2, 0, 4, 14);
      spawnConfettiBurst(canvas.width * 0.72, canvas.height * 0.28, 55, Math.PI * 2, 0, 4, 14);
    }, 420);

    if (confettiAnimId) cancelAnimationFrame(confettiAnimId);

    function frame() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      confettiParticles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.985;
        p.rot += p.vrot;
        p.alpha -= p.decay;
        if (p.alpha > 0 && p.y < canvas.height + 40) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          if (p.shape === "star") {
            ctx.beginPath();
            ctx.arc(0, 0, p.size * 0.38, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.shape === "ribbon") {
            ctx.fillRect(-p.size * 0.8, -p.size * 0.2, p.size * 1.6, p.size * 0.36);
          } else {
            ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
          }
          ctx.restore();
        }
      });
      if (alive) {
        confettiAnimId = requestAnimationFrame(frame);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        confettiAnimId = null;
      }
    }
    frame();
  }

  /* =========================================================
     畫面渲染
     ========================================================= */
  function getSelectedPrize() {
    const prizes = store.state.prizes || [];
    if (prizes.length === 0) return null;
    let found = prizes.find((p) => p.id === selectedPrizeId);
    if (!found) {
      found = prizes.find((p) => getPrizeRemaining(store.state, p.id) > 0) || prizes[0];
      selectedPrizeId = found.id;
    }
    return found;
  }

  function renderAll() {
    const state = store.state;
    document.body.dataset.theme = state.theme || "obsidian-gold";
    el.displayTitle.textContent = state.eventTitle || "校慶晚宴摸彩盛典";
    el.displaySubtitle.textContent = state.eventSubtitle || "ANNIVERSARY GALA LUCKY DRAW";
    document.title = state.eventTitle || "校慶晚宴摸彩盛典";

    el.btnSound.textContent = state.soundEnabled ? "🔊 音效開" : "🔇 音效關";
    if (store.mode === "firebase") {
      el.syncBadge.className = "sync-badge firebase";
      el.syncBadge.textContent = "● 雲端即時同步";
    } else {
      el.syncBadge.className = "sync-badge local";
      el.syncBadge.textContent = "● 本機高速模式";
    }

    renderSidebarPrizes();
    renderStageHeader();
    if (!el.adminModal.classList.contains("hidden")) {
      renderAdminTables();
    }
  }

  function renderSidebarPrizes() {
    const prizes = store.state.prizes || [];
    const current = getSelectedPrize();
    el.sidebarSummary.textContent = `${prizes.length} 項`;

    if (prizes.length === 0) {
      el.prizeList.innerHTML = `<div style="padding:18px 8px; color:var(--text-muted); font-size:13px; line-height:1.6;">尚未建立禮品清單。<br/>請點選右上角「⚙️ 活動管理」匯入 Excel 或載入範例資料。</div>`;
      return;
    }

    el.prizeList.innerHTML = prizes
      .map((p) => {
        const rem = getPrizeRemaining(store.state, p.id);
        const isActive = current && current.id === p.id;
        const exhausted = rem <= 0;
        return `
          <div class="prize-card ${isActive ? "active" : ""} ${exhausted ? "exhausted" : ""}" data-prize-id="${escapeHtml(p.id)}">
            <div class="prize-card-top">
              <div class="prize-card-name">${escapeHtml(p.name)}</div>
              <span class="prize-card-qty">${rem} / ${p.quantity}</span>
            </div>
            <div class="prize-card-sub">
              <span>${p.sponsor ? escapeHtml(p.sponsor) : "晚宴好禮"}</span>
              <span>${p.value > 0 ? `$${Number(p.value).toLocaleString()}` : ""}</span>
            </div>
          </div>
        `;
      })
      .join("");

    el.prizeList.querySelectorAll(".prize-card").forEach((card) => {
      card.addEventListener("click", async () => {
        if (isRolling) return;
        selectedPrizeId = card.dataset.prizeId;
        const p = (store.state.prizes || []).find((x) => x.id === selectedPrizeId);
        renderSidebarPrizes();
        renderStageHeader();
        resetStageDisplay();
        if (p) {
          await store.save((s) => {
            s.liveStage = {
              selectedPrizeId: p.id,
              status: "idle",
              prizeName: p.name,
              prizeSponsor: p.sponsor || "",
              lastWinners: [],
              actionId: Date.now()
            };
          });
        }
      });
    });
  }

  function renderStageHeader() {
    const state = store.state;
    const prize = getSelectedPrize();
    const currentRound = getCurrentRound(state);
    const roundWinners = getRoundWinners(state, currentRound);
    const wonIdsThisRound = new Set(roundWinners.map((w) => w.guestId));
    const availCount = (state.guests || []).filter((g) => !wonIdsThisRound.has(g.id)).length;
    const stats = getInternalStats(state);

    el.stageGuestRem.textContent = availCount;

    if (currentRound >= 2) {
      el.stageRoundBadge.textContent = `🔥 第 ${currentRound} 輪加碼摸彩`;
      el.stageRoundBadge.classList.remove("hidden");
    } else {
      el.stageRoundBadge.classList.add("hidden");
    }

    if (stats.shouldPromptNextRound) {
      el.nextRoundNumLabel.textContent = currentRound + 1;
      el.btnNextRoundQuick.classList.remove("hidden");
    } else {
      el.btnNextRoundQuick.classList.add("hidden");
    }

    if (!prize) {
      el.stagePrizeTier.textContent = "等待設定";
      el.stagePrizeSponsor.textContent = "";
      el.stagePrizeName.textContent = "請先由右上角「活動管理」匯入名單與禮品";
      el.stagePrizeRem.textContent = "0";
      el.stagePrizeTotal.textContent = "0";
      el.currentPrizeWonCount.textContent = "0";
      el.btnDraw.disabled = true;
      renderStageWinnersStrip([]);
      return;
    }

    const rem = getPrizeRemaining(state, prize.id);
    const prizeWinners = (state.winners || []).filter((w) => w.prizeId === prize.id);

    el.stagePrizeTier.textContent = prize.sponsor || "校慶晚宴精選好禮";
    el.stagePrizeSponsor.textContent = prize.value > 0 ? `市價 NT$ ${Number(prize.value).toLocaleString()}` : "";
    el.stagePrizeName.textContent = prize.name;
    el.stagePrizeRem.textContent = rem;
    el.stagePrizeTotal.textContent = prize.quantity;
    el.currentPrizeWonCount.textContent = prizeWinners.length;

    el.btnDraw.disabled = !isRolling && (rem <= 0 || (availCount <= 0 && !stats.shouldPromptNextRound));
    renderStageWinnersStrip(prizeWinners);
  }

  function renderStageWinnersStrip(prizeWinners) {
    if (!prizeWinners || prizeWinners.length === 0) {
      el.stageWinnersList.innerHTML = `<span style="color:var(--text-muted); font-size:13px;">本獎項尚未抽出得主</span>`;
      return;
    }
    el.stageWinnersList.innerHTML = prizeWinners
      .map(
        (w) => `
        <span class="winner-chip">
          <strong>${escapeHtml(w.guestName)}</strong>
          <small style="opacity:.75">${escapeHtml(w.guestUnit || roleLabel(w.guestRole))}</small>
          <button data-revoke-id="${escapeHtml(w.id)}" title="取消資格並補抽">✕</button>
        </span>
      `
      )
      .join("");

    el.stageWinnersList.querySelectorAll("[data-revoke-id]").forEach((btn) => {
      btn.addEventListener("click", () => revokeWinner(btn.dataset.revokeId));
    });
  }

  function resetStageDisplay() {
    const prize = getSelectedPrize();
    const rem = prize ? getPrizeRemaining(store.state, prize.id) : 0;
    el.drawStageCard.classList.remove("is-rolling", "celebrating");
    el.drawDisplay.className = "draw-display idle";
    el.drawDisplay.innerHTML = `
      <div class="idle-prompt">
        <div class="idle-icon">${rem > 0 ? "🏆" : "✅"}</div>
        <div class="idle-text">${rem > 0 ? "準備就緒，點擊「開始摸彩」或按空白鍵啟動" : "本獎項已全數抽出完畢，請選擇下一個獎項"}</div>
      </div>
    `;
  }

  function openNextRoundModal() {
    const stats = getInternalStats(store.state);
    const nextRound = stats.currentRound + 1;
    el.nextRoundTitle.textContent = `第 ${stats.currentRound} 輪摸彩圓滿完成！`;
    el.nextRoundDesc.innerHTML = `目前場上尚有 <strong>${stats.remainingPrizeSlots} 份</strong>好禮等待抽出。<br/>是否立即開啟 <strong>第 ${nextRound} 輪加碼摸彩</strong>，讓全體來賓重新獲得抽獎資格？`;
    el.btnConfirmNextRound.textContent = `✨ 開啟第 ${nextRound} 輪摸彩`;
    el.nextRoundModal.classList.remove("hidden");
  }

  async function enterNextRound() {
    const nextRound = getCurrentRound(store.state) + 1;
    el.nextRoundModal.classList.add("hidden");
    const prize = getSelectedPrize();
    await store.save((s) => {
      s.currentRound = nextRound;
      s.liveStage = {
        selectedPrizeId: prize ? prize.id : null,
        status: "idle",
        prizeName: prize ? prize.name : "第 " + nextRound + " 輪加碼摸彩",
        prizeSponsor: prize ? prize.sponsor || "" : "",
        lastWinners: [],
        actionId: Date.now()
      };
    });
    resetStageDisplay();
    playWinSound();
    launchConfetti();
    toast(`🔥 已開啟第 ${nextRound} 輪加碼摸彩！全體來賓重新進入抽獎池`);
  }

  /* =========================================================
     抽獎流程（開始滾動 → 停止揭曉）
     ========================================================= */
  async function startRolling() {
    const prize = getSelectedPrize();
    if (!prize) return toast("請先匯入禮品清單");
    const rem = getPrizeRemaining(store.state, prize.id);
    if (rem <= 0) return toast("此獎項已全數抽完");

    const stats = getInternalStats(store.state);
    if (stats.shouldPromptNextRound) {
      openNextRoundModal();
      return;
    }

    const currentRound = getCurrentRound(store.state);
    const wonIds = new Set(getRoundWinners(store.state, currentRound).map((w) => w.guestId));
    const pool = (store.state.guests || []).filter((g) => !wonIds.has(g.id));
    if (pool.length === 0) {
      if (stats.remainingPrizeSlots > 0) {
        openNextRoundModal();
      } else {
        toast("所有來賓皆已中獎");
      }
      return;
    }

    isRolling = true;
    rollStep = 0;
    el.btnDrawLabel.textContent = "停止揭曉";
    el.drawStageCard.classList.remove("celebrating");
    el.drawStageCard.classList.add("is-rolling");
    el.drawDisplay.className = "draw-display rolling";

    // 同步通知投影大螢幕進入滾動狀態
    store.save((s) => {
      s.liveStage = {
        selectedPrizeId: prize.id,
        status: "rolling",
        prizeName: prize.name,
        prizeSponsor: prize.sponsor || "",
        lastWinners: [],
        actionId: Date.now()
      };
    });

    const renderFlash = () => {
      const sample = pickRandomItem(pool);
      if (!sample) return;
      el.drawDisplay.innerHTML = `
        <div class="single-spotlight">
          <div class="spotlight-badge">🥁 緊張倒數・抽獎進行中 🥁</div>
          <div class="spotlight-name">${escapeHtml(sample.name)}</div>
          <div class="spotlight-unit">${escapeHtml(sample.unit || roleLabel(sample.role))}</div>
        </div>
      `;
      playTickSound(rollStep++);
    };

    renderFlash();
    rollTimer = setInterval(renderFlash, 62);
  }

  async function stopAndReveal() {
    if (!isRolling) return;
    clearInterval(rollTimer);
    rollTimer = null;
    isRolling = false;
    el.btnDrawLabel.textContent = "開始摸彩";
    el.drawStageCard.classList.remove("is-rolling");

    const prize = getSelectedPrize();
    if (!prize) return;

    const rem = getPrizeRemaining(store.state, prize.id);
    const selectVal = el.drawCountSelect.value;
    const count = selectVal === "all" ? rem : Math.min(rem, Math.max(1, parseInt(selectVal, 10) || 1));

    const chosenGuests = drawWinnersForPrize(store.state, prize, count);
    if (chosenGuests.length === 0) {
      const st = getInternalStats(store.state);
      resetStageDisplay();
      if (st.shouldPromptNextRound) {
        openNextRoundModal();
      } else {
        toast("無可抽出的來賓");
      }
      return;
    }

    const currentRound = getCurrentRound(store.state);
    const nowIso = new Date().toISOString();
    const newRecords = chosenGuests.map((g) => ({
      id: uid("win"),
      round: currentRound,
      prizeId: prize.id,
      prizeName: prize.name,
      prizeValue: Number(prize.value || 0),
      guestId: g.id,
      guestName: g.name,
      guestRole: g.role,
      guestUnit: g.unit || "",
      drawnAt: nowIso
    }));

    await store.save((s) => {
      s.winners.unshift(...newRecords);
      s.liveStage = {
        selectedPrizeId: prize.id,
        status: "revealed",
        prizeName: prize.name,
        prizeSponsor: prize.sponsor || "",
        lastWinners: chosenGuests.map((g) => ({
          guestName: g.name,
          guestRole: g.role,
          guestUnit: g.unit || ""
        })),
        actionId: Date.now()
      };
    });

    // 豪華揭曉畫面（觸發聚光燈旋轉＋金屬微光掃過）
    el.drawStageCard.classList.remove("celebrating");
    void el.drawStageCard.offsetWidth;
    el.drawStageCard.classList.add("celebrating");

    el.drawDisplay.className = "draw-display revealed";
    if (chosenGuests.length === 1) {
      const g = chosenGuests[0];
      el.drawDisplay.innerHTML = `
        <div class="single-spotlight">
          <div class="winner-crown">👑</div>
          <div class="spotlight-badge">✨ 恭喜幸運得主 ✨</div>
          <div class="spotlight-name">${escapeHtml(g.name)}</div>
          <div class="spotlight-unit">${escapeHtml(g.unit ? `${g.unit} · ${roleLabel(g.role)}` : roleLabel(g.role))}</div>
          <div class="spotlight-prize-ribbon">🎁 ${escapeHtml(prize.name)}</div>
        </div>
      `;
    } else {
      el.drawDisplay.innerHTML = `
        <div class="multi-winner-grid">
          ${chosenGuests
            .map(
              (g, idx) => `
              <div class="winner-tile" style="animation-delay:${idx * 0.08}s">
                <div style="font-size:20px;margin-bottom:4px;">🏆</div>
                <div class="winner-tile-name">${escapeHtml(g.name)}</div>
                <div class="winner-tile-sub">${escapeHtml(g.unit || roleLabel(g.role))}</div>
              </div>
            `
            )
            .join("")}
        </div>
      `;
    }

    playWinSound();
    launchConfetti();

    // 揭曉完畢後檢查是否已達成進入下一輪條件，稍作停留讓現場歡呼後自動彈出提醒
    const postStats = getInternalStats(store.state);
    if (postStats.shouldPromptNextRound) {
      setTimeout(() => {
        if (!isRolling && getInternalStats(store.state).shouldPromptNextRound) {
          openNextRoundModal();
        }
      }, 1800);
    }
  }

  let pendingRevokeWinnerId = null;

  function revokeWinner(winnerId) {
    const target = (store.state.winners || []).find((w) => w.id === winnerId);
    if (!target) return;
    pendingRevokeWinnerId = winnerId;
    el.revokeModalDesc.innerHTML = `確定要撤銷 <strong>${escapeHtml(target.guestName)}</strong> 的「<strong>${escapeHtml(target.prizeName)}</strong>」得獎紀錄嗎？<br/><span style="font-size:13px;">釋放後的獎品名額會回到該獎項供補抽。若對方未到場，建議一併從「抽獎名冊」移出。</span>`;
    el.revokeModal.classList.remove("hidden");
  }

  async function executeRevoke(removeGuest) {
    const winnerId = pendingRevokeWinnerId;
    pendingRevokeWinnerId = null;
    el.revokeModal.classList.add("hidden");
    if (!winnerId) return;

    const target = (store.state.winners || []).find((w) => w.id === winnerId);
    if (!target) return;

    await store.save((s) => {
      s.winners = s.winners.filter((w) => w.id !== winnerId);
      if (removeGuest) {
        s.guests = s.guests.filter((g) => g.id !== target.guestId);
      }
    });

    if (removeGuest) {
      toast(`已撤銷 ${target.guestName} 的得獎紀錄，並從抽獎名冊移出`);
    } else {
      toast(`已撤銷 ${target.guestName} 的得獎紀錄（保留於抽獎名冊）`);
    }
  }

  /* =========================================================
     管理後台表格渲染
     ========================================================= */
  function renderAdminTables() {
    renderGuestTable();
    renderPrizeTable();
    renderWinnerTable();
    renderSettingsPane();
  }

  function renderGuestTable() {
    const state = store.state;
    // 依 guestId 彙整所有中獎紀錄（支援顯示中 2 份以上）
    const winMap = new Map();
    (state.winners || []).slice().reverse().forEach((w) => {
      if (!winMap.has(w.guestId)) winMap.set(w.guestId, []);
      winMap.get(w.guestId).push(w);
    });

    const kw = (el.guestSearch.value || "").trim().toLowerCase();
    const roleFilter = el.guestRoleFilter.value;
    const winFilter = el.guestWinFilter ? el.guestWinFilter.value : "all";

    const totalStaff = state.guests.filter((g) => g.role === "staff").length;
    const totalVol = state.guests.filter((g) => g.role === "volunteer").length;
    const multiWinnersCount = state.guests.filter((g) => (winMap.get(g.id)?.length || 0) >= 2).length;
    el.guestSummaryBar.textContent = `共 ${state.guests.length} 位來賓（教職員工 ${totalStaff} 位、志工 ${totalVol} 位${multiWinnersCount > 0 ? `｜其中 ${multiWinnersCount} 位已中 2 份以上` : ""}）`;

    const filtered = state.guests.filter((g) => {
      const cnt = winMap.get(g.id)?.length || 0;
      if (roleFilter !== "all" && g.role !== roleFilter) return false;
      if (winFilter === "0" && cnt !== 0) return false;
      if (winFilter === "1" && cnt !== 1) return false;
      if (winFilter === "2+" && cnt < 2) return false;
      if (kw && !`${g.name} ${g.unit || ""}`.toLowerCase().includes(kw)) return false;
      return true;
    });

    if (filtered.length === 0) {
      el.guestTableBody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">目前無符合條件的來賓資料</td></tr>`;
      return;
    }

    const renderWinCell = (wins) => {
      if (!wins || wins.length === 0) {
        return `<span class="status-wait">尚未中獎</span>`;
      }
      const listHtml = wins
        .map((w) => `第${Math.max(1, Number(w.round || 1))}輪：${escapeHtml(w.prizeName)}`)
        .join("、");
      if (wins.length >= 2) {
        return `<span class="multi-win-badge">🏆 已中 ${wins.length} 份</span><div class="win-list-sub">${listHtml}</div>`;
      }
      return `<span class="status-won">已中 1 份</span><div class="win-list-sub">${listHtml}</div>`;
    };

    el.guestTableBody.innerHTML = filtered
      .map((g, i) => {
        const wins = winMap.get(g.id) || [];
        if (editingGuestId === g.id) {
          return `
            <tr data-edit-guest-row="${escapeHtml(g.id)}">
              <td>${i + 1}</td>
              <td><input type="text" class="cell-input" id="editGuestName" value="${escapeHtml(g.name)}" /></td>
              <td>
                <select class="cell-select" id="editGuestRole">
                  <option value="staff" ${g.role === "staff" ? "selected" : ""}>教職員工</option>
                  <option value="volunteer" ${g.role === "volunteer" ? "selected" : ""}>志工</option>
                </select>
              </td>
              <td><input type="text" class="cell-input" id="editGuestUnit" value="${escapeHtml(g.unit || "")}" /></td>
              <td>${renderWinCell(wins)}</td>
              <td>
                <button class="table-action-btn save" data-save-guest="${escapeHtml(g.id)}">儲存</button>
                <button class="table-action-btn" data-cancel-guest>取消</button>
              </td>
            </tr>
          `;
        }
        return `
          <tr>
            <td>${i + 1}</td>
            <td><strong>${escapeHtml(g.name)}</strong></td>
            <td><span class="role-pill ${g.role}">${roleLabel(g.role)}</span></td>
            <td>${escapeHtml(g.unit || "-")}</td>
            <td>${renderWinCell(wins)}</td>
            <td>
              <button class="table-action-btn" data-edit-guest="${escapeHtml(g.id)}">編輯</button>
              <button class="table-action-btn del" data-del-guest="${escapeHtml(g.id)}">刪除</button>
            </td>
          </tr>
        `;
      })
      .join("");

    el.guestTableBody.querySelectorAll("[data-edit-guest]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingGuestId = btn.dataset.editGuest;
        renderGuestTable();
        el.guestTableBody.querySelector("#editGuestName")?.focus();
      });
    });

    el.guestTableBody.querySelectorAll("[data-cancel-guest]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingGuestId = null;
        renderGuestTable();
      });
    });

    el.guestTableBody.querySelectorAll("[data-save-guest]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.saveGuest;
        const name = (el.guestTableBody.querySelector("#editGuestName")?.value || "").trim();
        const role = el.guestTableBody.querySelector("#editGuestRole")?.value || "staff";
        const unit = (el.guestTableBody.querySelector("#editGuestUnit")?.value || "").trim();
        if (!name) return toast("來賓姓名不可空白");
        editingGuestId = null;
        await store.save((s) => {
          const target = s.guests.find((x) => x.id === id);
          if (target) {
            target.name = name;
            target.role = role;
            target.unit = unit;
          }
          s.winners.forEach((w) => {
            if (w.guestId === id) {
              w.guestName = name;
              w.guestRole = role;
              w.guestUnit = unit;
            }
          });
        });
        toast(`已更新來賓：${name}`);
      });
    });

    el.guestTableBody.querySelectorAll("[data-del-guest]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.delGuest;
        if (editingGuestId === id) editingGuestId = null;
        await store.save((s) => {
          s.guests = s.guests.filter((g) => g.id !== id);
          s.winners = s.winners.filter((w) => w.guestId !== id);
        });
      });
    });
  }

  function renderPrizeTable() {
    const state = store.state;
    const totalQty = state.prizes.reduce((sum, p) => sum + Number(p.quantity || 0), 0);
    el.prizeSummaryBar.textContent = `共 ${state.prizes.length} 種禮品，合計 ${totalQty} 份`;

    if (state.prizes.length === 0) {
      el.prizeTableBody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">尚未建立禮品清單</td></tr>`;
      return;
    }

    el.prizeTableBody.innerHTML = state.prizes
      .map((p, idx) => {
        const rem = getPrizeRemaining(state, p.id);
        if (editingPrizeId === p.id) {
          return `
            <tr data-edit-prize-row="${escapeHtml(p.id)}">
              <td>${idx + 1}</td>
              <td><input type="text" class="cell-input" id="editPrizeName" value="${escapeHtml(p.name)}" /></td>
              <td><input type="number" class="cell-input" id="editPrizeValue" min="0" step="1" value="${Number(p.value || 0)}" /></td>
              <td><input type="number" class="cell-input" id="editPrizeQty" min="1" step="1" value="${Number(p.quantity || 1)}" /></td>
              <td><input type="text" class="cell-input" id="editPrizeSponsor" value="${escapeHtml(p.sponsor || "")}" /></td>
              <td>
                <button class="table-action-btn save" data-save-prize="${escapeHtml(p.id)}">儲存</button>
                <button class="table-action-btn" data-cancel-prize>取消</button>
              </td>
            </tr>
          `;
        }
        return `
          <tr>
            <td>${idx + 1}</td>
            <td><strong>${escapeHtml(p.name)}</strong></td>
            <td>NT$ ${Number(p.value || 0).toLocaleString()}</td>
            <td>${rem} / ${p.quantity}</td>
            <td>${escapeHtml(p.sponsor || "-")}</td>
            <td>
              <button class="table-action-btn" data-edit-prize="${escapeHtml(p.id)}">編輯</button>
              <button class="table-action-btn" data-move-prize="${idx}" data-dir="-1" title="上移">↑</button>
              <button class="table-action-btn" data-move-prize="${idx}" data-dir="1" title="下移">↓</button>
              <button class="table-action-btn del" data-del-prize="${escapeHtml(p.id)}">刪除</button>
            </td>
          </tr>
        `;
      })
      .join("");

    el.prizeTableBody.querySelectorAll("[data-edit-prize]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingPrizeId = btn.dataset.editPrize;
        renderPrizeTable();
        el.prizeTableBody.querySelector("#editPrizeName")?.focus();
      });
    });

    el.prizeTableBody.querySelectorAll("[data-cancel-prize]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingPrizeId = null;
        renderPrizeTable();
      });
    });

    el.prizeTableBody.querySelectorAll("[data-save-prize]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.savePrize;
        const name = (el.prizeTableBody.querySelector("#editPrizeName")?.value || "").trim();
        const value = parseCurrency(el.prizeTableBody.querySelector("#editPrizeValue")?.value);
        const qty = parseInt(el.prizeTableBody.querySelector("#editPrizeQty")?.value || "1", 10);
        const sponsor = (el.prizeTableBody.querySelector("#editPrizeSponsor")?.value || "").trim();
        if (!name) return toast("禮品名稱不可空白");
        const drawnCount = (store.state.winners || []).filter((w) => w.prizeId === id).length;
        if (Number.isNaN(qty) || qty < Math.max(1, drawnCount)) {
          return toast(`數量不可小於已抽出人數（${drawnCount}）`);
        }
        editingPrizeId = null;
        await store.save((s) => {
          const target = s.prizes.find((x) => x.id === id);
          if (target) {
            target.name = name;
            target.value = value;
            target.quantity = qty;
            target.sponsor = sponsor;
          }
          s.winners.forEach((w) => {
            if (w.prizeId === id) {
              w.prizeName = name;
              w.prizeValue = value;
            }
          });
        });
        toast(`已更新禮品：${name}`);
      });
    });

    el.prizeTableBody.querySelectorAll("[data-move-prize]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const idx = Number(btn.dataset.movePrize);
        const dir = Number(btn.dataset.dir);
        const target = idx + dir;
        if (target < 0 || target >= store.state.prizes.length) return;
        await store.save((s) => {
          const arr = s.prizes;
          [arr[idx], arr[target]] = [arr[target], arr[idx]];
        });
      });
    });

    el.prizeTableBody.querySelectorAll("[data-del-prize]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.delPrize;
        if (editingPrizeId === id) editingPrizeId = null;
        await store.save((s) => {
          s.prizes = s.prizes.filter((p) => p.id !== id);
        });
      });
    });
  }

  function renderWinnerTable() {
    const state = store.state;
    const kw = (el.winnerSearch.value || "").trim().toLowerCase();
    el.winnerSummaryBar.textContent = `目前已抽出 ${state.winners.length} 位得獎者`;

    const filtered = state.winners.filter((w) => {
      if (!kw) return true;
      return `${w.guestName} ${w.prizeName} ${w.guestUnit || ""}`.toLowerCase().includes(kw);
    });

    if (filtered.length === 0) {
      el.winnerTableBody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:var(--text-muted);padding:24px;">目前尚無中獎紀錄</td></tr>`;
      return;
    }

    el.winnerTableBody.innerHTML = filtered
      .map((w, i) => {
        const t = new Date(w.drawnAt).toLocaleTimeString("zh-TW", { hour12: false });
        const rNum = Math.max(1, Number(w.round || 1));
        return `
          <tr>
            <td>${filtered.length - i}</td>
            <td>第 ${rNum} 輪</td>
            <td><strong>${escapeHtml(w.prizeName)}</strong></td>
            <td>NT$ ${Number(w.prizeValue || 0).toLocaleString()}</td>
            <td><strong>${escapeHtml(w.guestName)}</strong></td>
            <td><span class="role-pill ${w.guestRole}">${roleLabel(w.guestRole)}</span></td>
            <td>${escapeHtml(w.guestUnit || "-")}</td>
            <td>${t}</td>
            <td><button class="table-action-btn del" data-revoke-win="${escapeHtml(w.id)}">撤銷</button></td>
          </tr>
        `;
      })
      .join("");

    el.winnerTableBody.querySelectorAll("[data-revoke-win]").forEach((btn) => {
      btn.addEventListener("click", () => revokeWinner(btn.dataset.revokeWin));
    });
  }

  function renderSettingsPane() {
    el.inputEventTitle.value = store.state.eventTitle || "";
    el.inputEventSubtitle.value = store.state.eventSubtitle || "";
    el.inputEventId.value = store.eventId;

    document.querySelectorAll("[data-theme-pick]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.themePick === store.state.theme);
    });

    const cfg = store.getFirebaseConfig();
    if (cfg && !el.inputFbJson.value.trim()) {
      el.inputFbJson.value = JSON.stringify(cfg, null, 2);
    }
  }

  /* =========================================================
     Excel / CSV 匯入與匯出（SheetJS）
     ========================================================= */
  function readSpreadsheetFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          const wb = window.XLSX.read(data, { type: "array" });
          const firstSheet = wb.Sheets[wb.SheetNames[0]];
          const rows = window.XLSX.utils.sheet_to_json(firstSheet, { defval: "" });
          resolve(rows);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
  }

  function pickCol(row, keys) {
    const rowKeys = Object.keys(row);
    for (const k of keys) {
      const hit = rowKeys.find((rk) => rk.trim().toLowerCase() === k.toLowerCase());
      if (hit !== undefined && String(row[hit]).trim() !== "") return row[hit];
    }
    for (const k of keys) {
      const hit = rowKeys.find((rk) => rk.trim().toLowerCase().includes(k.toLowerCase()));
      if (hit !== undefined && String(row[hit]).trim() !== "") return row[hit];
    }
    return "";
  }

  async function handleImportGuests(file) {
    if (!file) return;
    try {
      const rows = await readSpreadsheetFile(file);
      const parsed = rows
        .map((r) => {
          const name = String(pickCol(r, ["姓名", "名稱", "來賓", "name"])).trim();
          if (!name) return null;
          const roleRaw = pickCol(r, ["身分", "身份", "類別", "角色", "職別", "role", "type"]);
          const unit = String(pickCol(r, ["處室", "單位", "組別", "部門", "職稱", "unit", "department"])).trim();
          return {
            id: uid("g"),
            name,
            role: normalizeRole(roleRaw),
            unit
          };
        })
        .filter(Boolean);

      if (parsed.length === 0) {
        return toast("未偵測到有效來賓資料，請確認欄位包含「姓名」、「身分」");
      }

      const mode = el.guestImportMode.value;
      await store.save((s) => {
        if (mode === "replace") {
          s.currentRound = 1;
          s.guests = parsed;
          s.winners = [];
        } else {
          s.guests = s.guests.concat(parsed);
        }
      });
      toast(`成功匯入 ${parsed.length} 位來賓！`);
    } catch (err) {
      console.error(err);
      toast("讀取檔案失敗，請確認格式為 .xlsx / .xls / .csv");
    }
  }

  async function handleImportPrizes(file) {
    if (!file) return;
    try {
      const rows = await readSpreadsheetFile(file);
      const parsed = rows
        .map((r) => {
          const name = String(pickCol(r, ["禮品名稱", "獎品名稱", "獎項名稱", "獎項", "品名", "名稱", "name", "prize"])).trim();
          if (!name) return null;
          const value = parseCurrency(pickCol(r, ["價值", "金額", "單價", "市價", "value", "price"]));
          const qtyRaw = parseInt(String(pickCol(r, ["數量", "名額", "件數", "qty", "quantity"]) || "1").replace(/[^0-9]/g, ""), 10);
          const quantity = Number.isNaN(qtyRaw) || qtyRaw < 1 ? 1 : qtyRaw;
          const sponsor = String(pickCol(r, ["贊助", "贊助者", "贊助單位", "獎項等級", "備註", "sponsor", "note"])).trim();
          return {
            id: uid("p"),
            name,
            value,
            quantity,
            sponsor
          };
        })
        .filter(Boolean);

      if (parsed.length === 0) {
        return toast("未偵測到有效禮品資料，請確認欄位包含「禮品名稱」、「價值」、「數量」");
      }

      const mode = el.prizeImportMode.value;
      await store.save((s) => {
        if (mode === "replace") {
          s.prizes = parsed;
        } else {
          s.prizes = s.prizes.concat(parsed);
        }
      });
      selectedPrizeId = store.state.prizes[0]?.id || null;
      toast(`成功匯入 ${parsed.length} 項禮品！`);
    } catch (err) {
      console.error(err);
      toast("讀取禮品檔案失敗，請確認格式為 .xlsx / .xls / .csv");
    }
  }

  function downloadTemplate(filename, rows) {
    const ws = window.XLSX.utils.json_to_sheet(rows);
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, "範本");
    window.XLSX.writeFile(wb, filename);
  }

  function exportWinnersExcel() {
    const winners = store.state.winners || [];
    if (winners.length === 0) return toast("目前尚無中獎紀錄可匯出");
    const rows = winners
      .slice()
      .reverse()
      .map((w, idx) => ({
        序號: idx + 1,
        輪次: `第 ${Math.max(1, Number(w.round || 1))} 輪`,
        禮品名稱: w.prizeName,
        禮品價值: w.prizeValue,
        得獎者姓名: w.guestName,
        身分: roleLabel(w.guestRole),
        處室單位: w.guestUnit || "",
        抽出時間: new Date(w.drawnAt).toLocaleString("zh-TW", { hour12: false })
      }));
    const ws = window.XLSX.utils.json_to_sheet(rows);
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, "得獎名單");
    window.XLSX.writeFile(wb, `校慶晚宴摸彩得獎清冊_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  async function loadDemoData() {
    if ((store.state.guests.length > 0 || store.state.prizes.length > 0) && !confirm("載入範例資料將會覆蓋目前的來賓、禮品與中獎紀錄，確定繼續嗎？")) {
      return;
    }
    const demoGuests = [];
    const units = ["教務處", "學務處", "總務處", "輔導室", "國文科", "英文科", "數學科", "自然科"];
    for (let i = 1; i <= 20; i++) {
      demoGuests.push({
        id: uid("g"),
        name: `教職來賓 ${String(i).padStart(2, "0")}`,
        role: "staff",
        unit: units[i % units.length]
      });
    }
    for (let i = 1; i <= 15; i++) {
      demoGuests.push({
        id: uid("g"),
        name: `愛心志工 ${String(i).padStart(2, "0")}`,
        role: "volunteer",
        unit: "家長志工團"
      });
    }
    const demoPrizes = [
      { id: uid("p"), name: "特獎 · Apple iPad 平板電腦", value: 11900, quantity: 1, sponsor: "校長室敬贈" },
      { id: uid("p"), name: "頭獎 · 55 吋 4K 智慧聯網電視", value: 9800, quantity: 1, sponsor: "家長會長敬贈" },
      { id: uid("p"), name: "貳獎 · 高級氣炸鍋", value: 3200, quantity: 3, sponsor: "校友會敬贈" },
      { id: uid("p"), name: "參獎 · 連鎖賣場禮券 1,000 元", value: 1000, quantity: 5, sponsor: "家長會敬贈" },
      { id: uid("p"), name: "普獎 · 精緻保溫瓶禮盒", value: 600, quantity: 8, sponsor: "校慶籌備會" },
      { id: uid("p"), name: "幸運獎 · 超商商品卡 300 元", value: 300, quantity: 7, sponsor: "校慶籌備會" }
    ];
    await store.save((s) => {
      s.currentRound = 1;
      s.guests = demoGuests;
      s.prizes = demoPrizes;
      s.winners = [];
    });
    selectedPrizeId = demoPrizes[0].id;
    resetStageDisplay();
    toast("已載入範例資料（20 位教職員工、15 位志工、25 份禮品）");
  }

  /* =========================================================
     隱藏維護設定（不於公開畫面呈現，驗證後動態建立，關閉即銷毀）
     觸發方式：
     1. 連點「活動管理」頁尾版本號 5 下
     2. 快捷鍵 Ctrl + Shift + Alt + M
     ========================================================= */
  let verClickCount = 0;
  let verClickTimer = null;

  function closeMaintHost() {
    el.sysMaintHost.innerHTML = "";
  }

  function openMaintAuthPrompt() {
    closeMaintHost();
    const wrap = document.createElement("div");
    wrap.className = "maint-backdrop";
    wrap.innerHTML = `
      <div class="maint-box" style="width:min(340px,100%);">
        <h3><span>系統維護驗證</span><button type="button" class="close-btn" id="mCloseAuth">✕</button></h3>
        <input type="password" id="mPassInput" placeholder="請輸入維護暗號" autocomplete="off" style="padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.4);color:#fff;font-size:15px;" />
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="ghost-btn" id="mCancelAuth">取消</button>
          <button type="button" class="accent-btn" id="mConfirmAuth">確認</button>
        </div>
      </div>
    `;
    el.sysMaintHost.appendChild(wrap);

    const input = wrap.querySelector("#mPassInput");
    setTimeout(() => input.focus(), 30);

    const verify = () => {
      const expected = String((store.state._ext && store.state._ext.pk) || "2026");
      if (input.value === expected) {
        openMaintConfigPanel();
      } else {
        input.value = "";
        input.placeholder = "驗證未通過";
      }
    };

    wrap.querySelector("#mCloseAuth").onclick = closeMaintHost;
    wrap.querySelector("#mCancelAuth").onclick = closeMaintHost;
    wrap.querySelector("#mConfirmAuth").onclick = verify;
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") verify();
      if (e.key === "Escape") closeMaintHost();
    });
  }

  function openMaintConfigPanel() {
    closeMaintHost();
    const ext = { en: true, sg: true, vn: 1, vd: 3, r2p: 30, bt: 1000, pk: "2026", ...(store.state._ext || {}) };
    const wrap = document.createElement("div");
    wrap.className = "maint-backdrop";
    wrap.innerHTML = `
      <div class="maint-box" style="max-height:90vh;overflow-y:auto;">
        <h3>
          <span>進階分配參數設定</span>
          <button type="button" class="close-btn" id="mClosePanel">✕</button>
        </h3>

        <div class="maint-row">
          <label for="mEn">啟用進階分配規則</label>
          <input type="checkbox" id="mEn" ${ext.en ? "checked" : ""} style="width:18px;height:18px;" />
        </div>

        <div class="maint-row">
          <label for="mSg">第 1 輪教職員工 100% 保底中獎</label>
          <input type="checkbox" id="mSg" ${ext.sg ? "checked" : ""} style="width:18px;height:18px;" />
        </div>

        <div class="field-group">
          <label>第 1 輪志工中獎比例上限（預設 1/3）</label>
          <div class="ratio-presets" id="mPresets">
            <button type="button" data-r="1/3">1/3 (33.3%)</button>
            <button type="button" data-r="1/2">1/2 (50%)</button>
            <button type="button" data-r="1/4">1/4 (25%)</button>
            <button type="button" data-r="1/5">1/5 (20%)</button>
            <button type="button" data-r="0/1">0% (不中)</button>
            <button type="button" data-r="1/1">100% (無上限)</button>
          </div>
          <div class="row-gap" style="margin-top:6px;">
            <input type="number" id="mVn" min="0" step="1" value="${ext.vn}" style="width:90px;" />
            <span>/</span>
            <input type="number" id="mVd" min="1" step="1" value="${ext.vd}" style="width:90px;" />
            <span id="mPctLabel" style="font-size:13px;color:var(--gold-light);"></span>
          </div>
        </div>

        <div class="field-group">
          <label for="mR2p">第 2 輪起志工最高得獎上限（%，預設 30%）</label>
          <div class="ratio-presets" id="mR2Presets">
            <button type="button" data-r2="30">30%</button>
            <button type="button" data-r2="25">25%</button>
            <button type="button" data-r2="20">20%</button>
            <button type="button" data-r2="10">10%</button>
            <button type="button" data-r2="0">0%</button>
          </div>
          <div class="row-gap" style="margin-top:6px;">
            <input type="number" id="mR2p" min="0" max="100" step="1" value="${ext.r2p}" style="width:100px;" />
            <span>%</span>
          </div>
        </div>

        <div class="field-group">
          <label for="mBt">大獎保護門檻（價值 ≥ 此金額僅限教職員工抽中，單位：元）</label>
          <input type="number" id="mBt" min="0" step="100" value="${ext.bt}" />
        </div>

        <div class="maint-stat-box" id="mLivePreview"></div>

        <div class="field-group">
          <label for="mPk">變更維護暗號（留空維持原暗號）</label>
          <input type="password" id="mPk" placeholder="目前暗號不顯示，輸入新暗號即可更新" autocomplete="off" />
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-size:12px;color:var(--text-muted);">按 Esc 可立即關閉且不留痕跡</span>
          <div style="display:flex;gap:8px;">
            <button type="button" class="ghost-btn" id="mCancelPanel">取消</button>
            <button type="button" class="accent-btn" id="mSavePanel">儲存並隱藏</button>
          </div>
        </div>
      </div>
    `;
    el.sysMaintHost.appendChild(wrap);

    const elEn = wrap.querySelector("#mEn");
    const elSg = wrap.querySelector("#mSg");
    const elVn = wrap.querySelector("#mVn");
    const elVd = wrap.querySelector("#mVd");
    const elR2p = wrap.querySelector("#mR2p");
    const elBt = wrap.querySelector("#mBt");
    const elPk = wrap.querySelector("#mPk");
    const elPct = wrap.querySelector("#mPctLabel");
    const elPreview = wrap.querySelector("#mLivePreview");

    function updatePreview() {
      const vn = Math.max(0, Number(elVn.value || 0));
      const vd = Math.max(1, Number(elVd.value || 1));
      const r2p = Math.min(100, Math.max(0, Number(elR2p.value || 0)));
      const bt = Math.max(0, Number(elBt.value || 0));
      const pct = Math.min(100, (vn / vd) * 100);
      elPct.textContent = `約 ${pct.toFixed(1)}%`;

      wrap.querySelectorAll("#mPresets button").forEach((b) => {
        b.classList.toggle("active", b.dataset.r === `${vn}/${vd}`);
      });
      wrap.querySelectorAll("#mR2Presets button").forEach((b) => {
        b.classList.toggle("active", Number(b.dataset.r2) === r2p);
      });

      const tempState = {
        ...store.state,
        _ext: { en: elEn.checked, sg: elSg.checked, vn, vd, r2p, bt, pk: ext.pk }
      };
      const st = getInternalStats(tempState);
      const statusLine =
        st.shouldPromptNextRound
          ? `<div style="color:#fbbf24;font-weight:700;">✨ 本輪已達成條件（教職員工全中＋志工達上限），場上尚餘 ${st.remainingPrizeSlots} 份獎品，將提醒進入第 ${st.currentRound + 1} 輪！</div>`
          : st.staffShortfall > 0
          ? `<div style="color:#f87171;font-weight:700;">⚠ 警示：剩餘獎項（${st.remainingPrizeSlots} 份）少於未中獎教職員工（${st.availStaffCount} 位），還差 ${st.staffShortfall} 份獎品才能達成人人有獎！</div>`
          : `<div style="color:#4ade80;">✅ 目前第 ${st.currentRound} 輪精算正常：剩餘獎項 ${st.remainingPrizeSlots} 份（安全餘裕 ${st.safeSurplusForVol} 份）</div>`;

      elPreview.innerHTML = `
        <div>🔄 目前輪次：<strong>第 ${st.currentRound} 輪</strong></div>
        <div>👥 本輪教職員工：共 <strong>${st.totalStaff}</strong> 人（本輪已中 ${st.wonStaff} / 待抽 ${st.availStaffCount}）</div>
        <div>🤝 本輪志工配額：共 <strong>${st.totalVol}</strong> 人 → 本輪上限 <strong>${st.volCap}</strong> 人（已中 ${st.wonVol} / 實際有效剩餘 <strong>${st.effectiveVolQuota}</strong> 人）</div>
        <div>💎 大獎保護（≥ NT$ ${bt.toLocaleString()}）：共 <strong>${st.bigPrizeTypes}</strong> 種禮品（剩餘 ${st.bigPrizeRemainingSlots} 份），僅限教職員工抽中</div>
        ${statusLine}
      `;
    }

    wrap.querySelectorAll("#mPresets button").forEach((b) => {
      b.addEventListener("click", () => {
        const [n, d] = b.dataset.r.split("/").map(Number);
        elVn.value = n;
        elVd.value = d;
        updatePreview();
      });
    });

    wrap.querySelectorAll("#mR2Presets button").forEach((b) => {
      b.addEventListener("click", () => {
        elR2p.value = Number(b.dataset.r2);
        updatePreview();
      });
    });

    [elEn, elSg, elVn, elVd, elR2p, elBt].forEach((node) => node.addEventListener("input", updatePreview));
    updatePreview();

    wrap.querySelector("#mClosePanel").onclick = closeMaintHost;
    wrap.querySelector("#mCancelPanel").onclick = closeMaintHost;
    wrap.querySelector("#mSavePanel").onclick = async () => {
      const vn = Math.max(0, Number(elVn.value || 0));
      const vd = Math.max(1, Number(elVd.value || 1));
      const r2p = Math.min(100, Math.max(0, Number(elR2p.value || 0)));
      const bt = Math.max(0, Number(elBt.value || 0));
      const newPk = elPk.value.trim();
      await store.save((s) => {
        s._ext = {
          en: elEn.checked,
          sg: elSg.checked,
          vn,
          vd,
          r2p,
          bt,
          pk: newPk || (s._ext && s._ext.pk) || "2026"
        };
      });
      closeMaintHost();
      toast("系統參數已更新");
    };
  }

  /* =========================================================
     事件綁定
     ========================================================= */
  function parseFirebaseConfigInput(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return null;
    try {
      return JSON.parse(trimmed);
    } catch (_) {
      // 支援直接貼上 Firebase Console 的 JS 物件語法
      const match = trimmed.match(/\{[\s\S]*\}/);
      if (!match) return null;
      const jsonLike = match[0]
        .replace(/\/\/.*$/gm, "")
        .replace(/(['"])?([a-zA-Z0-9_]+)(['"])?\s*:/g, '"$2":')
        .replace(/'/g, '"')
        .replace(/,\s*}/g, "}");
      return JSON.parse(jsonLike);
    }
  }

  function bindEvents() {
    el.btnToggleSidebar?.addEventListener("click", () => {
      el.mainLayout.classList.toggle("sidebar-collapsed");
    });

    if (el.btnOpenStageWindow) {
      const stageUrl = new URL("index.html", window.location.href);
      stageUrl.searchParams.set("event", store.eventId);
      el.btnOpenStageWindow.href = stageUrl.toString();
    }

    el.btnSound?.addEventListener("click", async () => {
      await store.save((s) => {
        s.soundEnabled = !s.soundEnabled;
      });
    });

    el.btnFullscreen?.addEventListener("click", () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    el.btnDraw.addEventListener("click", () => {
      if (isRolling) stopAndReveal();
      else startRolling();
    });

    el.btnNextRoundQuick.addEventListener("click", openNextRoundModal);
    el.btnDismissNextRound.addEventListener("click", () => {
      el.nextRoundModal.classList.add("hidden");
    });
    el.btnConfirmNextRound.addEventListener("click", enterNextRound);

    el.btnRevokeAndDelete?.addEventListener("click", () => executeRevoke(true));
    el.btnRevokeKeep?.addEventListener("click", () => executeRevoke(false));
    el.btnRevokeCancel?.addEventListener("click", () => {
      pendingRevokeWinnerId = null;
      el.revokeModal.classList.add("hidden");
    });

    el.btnShowPrizeWinners.addEventListener("click", () => {
      el.stageWinnersStrip.classList.toggle("hidden");
    });
    el.btnCloseStrip.addEventListener("click", () => {
      el.stageWinnersStrip.classList.add("hidden");
    });

    // 活動管理彈窗
    el.btnOpenAdmin.addEventListener("click", () => {
      el.adminModal.classList.remove("hidden");
      renderAdminTables();
    });
    el.btnCloseAdmin.addEventListener("click", () => {
      el.adminModal.classList.add("hidden");
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-pane").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
      });
    });

    // 來賓管理
    el.inputImportGuests.addEventListener("change", (e) => {
      handleImportGuests(e.target.files[0]);
      e.target.value = "";
    });
    el.btnDownloadGuestTpl.addEventListener("click", () => {
      downloadTemplate("抽獎名冊範本.xlsx", [
        { 姓名: "王小明", 身分: "教職員工", 處室單位: "教務處" },
        { 姓名: "陳美華", 身分: "教職員工", 處室單位: "輔導室" },
        { 姓名: "林志強", 身分: "志工", 處室單位: "家長愛心志工團" }
      ]);
    });
    el.btnExportGuests.addEventListener("click", () => {
      if (!store.state.guests.length) return toast("目前無抽獎名冊可匯出");
      const winMap = new Map();
      (store.state.winners || []).slice().reverse().forEach((w) => {
        if (!winMap.has(w.guestId)) winMap.set(w.guestId, []);
        winMap.get(w.guestId).push(w);
      });
      downloadTemplate(
        `抽獎名冊_${new Date().toISOString().slice(0, 10)}.xlsx`,
        store.state.guests.map((g) => {
          const wins = winMap.get(g.id) || [];
          return {
            姓名: g.name,
            身分: roleLabel(g.role),
            處室單位: g.unit || "",
            累計中獎次數: wins.length,
            中獎品項: wins.map((w) => `第${Math.max(1, Number(w.round || 1))}輪：${w.prizeName}`).join("、")
          };
        })
      );
    });
    el.btnLoadDemoData.addEventListener("click", loadDemoData);
    el.guestSearch.addEventListener("input", renderGuestTable);
    el.guestRoleFilter.addEventListener("change", renderGuestTable);
    el.guestWinFilter?.addEventListener("change", renderGuestTable);
    el.btnClearGuests.addEventListener("click", async () => {
      if (!confirm("確定清空所有抽獎名冊與中獎紀錄嗎？")) return;
      await store.save((s) => {
        s.currentRound = 1;
        s.guests = [];
        s.winners = [];
      });
      resetStageDisplay();
      toast("已清空抽獎名冊");
    });
    el.formAddGuest.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = el.newGuestName.value.trim();
      if (!name) return;
      await store.save((s) => {
        s.guests.push({
          id: uid("g"),
          name,
          role: el.newGuestRole.value,
          unit: el.newGuestUnit.value.trim()
        });
      });
      el.newGuestName.value = "";
      el.newGuestUnit.value = "";
      toast(`已新增來賓：${name}`);
    });

    // 禮品管理
    el.inputImportPrizes.addEventListener("change", (e) => {
      handleImportPrizes(e.target.files[0]);
      e.target.value = "";
    });
    el.btnDownloadPrizeTpl.addEventListener("click", () => {
      downloadTemplate("禮品清單範本.xlsx", [
        { 禮品名稱: "頭獎 Apple iPad", 價值: 11900, 數量: 1, 贊助單位: "校長室" },
        { 禮品名稱: "貳獎 高級氣炸鍋", 價值: 3200, 數量: 3, 贊助單位: "家長會" },
        { 禮品名稱: "普獎 保溫瓶禮盒", 價值: 600, 數量: 10, 贊助單位: "校友會" }
      ]);
    });
    el.btnExportPrizes.addEventListener("click", () => {
      if (!store.state.prizes.length) return toast("目前無禮品清單可匯出");
      downloadTemplate(
        `禮品清單_${new Date().toISOString().slice(0, 10)}.xlsx`,
        store.state.prizes.map((p) => ({
          禮品名稱: p.name,
          價值: p.value,
          數量: p.quantity,
          贊助單位: p.sponsor || ""
        }))
      );
    });
    el.btnClearPrizes.addEventListener("click", async () => {
      if (!confirm("確定清空所有禮品清單嗎？")) return;
      await store.save((s) => {
        s.prizes = [];
      });
      selectedPrizeId = null;
      resetStageDisplay();
      toast("已清空禮品清單");
    });
    el.formAddPrize.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = el.newPrizeName.value.trim();
      if (!name) return;
      await store.save((s) => {
        s.prizes.push({
          id: uid("p"),
          name,
          value: parseCurrency(el.newPrizeValue.value),
          quantity: Math.max(1, parseInt(el.newPrizeQty.value, 10) || 1),
          sponsor: el.newPrizeSponsor.value.trim()
        });
      });
      el.newPrizeName.value = "";
      el.newPrizeValue.value = "";
      el.newPrizeQty.value = "1";
      el.newPrizeSponsor.value = "";
      toast(`已新增禮品：${name}`);
    });

    // 中獎紀錄
    el.winnerSearch.addEventListener("input", renderWinnerTable);
    el.btnExportWinners.addEventListener("click", exportWinnersExcel);
    el.btnResetWinners.addEventListener("click", async () => {
      if (!confirm("確定重置所有抽獎紀錄嗎？所有禮品數量、輪次與來賓資格都將恢復初始狀態。")) return;
      const prize = getSelectedPrize();
      await store.save((s) => {
        s.currentRound = 1;
        s.winners = [];
        s.liveStage = {
          selectedPrizeId: prize ? prize.id : null,
          status: "idle",
          prizeName: prize ? prize.name : "校慶晚宴摸彩即將開始",
          prizeSponsor: prize ? prize.sponsor || "" : "",
          lastWinners: [],
          actionId: Date.now()
        };
      });
      resetStageDisplay();
      toast("已重置所有抽獎紀錄並回到第 1 輪");
    });

    // 雲端與外觀
    document.querySelectorAll("[data-theme-pick]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await store.save((s) => {
          s.theme = btn.dataset.themePick;
        });
      });
    });

    el.btnSaveAppearance.addEventListener("click", async () => {
      await store.save((s) => {
        s.eventTitle = el.inputEventTitle.value.trim() || "校慶晚宴摸彩盛典";
        s.eventSubtitle = el.inputEventSubtitle.value.trim() || "ANNIVERSARY GALA LUCKY DRAW";
      });
      toast("外觀設定已儲存");
    });

    el.btnCopyShareUrl.addEventListener("click", () => {
      const code = el.inputEventId.value.trim() || store.eventId;
      const url = new URL("index.html", window.location.href);
      url.searchParams.set("event", code);
      navigator.clipboard?.writeText(url.toString()).then(
        () => toast("已複製投影大螢幕網址！"),
        () => toast(url.toString())
      );
    });

    el.btnSaveFirebase.addEventListener("click", async () => {
      try {
        const parsed = parseFirebaseConfigInput(el.inputFbJson.value);
        if (!parsed || !parsed.apiKey || !parsed.projectId || !parsed.appId) {
          return toast("請填入完整的 firebaseConfig（至少包含 apiKey、projectId、appId）");
        }
        store.setFirebaseConfig(parsed);
        const newEventId = el.inputEventId.value.trim();
        if (newEventId && newEventId !== store.eventId) {
          const url = new URL(window.location.href);
          url.searchParams.set("event", newEventId);
          window.location.href = url.toString();
          return;
        }
        const mode = await store.init();
        toast(mode === "firebase" ? "已連線 Firebase Firestore 雲端資料庫！" : "連線失敗，請檢查設定與 Firestore 規則");
      } catch (err) {
        console.error(err);
        toast("無法解析 firebaseConfig，請確認格式");
      }
    });

    el.btnClearFirebase.addEventListener("click", async () => {
      store.setFirebaseConfig(null);
      el.inputFbJson.value = "";
      await store.init();
      toast("已切回本機高速模式");
    });

    // 隱藏維護入口 1：連續點擊頁尾版本字樣 5 次
    el.sysVersionLabel.addEventListener("click", () => {
      verClickCount += 1;
      clearTimeout(verClickTimer);
      if (verClickCount >= 5) {
        verClickCount = 0;
        openMaintAuthPrompt();
      } else {
        verClickTimer = setTimeout(() => {
          verClickCount = 0;
        }, 2200);
      }
    });

    // 全域鍵盤快捷鍵（空白鍵抽獎／停止、Esc 關閉隱藏視窗、Ctrl+Shift+Alt+M 開啟隱藏維護）
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (el.sysMaintHost.innerHTML) {
          closeMaintHost();
          return;
        }
      }
      if (e.ctrlKey && e.shiftKey && e.altKey && (e.key === "M" || e.key === "m")) {
        e.preventDefault();
        openMaintAuthPrompt();
        return;
      }
      if (
        e.code === "Space" &&
        el.adminModal.classList.contains("hidden") &&
        !el.sysMaintHost.innerHTML &&
        !["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(document.activeElement?.tagName)
      ) {
        e.preventDefault();
        if (!el.btnDraw.disabled) {
          if (isRolling) stopAndReveal();
          else startRolling();
        }
      }
    });
  }

  // 初始化啟動
  store.subscribe(() => renderAll());
  bindEvents();
  store.init().then(() => {
    renderAll();
    resetStageDisplay();
  });
})();
