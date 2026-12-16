/**
 * 校慶晚宴摸彩核心引擎（支援多輪摸彩）
 * - 使用 Web Crypto API 產生不可預測的均勻隨機數
 * - 每輪每人限中獎一次；進入下一輪後全員重新獲得抽獎資格
 * - 第 1 輪：教職員工 100% 保底、志工預設 1/3 上限、大獎門檻保護
 * - 第 1 輪條件達成（教職員工全數得獎 + 志工達上限）且尚有獎品時，自動回報應提醒進入第 2 輪
 * - 第 2 輪起：全員重新參賽，志工維持最多 30%（可設定）得獎上限，大獎門檻持續保護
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

  function getCurrentRound(state) {
    return Math.max(1, Number((state && state.currentRound) || 1));
  }

  function getRoundWinners(state, roundNum) {
    const targetRound = roundNum || getCurrentRound(state);
    return (state.winners || []).filter((w) => Math.max(1, Number(w.round || 1)) === targetRound);
  }

  function getPrizeRemaining(state, prizeId) {
    const prize = (state.prizes || []).find((p) => p.id === prizeId);
    if (!prize) return 0;
    const drawnCount = (state.winners || []).filter((w) => w.prizeId === prizeId).length;
    return Math.max(0, Number(prize.quantity || 0) - drawnCount);
  }

  function getInternalStats(state) {
    const guests = state.guests || [];
    const prizes = state.prizes || [];
    const currentRound = getCurrentRound(state);
    const roundWinners = getRoundWinners(state, currentRound);
    const ext = {
      en: true,
      sg: true,
      vn: 1,
      vd: 3,
      r2p: 30,
      bt: 1000,
      pk: "2026",
      ...(state._ext || {})
    };

    const wonIdsThisRound = new Set(roundWinners.map((w) => w.guestId));
    const totalStaff = guests.filter((g) => g.role === "staff").length;
    const totalVol = guests.filter((g) => g.role === "volunteer").length;
    const wonStaff = guests.filter((g) => g.role === "staff" && wonIdsThisRound.has(g.id)).length;
    const wonVol = guests.filter((g) => g.role === "volunteer" && wonIdsThisRound.has(g.id)).length;
    const availStaffCount = totalStaff - wonStaff;
    const availVolCount = totalVol - wonVol;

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

    const round1Ratio = ext.vd > 0 ? Math.min(1, Math.max(0, Number(ext.vn) / Number(ext.vd))) : 0;
    const round2Ratio = Math.min(1, Math.max(0, Number(ext.r2p != null ? ext.r2p : 30) / 100));

    let volCap = 0;
    let volRatio = round1Ratio;
    if (currentRound === 1) {
      volRatio = round1Ratio;
      volCap = ext.vn <= 0 ? 0 : Math.round(totalVol * round1Ratio);
    } else {
      // 第 2 輪起：志工最多佔本輪總獎品數與志工總人數的 r2p%（預設 30%）
      volRatio = round2Ratio;
      const roundTotalSlots = roundWinners.length + remainingPrizeSlots;
      const capByVol = Math.floor(totalVol * round2Ratio);
      const capBySlots = Math.floor(roundTotalSlots * round2Ratio);
      volCap = round2Ratio <= 0 ? 0 : Math.min(capByVol, capBySlots);
    }

    const ratioQuotaLeft = Math.max(0, volCap - wonVol);
    // 第 1 輪啟用教職員工 100% 保底安全餘裕；第 2 輪起優先確保不超志工 30% 上限
    const safeSurplusForVol =
      currentRound === 1 && ext.sg
        ? Math.max(0, remainingPrizeSlots - availStaffCount)
        : remainingPrizeSlots;
    const effectiveVolQuota = Math.min(ratioQuotaLeft, safeSurplusForVol);
    const staffShortfall = currentRound === 1 ? Math.max(0, availStaffCount - remainingPrizeSlots) : 0;

    // 判斷是否達成「應進入下一輪」條件：
    // 仍有剩餘獎品，且（規則開啟時：本輪教職員工全數得獎 + 志工已達上限或已無未中獎志工；規則關閉時：全員皆已於本輪得獎）
    const hasStaffAndAllWon = totalStaff > 0 && availStaffCount === 0;
    const volReachedCap = totalVol === 0 || availVolCount === 0 || wonVol >= volCap;
    const allGuestsWonThisRound = guests.length > 0 && availStaffCount === 0 && availVolCount === 0;
    const shouldPromptNextRound =
      remainingPrizeSlots > 0 &&
      guests.length > 0 &&
      (ext.en ? hasStaffAndAllWon && volReachedCap : allGuestsWonThisRound);

    return {
      currentRound,
      totalGuests: guests.length,
      totalStaff,
      totalVol,
      wonStaff,
      wonVol,
      availStaffCount,
      availVolCount,
      volRatio,
      round2Ratio,
      volCap,
      volQuotaLeft: ratioQuotaLeft,
      safeSurplusForVol,
      effectiveVolQuota,
      staffShortfall,
      totalPrizeSlots,
      remainingPrizeSlots,
      bigPrizeTypes,
      bigPrizeRemainingSlots,
      regularRemainingSlots,
      shouldPromptNextRound
    };
  }

  /**
   * 抽出指定獎品的 N 位得獎者（依當前輪次抽獎池）
   * @param {Object} state 目前系統狀態
   * @param {Object} prize 獎品物件
   * @param {number} count 本次預計抽出人數
   * @returns {Array<Object>} 抽出的來賓物件陣列
   */
  function drawWinnersForPrize(state, prize, count) {
    const ext = {
      en: true,
      sg: true,
      vn: 1,
      vd: 3,
      r2p: 30,
      bt: 1000,
      ...(state._ext || {})
    };
    const currentRound = getCurrentRound(state);
    const maxCount = Math.min(count, getPrizeRemaining(state, prize.id));
    if (maxCount <= 0) return [];

    const roundWinners = getRoundWinners(state, currentRound);
    const wonIdsThisRound = new Set(roundWinners.map((w) => w.guestId));
    const guests = state.guests || [];
    const totalVol = guests.filter((g) => g.role === "volunteer").length;
    let wonVolCount = guests.filter((g) => g.role === "volunteer" && wonIdsThisRound.has(g.id)).length;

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

    const round1Ratio = ext.vd > 0 ? Math.min(1, Math.max(0, Number(ext.vn) / Number(ext.vd))) : 0;
    const round2Ratio = Math.min(1, Math.max(0, Number(ext.r2p != null ? ext.r2p : 30) / 100));

    let volCap = 0;
    if (currentRound === 1) {
      volCap = ext.vn <= 0 ? 0 : Math.round(totalVol * round1Ratio);
    } else {
      const roundTotalSlots = roundWinners.length + remainingTotalSlots;
      volCap =
        round2Ratio <= 0
          ? 0
          : Math.min(Math.floor(totalVol * round2Ratio), Math.floor(roundTotalSlots * round2Ratio));
    }

    const isBigPrize = Number(prize.value || 0) >= Number(ext.bt || 0);
    const picked = [];

    for (let i = 0; i < maxCount; i++) {
      const availStaff = guests.filter((g) => g.role === "staff" && !wonIdsThisRound.has(g.id));
      const availVol = guests.filter((g) => g.role === "volunteer" && !wonIdsThisRound.has(g.id));
      if (availStaff.length === 0 && availVol.length === 0) break;

      let chosen = null;

      if (!ext.en) {
        chosen = pickRandomItem(availStaff.concat(availVol));
      } else if (isBigPrize) {
        // 大獎保護：價值 >= 門檻，只能由教職員工抽中
        if (availStaff.length > 0) {
          chosen = pickRandomItem(availStaff);
        } else {
          // 若本輪教職員工已全數中獎，停抽以便觸發進入下一輪提醒
          break;
        }
      } else {
        const ratioQuotaLeft = Math.max(0, volCap - wonVolCount);
        const safeSurplusForVol =
          currentRound === 1 && ext.sg
            ? Math.max(0, remainingTotalSlots - availStaff.length)
            : remainingTotalSlots;
        const effectiveVolQuota = Math.min(ratioQuotaLeft, safeSurplusForVol);

        if (availStaff.length === 0) {
          // 本輪教職員工已全數得獎
          if (effectiveVolQuota > 0 && availVol.length > 0) {
            chosen = pickRandomItem(availVol);
          } else {
            // 教職員工全數得獎且志工已達本輪上限 -> 停止本批次，交由系統提醒進入下一輪
            break;
          }
        } else if (availVol.length === 0 || effectiveVolQuota <= 0) {
          chosen = pickRandomItem(availStaff);
        } else if (currentRound === 1) {
          // 第 1 輪：自然加權穿插，保證教職員工 100% 保底 + 志工不超過 1/3 上限
          let staffWeight = Math.max(0, availStaff.length - remainingBigSlots);
          if (staffWeight === 0 && remainingRegularSlots > effectiveVolQuota) {
            staffWeight = remainingRegularSlots - effectiveVolQuota;
          }
          const totalWeight = staffWeight + effectiveVolQuota;
          const volProb = totalWeight > 0 ? effectiveVolQuota / totalWeight : 0;

          if (secureRandomFloat() < volProb) {
            chosen = pickRandomItem(availVol);
          } else {
            chosen = pickRandomItem(availStaff);
          }
        } else {
          // 第 2 輪起：維持志工最多 30%（r2p%）得獎上限與機率
          const volProb = Math.min(round2Ratio, effectiveVolQuota / Math.max(1, remainingRegularSlots));
          if (secureRandomFloat() < volProb) {
            chosen = pickRandomItem(availVol);
          } else {
            chosen = pickRandomItem(availStaff);
          }
        }
      }

      if (!chosen) break;
      picked.push(chosen);
      wonIdsThisRound.add(chosen.id);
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
    getCurrentRound,
    getRoundWinners,
    getPrizeRemaining,
    getInternalStats,
    drawWinnersForPrize,
    pickRandomItem
  };
})(window);
