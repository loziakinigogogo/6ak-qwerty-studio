const REAL_HALF_LIFE_DAYS = 10;
const DRILL_HALF_LIFE_DAYS = 6;

export function decayWeight(ageDays, halfLifeDays) {
  const safeAge = Math.max(0, Number(ageDays) || 0);
  const safeHalf = Math.max(0.1, Number(halfLifeDays) || 1);
  return Math.pow(0.5, safeAge / safeHalf);
}

export function parseDaysAgo(timestampStr, nowMs = Date.now()) {
  if (!timestampStr) return 0;
  const raw = String(timestampStr).trim();
  if (!raw) return 0;

  let iso = raw;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    iso = `${raw}T12:00:00Z`;
  } else if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(raw)) {
    iso = `${raw.replace(' ', 'T')}${raw.endsWith('Z') ? '' : 'Z'}`;
  }

  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, (nowMs - ts) / 86400000);
}

/**
 * Compute time-decayed real-practice key profile blending daily_key_stats
 * with lifetime key_stats seamlessly (cold-start safe).
 */
export function computeRealPracticeKeyProfile({
  dailyRows = [],
  lifetimeRows = [],
  targetIkiMs = 350,
  nowMs = Date.now(),
} = {}) {
  const recentAgg = new Map();
  for (const r of Array.isArray(dailyRows) ? dailyRows : []) {
    const key = String(r.expected_key ?? r.key ?? '').toLowerCase();
    if (key.length !== 1 || key < 'a' || key > 'z') continue;
    const dateStr = r.stat_date ?? r.statDate;
    const ageDays = parseDaysAgo(dateStr, nowMs);
    const w = decayWeight(ageDays, REAL_HALF_LIFE_DAYS);
    const count = Math.max(0, Number(r.count) || 0);
    const isErr = Boolean(r.is_error ?? r.isError);
    const sumIki = Math.max(0, Number(r.sum_iki_ms ?? r.sumIkiMs) || 0);
    const ikiCount = Math.max(0, Number(r.iki_count ?? r.ikiCount) || 0);

    let entry = recentAgg.get(key);
    if (!entry) {
      entry = { hits: 0, errors: 0, sumIki: 0, ikiCount: 0 };
      recentAgg.set(key, entry);
    }
    entry.hits += count * w;
    if (isErr) entry.errors += count * w;
    entry.sumIki += sumIki * w;
    entry.ikiCount += ikiCount * w;
  }

  const lifeAgg = new Map();
  for (const r of Array.isArray(lifetimeRows) ? lifetimeRows : []) {
    const key = String(r.key ?? r.expected_key ?? '').toLowerCase();
    if (key.length !== 1 || key < 'a' || key > 'z') continue;
    const total = Math.max(0, Number(r.total) || 0);
    const errors = Math.max(0, Number(r.errors) || 0);
    lifeAgg.set(key, { total, errors });
  }

  const profileMap = new Map();
  for (let code = 97; code <= 122; code += 1) {
    const ch = String.fromCharCode(code);
    const rec = recentAgg.get(ch) || { hits: 0, errors: 0, sumIki: 0, ikiCount: 0 };
    const life = lifeAgg.get(ch) || { total: 0, errors: 0 };

    const recentHits = rec.hits;
    const recentErrors = rec.errors;
    const recentAvgIkiMs = rec.ikiCount > 0 ? Math.round(rec.sumIki / rec.ikiCount) : 0;
    const lifetimeHits = life.total;
    const lifetimeErrors = life.errors;

    const alpha = Math.min(1, recentHits / 15);
    const recentRate = recentHits > 0 ? (recentErrors / recentHits) * 100 : 0;
    const lifeRate = lifetimeHits > 0 ? (lifetimeErrors / lifetimeHits) * 100 : 0;
    const blendedErrorRate = Math.round((alpha * recentRate + (1 - alpha) * lifeRate) * 10) / 10;
    const effectiveHits = Math.round((alpha * recentHits + (1 - alpha) * lifetimeHits) * 10) / 10;
    const ikiRatio = recentAvgIkiMs > 0 && targetIkiMs > 0 ? recentAvgIkiMs / targetIkiMs : 1.0;

    let transferDelta = 0;
    if (
      (effectiveHits >= 8 && blendedErrorRate >= 5.0) ||
      (recentHits >= 6 && ikiRatio > 1.25)
    ) {
      transferDelta = Math.min(
        25,
        Math.round(Math.max(0, blendedErrorRate - 3.5) * 2.2 + Math.max(0, ikiRatio - 1.15) * 18)
      );
    } else if (recentHits >= 18 && recentRate <= 1.5 && ikiRatio <= 1.05) {
      transferDelta = -12;
    }

    profileMap.set(ch, {
      recentHits: Math.round(recentHits * 10) / 10,
      recentErrors: Math.round(recentErrors * 10) / 10,
      recentRate: Math.round(recentRate * 10) / 10,
      recentAvgIkiMs,
      lifetimeHits,
      lifetimeErrors,
      lifeRate: Math.round(lifeRate * 10) / 10,
      alpha: Math.round(alpha * 100) / 100,
      blendedErrorRate,
      effectiveHits,
      ikiRatio: Math.round(ikiRatio * 100) / 100,
      transferDelta,
    });
  }

  return profileMap;
}

