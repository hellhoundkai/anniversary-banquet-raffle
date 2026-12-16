/**
 * 校慶晚宴摸彩系統 - 純淨投影大螢幕端（賓客展示專用）
 * - 完全不顯示獎品清單、剩餘數量、市價或管理後台
 * - 透過 Firebase Firestore 與 localStorage 毫秒級即時接收控台（control.html）指令
 */
(function () {
  const { roleLabel, getCurrentRound, getRoundWinners, pickRandomItem } = window.RaffleEngine;

  const urlParams = new URLSearchParams(window.location.search);
  const initialEventId = urlParams.get("event") || window.DEFAULT_EVENT_ID || "anniversary-banquet-2026";
  const store = new window.RaffleStore(initialEventId);

  let localSoundEnabled = true;
  let rollTimer = null;
  let rollStep = 0;
  let lastActionId = 0;
  let lastStatus = "idle";
  let audioCtx = null;
  let noiseBuffer = null;

  const el = {
    displayTitle: document.getElementById("displayTitle"),
    displaySubtitle: document.getElementById("displaySubtitle"),
    syncBadge: document.getElementById("syncBadge"),
    btnSound: document.getElementById("btnSound"),
    btnFullscreen: document.getElementById("btnFullscreen"),
    btnOpenControl: document.getElementById("btnOpenControl"),
    stageRoundBadge: document.getElementById("stageRoundBadge"),
    stagePrizeTier: document.getElementById("stagePrizeTier"),
    stagePrizeName: document.getElementById("stagePrizeName"),
    drawStageCard: document.getElementById("drawStageCard"),
    drawDisplay: document.getElementById("drawDisplay"),
    confettiCanvas: document.getElementById("confettiCanvas")
  };

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* =========================================================
     高刺激感典禮音效（大螢幕端獨立輸出，支援投影音響）
     ========================================================= */
  function ensureAudio() {
    if (!localSoundEnabled) return null;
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

    const fanfare = [
      { freq: 523.25, t: 0.02, dur: 0.18, vol: 0.15 },
      { freq: 659.25, t: 0.13, dur: 0.18, vol: 0.16 },
      { freq: 783.99, t: 0.24, dur: 0.22, vol: 0.17 },
      { freq: 1046.5, t: 0.36, dur: 0.95, vol: 0.22 },
      { freq: 523.25, t: 0.36, dur: 0.92, vol: 0.13 },
      { freq: 659.25, t: 0.36, dur: 0.92, vol: 0.13 },
      { freq: 783.99, t: 0.36, dur: 0.92, vol: 0.13 }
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
     三層豪華禮炮＋星光煙火＋金箔彩帶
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
        size: 7 + Math.random() * 9,
        color: colors[Math.floor(Math.random() * colors.length)],
        shape: shapes[Math.floor(Math.random() * shapes.length)],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.3,
        gravity: 0.24 + Math.random() * 0.12,
        alpha: 1,
        decay: 0.005 + Math.random() * 0.004
      });
    }
  }

  function launchConfetti() {
    const canvas = el.confettiCanvas;
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    confettiParticles = [];

    spawnConfettiBurst(canvas.width * 0.08, canvas.height * 0.84, 85, 0.9, -Math.PI * 0.34, 13, 26);
    spawnConfettiBurst(canvas.width * 0.92, canvas.height * 0.84, 85, 0.9, -Math.PI * 0.66, 13, 26);
    spawnConfettiBurst(canvas.width * 0.5, canvas.height * 0.42, 105, Math.PI * 2, 0, 5, 18);

    setTimeout(() => {
      spawnConfettiBurst(canvas.width * 0.26, canvas.height * 0.28, 60, Math.PI * 2, 0, 4, 15);
      spawnConfettiBurst(canvas.width * 0.74, canvas.height * 0.28, 60, Math.PI * 2, 0, 4, 15);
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
            ctx.arc(0, 0, p.size * 0.4, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.shape === "ribbon") {
            ctx.fillRect(-p.size * 0.85, -p.size * 0.2, p.size * 1.7, p.size * 0.36);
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
     大螢幕狀態同步渲染
     ========================================================= */
  function stopLocalRoll() {
    if (rollTimer) {
      clearInterval(rollTimer);
      rollTimer = null;
    }
  }

  function startLocalRoll(state) {
    stopLocalRoll();
    rollStep = 0;
    const currentRound = getCurrentRound(state);
    const wonIds = new Set(getRoundWinners(state, currentRound).map((w) => w.guestId));
    let pool = (state.guests || []).filter((g) => !wonIds.has(g.id));
    if (pool.length === 0) pool = state.guests || [];

    el.drawStageCard.classList.remove("celebrating");
    el.drawStageCard.classList.add("is-rolling");
    el.drawDisplay.className = "draw-display rolling";

    const renderFlash = () => {
      const sample = pickRandomItem(pool) || { name: "幸運來賓", role: "staff", unit: "" };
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

  function showRevealed(live, triggerEffects) {
    stopLocalRoll();
    el.drawStageCard.classList.remove("is-rolling");
    el.drawStageCard.classList.remove("celebrating");
    void el.drawStageCard.offsetWidth;
    el.drawStageCard.classList.add("celebrating");

    const winners = Array.isArray(live.lastWinners) ? live.lastWinners : [];
    el.drawDisplay.className = "draw-display revealed";

    if (winners.length === 1) {
      const g = winners[0];
      el.drawDisplay.innerHTML = `
        <div class="single-spotlight">
          <div class="winner-crown">👑</div>
          <div class="spotlight-badge">✨ 恭喜幸運得主 ✨</div>
          <div class="spotlight-name">${escapeHtml(g.guestName)}</div>
          <div class="spotlight-unit">${escapeHtml(g.guestUnit ? `${g.guestUnit} · ${roleLabel(g.guestRole)}` : roleLabel(g.guestRole))}</div>
          <div class="spotlight-prize-ribbon">🎁 ${escapeHtml(live.prizeName || "")}</div>
        </div>
      `;
    } else if (winners.length > 1) {
      el.drawDisplay.innerHTML = `
        <div class="multi-winner-grid">
          ${winners
            .map(
              (g, idx) => `
              <div class="winner-tile" style="animation-delay:${idx * 0.08}s">
                <div style="font-size:22px;margin-bottom:4px;">🏆</div>
                <div class="winner-tile-name">${escapeHtml(g.guestName)}</div>
                <div class="winner-tile-sub">${escapeHtml(g.guestUnit || roleLabel(g.guestRole))}</div>
              </div>
            `
            )
            .join("")}
        </div>
      `;
    } else {
      showIdle();
      return;
    }

    if (triggerEffects) {
      playWinSound();
      launchConfetti();
    }
  }

  function showIdle() {
    stopLocalRoll();
    el.drawStageCard.classList.remove("is-rolling", "celebrating");
    el.drawDisplay.className = "draw-display idle";
    el.drawDisplay.innerHTML = `
      <div class="idle-prompt">
        <div class="idle-icon">🏆</div>
        <div class="idle-text">精彩好禮即將揭曉，敬請期待！</div>
      </div>
    `;
  }

  function renderStage(state) {
    document.body.dataset.theme = state.theme || "obsidian-gold";
    el.displayTitle.textContent = state.eventTitle || "校慶晚宴摸彩盛典";
    el.displaySubtitle.textContent = state.eventSubtitle || "ANNIVERSARY GALA LUCKY DRAW";
    document.title = state.eventTitle || "校慶晚宴摸彩盛典";

    if (store.mode === "firebase") {
      el.syncBadge.className = "sync-badge firebase";
      el.syncBadge.textContent = "● 雲端同步";
    } else {
      el.syncBadge.className = "sync-badge local";
      el.syncBadge.textContent = "● 本機同步";
    }

    const currentRound = getCurrentRound(state);
    if (currentRound >= 2) {
      el.stageRoundBadge.textContent = `🔥 第 ${currentRound} 輪加碼摸彩`;
      el.stageRoundBadge.classList.remove("hidden");
    } else {
      el.stageRoundBadge.classList.add("hidden");
    }

    const live = state.liveStage || {};
    const fallbackPrize = (state.prizes || []).find((p) => p.id === live.selectedPrizeId) || (state.prizes || [])[0];
    const prizeName = live.prizeName || (fallbackPrize ? fallbackPrize.name : "校慶晚宴摸彩即將開始");
    const prizeSponsor = live.prizeSponsor || (fallbackPrize && fallbackPrize.sponsor) || "校慶晚宴精選好禮";

    el.stagePrizeTier.textContent = prizeSponsor;
    el.stagePrizeName.textContent = prizeName;

    const status = live.status || "idle";
    const actionId = Number(live.actionId || 0);
    const isNewAction = actionId !== lastActionId;

    if (status === "rolling") {
      if (lastStatus !== "rolling" || isNewAction) {
        startLocalRoll(state);
      }
    } else if (status === "revealed") {
      if (lastStatus !== "revealed" || isNewAction) {
        showRevealed(live, lastActionId !== 0 || lastStatus === "rolling");
      }
    } else {
      if (lastStatus !== "idle" || isNewAction) {
        showIdle();
      }
    }

    lastStatus = status;
    lastActionId = actionId;
  }

  // 事件綁定
  const ctrlUrl = new URL("control.html", window.location.href);
  ctrlUrl.searchParams.set("event", store.eventId);
  el.btnOpenControl.href = ctrlUrl.toString();

  el.btnSound.addEventListener("click", () => {
    localSoundEnabled = !localSoundEnabled;
    el.btnSound.textContent = localSoundEnabled ? "🔊 音效開" : "🔇 音效關";
    if (localSoundEnabled) ensureAudio();
  });

  el.btnFullscreen.addEventListener("click", () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  // 使用者首次點擊大螢幕任一處即預先解鎖瀏覽器音效權限
  document.addEventListener("pointerdown", () => ensureAudio(), { once: true });

  store.subscribe((state) => renderStage(state));
  store.init().then(() => renderStage(store.state));
})();
