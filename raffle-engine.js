/**
 * 校慶晚宴摸彩核心引擎
 * - 使用 Web Crypto API 產生不可預測的均勻隨機數
 * - 每人限中獎一次（不重複）
 * - 支援隱藏進階規則（大獎金額門檻保護、教職員工 100% 保底、志工中獎比例上限）
 */
(function (global) {
  function secureRandomFloat() {
    if (global.crypto && global.crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      global.crypto.getRandomValues(buf);
      return buf[0] / 4294967296;
    }
    return Math.random();
  }

  function pickRandomItem(list) {
    if (!list || list.length === 0) return null;
    const idx = Math.floor(secureRandomFloat() * list.length);
    return list[idx];
  }

  function normalizeRole(raw) {
    const s = String(raw || "").trim().toLowerCase();
    if (!s) return "staff";
    if (
      s.includes("志工") ||
      s.includes("義工") ||
      s.includes("volunteer") ||
      s === "v" ||
      s === "vol"
    ) {
      return "volunteer";
    }
    return "staff";
  }

  function roleLabel(role) {
    return role === "volunteer" ? "志工" : "教職員工";
  }

  function parseCurrency(raw) {
    if (typeof raw === "number" && !Number.isNaN(raw)) return Math.max(0, raw);
    const cleaned = String(raw || "0").replace(/[^0-9.]/g, "");
    const num = parseFloat(cleaned);
    return Number.isNaN(num) ? 0 : Math.max(0, num);
  }

  function getPrizeRemaining(state, prizeId) {
    const prize = (state.prizes || []).find((p) => p.id === prizeId);
    if (!prize) return 0;
    const drawnCount = (state.winners || []).filter((w) => w.prizeId === prizeId).length;
    return Math.max(0, Number(prize.quantity || 0) - drawnCount);
  }

  function getInternalStats(state) {
    const guests = state.guests || [];
    const winners = state.winners || [];
    const prizes = state.prizes || [];
    const ext = state._ext || { en: true, sg: true, vn: 1, vd: 3, bt: 1000, pk: "2026" };

    const wonIds = new Set(winners.map((w) => w.guestId));
    const totalStaff = guests.filter((g) => g.role === "staff").length;
    const totalVol = guests.filter((g) => g.role === "volunteer").length;
    const wonStaff = guests.filter((g) => g.role === "staff" && wonIds.has(g.id)).length;
    const wonVol = guests.filter((g) => g.role === "volunteer" && wonIds.has(g.id)).length;

    const ratio = ext.vd > 0 ? Math.min(1, Math.max(0, Number(ext.vn) / Number(ext.vd))) : 0;
    const volCap = ext.vn <= 0 ? 0 : Math.round(totalVol * ratio);

    let totalPrizeSlots = 0;
    let remainingPrizeSlots = 0;
    let bigPrizeTypes = 0;
    let bigPrizeRemainingSlots = 0;
    let regularRemainingSlots = 0;

    prizes.forEach((p) => {
      const qty = Math.max(0, Number(p.quantity || 0));
      const rem = getPrizeRemaining(state, p.id);
      totalPrizeSlots += qty;
      remainingPrizeSlots += rem;
      if (Number(p.value || 0) >= Number(ext.bt || 0)) {
        bigPrizeTypes += 1;
        bigPrizeRemainingSlots += rem;
      } else {
        regularRemainingSlots += rem;
      }
    });

    return {
      totalGuests: guests.length,
      totalStaff,
      totalVol,
      wonStaff,
      wonVol,
      availStaffCount: totalStaff - wonStaff,
      availVolCount: totalVol - wonVol,
      volRatio: ratio,
      volCap,
      volQuotaLeft: Math.max(0, volCap - wonVol),
      totalPrizeSlots,
      remainingPrizeSlots,
      bigPrizeTypes,
      bigPrizeRemainingSlots,
      regularRemainingSlots
    };
  }

  /**
   * 抽出指定獎品的 N 位得獎者
   * @param {Object} state 目前系統狀態
   * @param {Object} prize 獎品物件
   * @param {number} count 本次預計抽出人數
   * @returns {Array<Object>} 抽出的來賓物件陣列
   */
  function drawWinnersForPrize(state, prize, count) {
    const ext = state._ext || { en: true, sg: true, vn: 1, vd: 3, bt: 1000 };
    const maxCount = Math.min(count, getPrizeRemaining(state, prize.id));
    if (maxCount <= 0) return [];

    const wonIds = new Set((state.winners || []).map((w) => w.guestId));
    const guests = state.guests || [];
    const totalVol = guests.filter((g) => g.role === "volunteer").length;
    let wonVolCount = guests.filter((g) => g.role === "volunteer" && wonIds.has(g.id)).length;

    const ratio = ext.vd > 0 ? Math.min(1, Math.max(0, Number(ext.vn) / Number(ext.vd))) : 0;
    const volCap = ext.vn <= 0 ? 0 : Math.round(totalVol * ratio);

    // 預先計算剩餘獎品名額（隨本批次抽出動態遞減）
    let remainingTotalSlots = 0;
    let remainingBigSlots = 0;
    let remainingRegularSlots = 0;
    (state.prizes || []).forEach((p) => {
      const rem = getPrizeRemaining(state, p.id);
      remainingTotalSlots += rem;
      if (Number(p.value || 0) >= Number(ext.bt || 0)) {
        remainingBigSlots += rem;
      } else {
        remainingRegularSlots += rem;
      }
    });

    const isBigPrize = Number(prize.value || 0) >= Number(ext.bt || 0);
    const picked = [];

    for (let i = 0; i < maxCount; i++) {
      const availStaff = guests.filter((g) => g.role === "staff" && !wonIds.has(g.id));
      const availVol = guests.filter((g) => g.role === "volunteer" && !wonIds.has(g.id));
      if (availStaff.length === 0 && availVol.length === 0) break;

      let chosen = null;

      if (!ext.en) {
        // 規則關閉：完全等機率隨機
        chosen = pickRandomItem(availStaff.concat(availVol));
      } else if (isBigPrize) {
        // 大獎保護：價值 >= 門檻，只能由教職員工抽中
        if (availStaff.length > 0) {
          chosen = pickRandomItem(availStaff);
        } else {
          // 極端情況：若所有教職員工皆已中獎，才開放補抽避免卡死
          chosen = pickRandomItem(availVol);
        }
      } else {
        // 一般獎：兼顧教職員工 100% 保底 + 志工上限比例 + 自然穿插
        const volQuotaLeft = Math.max(0, volCap - wonVolCount);

        if (availStaff.length === 0) {
          chosen = pickRandomItem(availVol);
        } else if (availVol.length === 0 || volQuotaLeft <= 0) {
          chosen = pickRandomItem(availStaff);
        } else if (ext.sg && remainingTotalSlots <= availStaff.length) {
          // 安全閥：剩餘總獎品數已 <= 剩餘未中獎教職員工數，強制確保教職員工 100% 中獎
          chosen = pickRandomItem(availStaff);
        } else {
          // 扣除大獎必消耗的教職員工名額後，估算一般獎中教職員工與志工的自然權重
          let staffWeight = Math.max(0, availStaff.length - remainingBigSlots);
          if (staffWeight === 0 && remainingRegularSlots > volQuotaLeft) {
            staffWeight = remainingRegularSlots - volQuotaLeft;
          }
          const totalWeight = staffWeight + volQuotaLeft;
          const volProb = totalWeight > 0 ? volQuotaLeft / totalWeight : 0;

          if (secureRandomFloat() < volProb) {
            chosen = pickRandomItem(availVol);
          } else {
            chosen = pickRandomItem(availStaff);
          }
        }
      }

      if (!chosen) break;
      picked.push(chosen);
      wonIds.add(chosen.id);
      if (chosen.role === "volunteer") wonVolCount += 1;
      remainingTotalSlots = Math.max(0, remainingTotalSlots - 1);
      if (isBigPrize) {
        remainingBigSlots = Math.max(0, remainingBigSlots - 1);
      } else {
        remainingRegularSlots = Math.max(0, remainingRegularSlots - 1);
      }
    }

    return picked;
  }

  global.RaffleEngine = {
    normalizeRole,
    roleLabel,
    parseCurrency,
    getPrizeRemaining,
    getInternalStats,
    drawWinnersForPrize,
    pickRandomItem
  };
})(window);