function groupEventsIntoSessions(chunkEvents) {
  const sessions = [];
  for (const ev of chunkEvents) {
    const sid = ev.drill_session_id ?? ev.drillSessionId;
    const ts = Date.parse(
      String(ev.recorded_at ?? ev.recordedAt ?? '').replace(' ', 'T').replace(/([^Z])$/, '$1Z')
    );
    const prev = sessions[sessions.length - 1];
    const sameSession =
      prev &&
      ((sid !== null && sid !== undefined && prev.sid === sid) ||
        ((sid === null || sid === undefined) &&
          Number.isFinite(ts) &&
          Number.isFinite(prev.lastTs) &&
          ts - prev.lastTs <= 6 * 3600 * 1000));
    if (sameSession) {
      prev.events.push(ev);
      if (Number.isFinite(ts)) prev.lastTs = ts;
    } else {
      sessions.push({
        sid,
        lastTs: Number.isFinite(ts) ? ts : 0,
        events: [ev],
      });
    }
  }
  return sessions;
}

/**
 * Compute 4-factor weighted review priorities from timestamped drill_chunk_events
 * and real-practice key profile (with cooldown suppression for freshly mastered chunks).
 */
export function analyzeDrillReviewCandidates({
  events = [],
  realKeyProfile = new Map(),
  currentIntervalLimitMs = 350,
  targetKeys = [],
  nowMs = Date.now(),
} = {}) {
  const targetSet = new Set(
    (Array.isArray(targetKeys) ? targetKeys : [])
      .map((k) => String(k || '').toLowerCase().trim())
      .filter((k) => k.length === 1 && k >= 'a' && k <= 'z')
  );

  // Group events ascending by chunk_text
  const byChunk = new Map();
  for (const ev of Array.isArray(events) ? events : []) {
    const text = String(ev.chunk_text ?? ev.chunkText ?? '').toLowerCase().trim();
    if (!text) continue;
    let list = byChunk.get(text);
    if (!list) {
      list = [];
      byChunk.set(text, list);
    }
    list.push(ev);
  }

  const candidates = [];
  const cooldownSet = new Set();

  for (const [text, rawEvents] of byChunk.entries()) {
    const chunkEvents = rawEvents.slice().sort((a, b) => {
      const ta = parseDaysAgo(b.recorded_at ?? b.recordedAt, nowMs) - parseDaysAgo(a.recorded_at ?? a.recordedAt, nowMs);
      if (Math.abs(ta) > 1e-9) return ta;
      return (Number(a.id) || 0) - (Number(b.id) || 0);
    });

    let decayedAttempts = 0;
    let decayedFails = 0;
    let decayedErrorKeys = 0;
    let decayedTotalKeys = 0;
    let ikiSumW = 0;
    let ikiWeight = 0;
    let maxIkiSumW = 0;
    let maxIkiWeight = 0;
    let totalFails = 0;
    let totalAttempts = chunkEvents.length;

    for (const ev of chunkEvents) {
      const ageDays = parseDaysAgo(ev.recorded_at ?? ev.recordedAt, nowMs);
      const w = decayWeight(ageDays, DRILL_HALF_LIFE_DAYS);
      const hadError = Boolean(ev.had_error ?? ev.hadError);
      const timedOut = Boolean(ev.timed_out ?? ev.timedOut);
      const passed = Boolean(ev.passed);
      const isFail = hadError || timedOut || !passed;
      const errKeys = Math.max(0, Number(ev.error_keys ?? ev.errorKeys) || 0);
      const totKeys = Math.max(0, Number(ev.total_keys ?? ev.totalKeys) || 0);
      const avgIki = Math.max(0, Number(ev.avg_iki_ms ?? ev.avgIkiMs) || 0);
      const maxIki = Math.max(0, Number(ev.max_iki_ms ?? ev.maxIkiMs) || 0);

      decayedAttempts += w;
      if (isFail) {
        decayedFails += w;
        totalFails += 1;
      }
      decayedErrorKeys += errKeys * w;
      decayedTotalKeys += totKeys * w;

      if (avgIki > 0) {
        ikiSumW += avgIki * w;
        ikiWeight += w;
      }
      if (maxIki > 0) {
        maxIkiSumW += maxIki * w;
        maxIkiWeight += w;
      }
    }

    const emaIkiMs = ikiWeight > 0 ? Math.round(ikiSumW / ikiWeight) : 0;
    const emaMaxIkiMs = maxIkiWeight > 0 ? Math.round(maxIkiSumW / maxIkiWeight) : 0;

    const sessions = groupEventsIntoSessions(chunkEvents);
    const lastSession = sessions[sessions.length - 1];
    const lastEvent = chunkEvents[chunkEvents.length - 1];
    const firstEvOfLast = lastSession.events[0];
    const lastEvOfLast = lastSession.events[lastSession.events.length - 1];

    const lastSessionPassedFirstTry =
      Boolean(firstEvOfLast.passed) &&
      !Boolean(firstEvOfLast.had_error ?? firstEvOfLast.hadError) &&
      !Boolean(firstEvOfLast.timed_out ?? firstEvOfLast.timedOut);
    const lastSessionMastered = Boolean(lastEvOfLast.passed);

    let consecutiveCleanSessions = 0;
    for (let i = sessions.length - 1; i >= 0; i -= 1) {
      const f = sessions[i].events[0];
      if (
        Boolean(f.passed) &&
        !Boolean(f.had_error ?? f.hadError) &&
        !Boolean(f.timed_out ?? f.timedOut)
      ) {
        consecutiveCleanSessions += 1;
      } else {
        break;
      }
    }

    let reboundOpportunities = 0;
    let reboundHits = 0;
    for (let i = 0; i < sessions.length - 1; i += 1) {
      const prevEnd = sessions[i].events[sessions[i].events.length - 1];
      const nextStart = sessions[i + 1].events[0];
      if (Boolean(prevEnd.passed)) {
        reboundOpportunities += 1;
        if (!Boolean(nextStart.passed)) {
          reboundHits += 1;
        }
      }
    }
    const reboundRate = reboundOpportunities > 0 ? reboundHits / reboundOpportunities : 0;

    const daysSinceLast = parseDaysAgo(lastEvent.recorded_at ?? lastEvent.recordedAt, nowMs);
    const hoursSinceLast = daysSinceLast * 24;

    // 1. Recent failure & hesitation spike factor (0-38)
    const recencyFailRate = decayedFails / Math.max(0.5, decayedAttempts);
    const recencyKeyErrRate = decayedTotalKeys > 0 ? decayedErrorKeys / decayedTotalKeys : 0;
    const spikeRatio =
      currentIntervalLimitMs > 0 && emaMaxIkiMs > 0 ? emaMaxIkiMs / currentIntervalLimitMs : 1;
    const fFailure = Math.min(
      38,
      Math.round(
        recencyFailRate * 26 + recencyKeyErrRate * 35 + Math.max(0, spikeRatio - 1.1) * 14
      )
    );

    // 2. Forgetting / stubbornness decay factor (0-28)
    const stubbornMultiplier =
      1 + Math.min(1.2, reboundRate * 0.9 + (totalFails / Math.max(1, totalAttempts)) * 0.5);
    const cleanShield = Math.max(0.35, 1 - consecutiveCleanSessions * 0.22);
    const baseDecay = Math.min(
      28,
      Math.round(
        28 * (1 - Math.exp(-(Math.max(0, daysSinceLast - 0.3) * stubbornMultiplier * cleanShield) / 4.5))
      )
    );
    const fDecay = !lastSessionMastered ? Math.max(baseDecay, 16) : baseDecay;

    // 3. Speed drift gap factor (0-20)
    const speedRatio =
      currentIntervalLimitMs > 0 && emaIkiMs > 0 ? emaIkiMs / currentIntervalLimitMs : 1;
    const fSpeedGap =
      speedRatio > 0.96 ? Math.min(20, Math.round((speedRatio - 0.94) * 42)) : 0;

    // 4. Real-practice cross-transfer calibration (-15 to +25)
    let fTransfer = 0;
    const uniqueLetters = Array.from(new Set(text.split('').filter((c) => c >= 'a' && c <= 'z')));
    let maxPosTransfer = 0;
    let presentCount = 0;
    let negCount = 0;
    for (const ch of uniqueLetters) {
      const kp = realKeyProfile.get(ch);
      if (!kp) continue;
      presentCount += 1;
      if (kp.transferDelta > maxPosTransfer) maxPosTransfer = kp.transferDelta;
      if (kp.transferDelta < 0) negCount += 1;
    }
    if (maxPosTransfer > 0) {
      fTransfer = maxPosTransfer;
    } else if (presentCount > 0 && negCount === presentCount) {
      fTransfer = -12;
    }

    const hitsTarget = uniqueLetters.some((c) => targetSet.has(c));
    const targetAlignBonus = hitsTarget ? 6 : 0;

    // Cooldown suppression for freshly cleanly mastered chunks
    const isCooldown =
      hoursSinceLast < 12 &&
      lastSessionPassedFirstTry &&
      fSpeedGap < 5 &&
      fTransfer < 10;

    if (isCooldown) {
      cooldownSet.add(text);
    }

    const rawScore = fFailure + fDecay + fSpeedGap + fTransfer - (isCooldown ? 35 : 0);
    const reviewPriority = Math.max(0, Math.min(100, Math.round(rawScore)));

    if (!isCooldown && (reviewPriority >= 25 || (fTransfer >= 14 && daysSinceLast >= 1))) {
      const reasons = [];
      if (!lastSessionMastered) {
        reasons.push('上次未达标');
      } else if (fFailure >= 14) {
        reasons.push('近期易错卡顿');
      }
      if (fTransfer >= 10) reasons.push('实战仍偏错');
      if (fSpeedGap >= 8) reasons.push('提速待校准');
      if (reboundRate >= 0.4) reasons.push('易反弹巩固');
      if (fDecay >= 12 && daysSinceLast >= 1) {
        reasons.push(`沉寂 ${Math.max(1, Math.round(daysSinceLast))} 天`);
      }
      if (reasons.length === 0) reasons.push('规律巩固');

      candidates.push({
        text,
        source: lastEvent.source === 'corpus' ? 'corpus' : 'root',
        targetHits: uniqueLetters.filter((c) => targetSet.has(c)),
        reviewPriority,
        sortScore: reviewPriority + targetAlignBonus,
        reviewReasons: reasons.slice(0, 2),
        emaIkiMs,
        daysSinceLast: Math.round(daysSinceLast * 10) / 10,
        factors: { fFailure, fDecay, fSpeedGap, fTransfer },
      });
    }
  }

  candidates.sort((a, b) => b.sortScore - a.sortScore || b.daysSinceLast - a.daysSinceLast);

  return {
    candidates,
    cooldownSet,
    dueCount: candidates.filter((c) => c.reviewPriority >= 35).length,
  };
}
