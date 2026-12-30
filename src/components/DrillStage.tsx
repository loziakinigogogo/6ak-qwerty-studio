import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Flag,
  RefreshCw,
  RotateCcw,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import { soundEngine } from '../audio/soundEngine';
import type {
  DrillChunk,
  DrillLaunchConfig,
  DrillPacePreset,
  DrillPacePresets,
} from '../types';

interface DrillStageProps {
  config: DrillLaunchConfig;
  pacePreset: DrillPacePreset;
  onPacePresetChange: (preset: DrillPacePreset) => void;
  onExitToHub: () => void;
  onBackToAnalytics?: () => void;
  onDataChanged: () => void;
  onFocusChange: (focused: boolean) => void;
}

interface DrillQueueItem extends DrillChunk {
  requiredPasses: number;
  streak: number;
  failCount: number;
  totalAttempts: number;
}

interface AttemptLog {
  chunkId: string;
  text: string;
  source: 'root' | 'corpus';
  hadError: boolean;
  timedOut: boolean;
  errorKeys: number;
  totalKeys: number;
  avgIki: number;
  maxIki: number;
  passed: boolean;
  recordedAt: string;
}

interface DrillSummary {
  graduated: boolean;
  masteredCount: number;
  poolSize: number;
  totalAttempts: number;
  initialErrorRate: number;
  finalErrorRate: number;
  avgIkiMs: number;
  onTempoRate: number;
  durationMs: number;
  intervalLimitMs: number;
  pacePreset: DrillPacePreset;
  stubbornChunks: Array<{ text: string; failCount: number; mastered: boolean }>;
}

const PACE_ORDER: DrillPacePreset[] = ['relaxed', 'recommended', 'advanced', 'sprint'];
const PACE_LABELS: Record<DrillPacePreset, string> = {
  relaxed: '宽松',
  recommended: '推荐',
  advanced: '进阶',
  sprint: '极速',
};

const LANG_OPTIONS = [
  { value: 'en', label: '英文词根' },
  { value: 'pinyin', label: '中文拼音' },
  { value: 'romaji', label: '日语罗马字' },
];

const DEFAULT_PRESETS: DrillPacePresets = {
  relaxed: 460,
  recommended: 350,
  advanced: 270,
  sprint: 210,
};

function mean(nums: number[]): number {
  if (nums.length === 0) return 0;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

function calcKeyErrorRate(slice: AttemptLog[]): number {
  const totalKeys = slice.reduce((sum, a) => sum + a.totalKeys, 0);
  if (totalKeys <= 0) return 0;
  const errorKeys = slice.reduce((sum, a) => sum + a.errorKeys, 0);
  return Math.round((errorKeys / totalKeys) * 1000) / 10;
}

function createQueueItems(chunks: DrillChunk[]): DrillQueueItem[] {
  return chunks.map((c) => ({
    ...c,
    requiredPasses: 1,
    streak: 0,
    failCount: 0,
    totalAttempts: 0,
  }));
}

export function DrillStage({
  config,
  pacePreset,
  onPacePresetChange,
  onExitToHub,
  onBackToAnalytics,
  onDataChanged,
  onFocusChange,
}: DrillStageProps) {
  const [drillLang, setDrillLang] = useState<string>(
    ['en', 'pinyin', 'romaji'].includes(config.language) ? config.language : 'en'
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [pacePresets, setPacePresets] = useState<DrillPacePresets>(DEFAULT_PRESETS);
  const [matchedPairs, setMatchedPairs] = useState<string[]>([]);
  const [initialPool, setInitialPool] = useState<DrillChunk[]>([]);
  const [queue, setQueue] = useState<DrillQueueItem[]>([]);
  const [masteredIds, setMasteredIds] = useState<Set<string>>(new Set());
  const [stubbornMap, setStubbornMap] = useState<Record<string, number>>({});
  const [attempts, setAttempts] = useState<AttemptLog[]>([]);
  const [allIkis, setAllIkis] = useState<number[]>([]);

  // Active chunk typing state
  const [cursorIdx, setCursorIdx] = useState<number>(0);
  const [chunkHadError, setChunkHadError] = useState<boolean>(false);
  const [chunkErrors, setChunkErrors] = useState<number>(0);
  const [chunkTimedOut, setChunkTimedOut] = useState<boolean>(false);
  const [stepSlow, setStepSlow] = useState<Record<number, boolean>>({});
  const [missFlashKey, setMissFlashKey] = useState<string>('');
  const [missFlashActive, setMissFlashActive] = useState<boolean>(false);
  const [backspaceHint, setBackspaceHint] = useState<boolean>(false);

  // Live tempo gauge (0..100%)
  const [tempoPct, setTempoPct] = useState<number>(100);
  const [tempoBrokenLive, setTempoBrokenLive] = useState<boolean>(false);
  const [summary, setSummary] = useState<DrillSummary | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const rafRef = useRef<number | null>(null);
  const missTimerRef = useRef<number | null>(null);
  const bsTimerRef = useRef<number | null>(null);
  const lastCorrectTsRef = useRef<number | null>(null);
  const sessionStartRef = useRef<number | null>(null);
  const chunkIkisRef = useRef<number[]>([]);
  const savedSummaryRef = useRef<boolean>(false);

  const intervalLimitMs = pacePresets[pacePreset] || DEFAULT_PRESETS.recommended;
  const targetKeySet = useMemo(
    () => new Set(config.targetKeys.map((k) => k.toLowerCase())),
    [config.targetKeys]
  );

  const stopTempoLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const resetChunkState = useCallback(() => {
    stopTempoLoop();
    setCursorIdx(0);
    setChunkHadError(false);
    setChunkErrors(0);
    setChunkTimedOut(false);
    setStepSlow({});
    setMissFlashActive(false);
    setMissFlashKey('');
    setTempoPct(100);
    setTempoBrokenLive(false);
    lastCorrectTsRef.current = null;
    chunkIkisRef.current = [];
  }, [stopTempoLoop]);

  const startTempoLoop = useCallback(
    (startTs: number, limitMs: number) => {
      stopTempoLoop();
      const tick = () => {
        const elapsed = performance.now() - startTs;
        const remain = Math.max(0, 1 - elapsed / limitMs);
        setTempoPct(remain * 100);
        if (elapsed > limitMs) {
          setTempoBrokenLive(true);
          setChunkTimedOut(true);
          rafRef.current = null;
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [stopTempoLoop]
  );

  const initSessionWithChunks = useCallback(
    (chunks: DrillChunk[]) => {
      stopTempoLoop();
      setInitialPool(chunks);
      setQueue(createQueueItems(chunks));
      setMasteredIds(new Set());
      setStubbornMap({});
      setAttempts([]);
      setAllIkis([]);
      setSummary(null);
      sessionStartRef.current = null;
      savedSummaryRef.current = false;
      resetChunkState();
      onFocusChange(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    },
    [onFocusChange, resetChunkState, stopTempoLoop]
  );

  const loadDrill = useCallback(
    async (langOverride?: string) => {
      const lang = langOverride || drillLang;
      setLoading(true);
      try {
        const res = await api.generateDrill({
          targetKeys: config.targetKeys,
          language: lang,
          dictionarySlug: lang === config.language ? config.dictionarySlug : undefined,
          pacePreset,
          manualSelection: config.manualSelection,
          count: 12,
        });
        setPacePresets(res.pacePresets);
        setMatchedPairs(res.matchedConfusionPairs);
        initSessionWithChunks(res.chunks);
      } catch (err) {
        console.error('生成特训词根失败:', err);
      } finally {
        setLoading(false);
      }
    },
    [config.dictionarySlug, config.language, config.manualSelection, config.targetKeys, drillLang, initSessionWithChunks, pacePreset]
  );

  useEffect(() => {
    void loadDrill(drillLang);
    // Only re-generate when targetKeys or language change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.targetKeys.join(','), drillLang]);

  useEffect(() => {
    return () => {
      stopTempoLoop();
      if (missTimerRef.current !== null) window.clearTimeout(missTimerRef.current);
      if (bsTimerRef.current !== null) window.clearTimeout(bsTimerRef.current);
    };
  }, [stopTempoLoop]);

  const finishDrill = useCallback(
    (
      graduated: boolean,
      finalAttempts: AttemptLog[],
      finalMasteredIds: Set<string>,
      finalAllIkis: number[],
      finalStubbornMap: Record<string, number>
    ) => {
      stopTempoLoop();
      onFocusChange(false);

      const durationMs = sessionStartRef.current
        ? Math.max(500, Math.round(performance.now() - sessionStartRef.current))
        : 0;
      const w = Math.min(8, Math.max(1, Math.floor(finalAttempts.length / 2)));
      const initialErrorRate =
        finalAttempts.length <= 1
          ? calcKeyErrorRate(finalAttempts)
          : calcKeyErrorRate(finalAttempts.slice(0, w));
      const finalErrorRate =
        finalAttempts.length <= 1
          ? initialErrorRate
          : calcKeyErrorRate(finalAttempts.slice(-w));
      const avgIkiMs = mean(finalAllIkis);
      const onTempoCount = finalAttempts.filter((a) => !a.timedOut).length;
      const onTempoRate =
        finalAttempts.length > 0
          ? Math.round((onTempoCount / finalAttempts.length) * 1000) / 10
          : 100;

      const stubbornChunks = Object.entries(finalStubbornMap)
        .sort((a, b) => b[1] - a[1])
        .map(([chunkId, failCount]) => {
          const item = initialPool.find((c) => c.id === chunkId);
          return {
            text: item?.text || chunkId,
            failCount,
            mastered: finalMasteredIds.has(chunkId),
          };
        });

      const nextSummary: DrillSummary = {
        graduated,
        masteredCount: finalMasteredIds.size,
        poolSize: initialPool.length,
        totalAttempts: finalAttempts.length,
        initialErrorRate,
        finalErrorRate,
        avgIkiMs,
        onTempoRate,
        durationMs,
        intervalLimitMs,
        pacePreset,
        stubbornChunks,
      };
      setSummary(nextSummary);

      if (!savedSummaryRef.current && (graduated || finalAttempts.length >= 3)) {
        savedSummaryRef.current = true;
        void api
          .recordDrillSession({
            language: drillLang,
            dictionarySlug: config.dictionarySlug || '',
            targetKeys: config.targetKeys,
            pacePreset,
            intervalLimitMs,
            completedChunks: finalMasteredIds.size,
            totalAttempts: finalAttempts.length,
            initialErrorRate,
            finalErrorRate,
            avgIkiMs,
            onTempoRate,
            durationMs,
            graduated,
            attemptEvents: finalAttempts.map((a) => ({
              chunkText: a.text,
              source: a.source,
              hadError: a.hadError,
              timedOut: a.timedOut,
              errorKeys: a.errorKeys,
              totalKeys: a.totalKeys,
              avgIkiMs: a.avgIki,
              maxIkiMs: a.maxIki,
              passed: a.passed,
              recordedAt: a.recordedAt,
            })),
          })
          .then(() => {
            onDataChanged();
          })
          .catch((err) => console.error('保存特训记录失败:', err));
      }
    },
    [
      config.dictionarySlug,
      config.targetKeys,
      drillLang,
      initialPool,
      intervalLimitMs,
      onDataChanged,
      onFocusChange,
      pacePreset,
      stopTempoLoop,
    ]
  );

  const currentItem = queue[0] || null;
  const upcomingItems = useMemo(() => queue.slice(1, 5), [queue]);

  const liveMetrics = useMemo(() => {
    const windowAttempts = attempts.slice(-10);
    const rollingErrRate = calcKeyErrorRate(windowAttempts);
    const initialSlice = attempts.slice(0, Math.min(6, Math.max(1, attempts.length)));
    const initErrRate = calcKeyErrorRate(initialSlice);
    const onTempoCount = attempts.filter((a) => !a.timedOut).length;
    const onTempoRate =
      attempts.length > 0 ? Math.round((onTempoCount / attempts.length) * 100) : 100;
    const avgIki = mean(allIkis);
    return { rollingErrRate, initErrRate, onTempoRate, avgIki };
  }, [attempts, allIkis]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (summary || loading || !currentItem) return;
      if (e.repeat) return;

      if (e.key === 'Tab') {
        e.preventDefault();
        initSessionWithChunks(initialPool);
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        resetChunkState();
        soundEngine.playBackspace();
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === 'Backspace') {
        e.preventDefault();
        setBackspaceHint(true);
        if (bsTimerRef.current !== null) window.clearTimeout(bsTimerRef.current);
        bsTimerRef.current = window.setTimeout(() => setBackspaceHint(false), 1200);
        return;
      }

      if (e.key.length !== 1) return;
      e.preventDefault();

      const target = currentItem.text;
      const expected = target[cursorIdx];
      if (!expected) return;

      const pressed = e.key.toLowerCase();
      if (!sessionStartRef.current) {
        sessionStartRef.current = performance.now();
        onFocusChange(true);
      }

      // Zero-backspace gentle correction: wrong key flashes & logs, cursor stays put
      if (pressed !== expected.toLowerCase()) {
        soundEngine.playKey(true);
        setChunkHadError(true);
        setChunkErrors((n) => n + 1);
        setMissFlashKey(e.key);
        setMissFlashActive(true);
        if (missTimerRef.current !== null) window.clearTimeout(missTimerRef.current);
        missTimerRef.current = window.setTimeout(() => setMissFlashActive(false), 260);
        return;
      }

      // Correct key!
      const now = performance.now();
      let stepTimedOut = false;
      let nextChunkIkis = chunkIkisRef.current;

      if (cursorIdx === 0) {
        lastCorrectTsRef.current = now;
        startTempoLoop(now, intervalLimitMs);
      } else {
        const prevTs = lastCorrectTsRef.current ?? now;
        const iki = Math.max(0, Math.round(now - prevTs));
        nextChunkIkis = [...nextChunkIkis, iki];
        chunkIkisRef.current = nextChunkIkis;
        if (iki > intervalLimitMs) {
          stepTimedOut = true;
          setChunkTimedOut(true);
          setStepSlow((prev) => ({ ...prev, [cursorIdx]: true }));
        }
        lastCorrectTsRef.current = now;
        if (cursorIdx + 1 < target.length) {
          setTempoBrokenLive(false);
          startTempoLoop(now, intervalLimitMs);
        }
      }

      const nextCursor = cursorIdx + 1;
      setMissFlashActive(false);

      if (nextCursor < target.length) {
        soundEngine.playKey(false);
        setCursorIdx(nextCursor);
        return;
      }

      // Chunk completed!
      stopTempoLoop();
      const finalChunkError = chunkHadError;
      const finalChunkTimedOut = chunkTimedOut || stepTimedOut;
      const passed = !finalChunkError && !finalChunkTimedOut;

      if (passed) soundEngine.playWordComplete();
      else soundEngine.playKey(true);

      const maxIki = nextChunkIkis.length > 0 ? Math.max(...nextChunkIkis) : 0;
      const attemptLog: AttemptLog = {
        chunkId: currentItem.id,
        text: target,
        source: currentItem.source,
        hadError: finalChunkError,
        timedOut: finalChunkTimedOut,
        errorKeys: chunkErrors,
        totalKeys: target.length + chunkErrors,
        avgIki: mean(nextChunkIkis),
        maxIki,
        passed,
        recordedAt: new Date().toISOString(),
      };
      const nextAttempts = [...attempts, attemptLog];
      const nextAllIkis = [...allIkis, ...nextChunkIkis];
      const nextMastered = new Set(masteredIds);
      const nextStubborn = { ...stubbornMap };

      const [head, ...rest] = queue;
      const updatedItem: DrillQueueItem = {
        ...head,
        totalAttempts: head.totalAttempts + 1,
      };
      let nextQueue: DrillQueueItem[];

      if (passed) {
        updatedItem.streak += 1;
        if (updatedItem.streak >= updatedItem.requiredPasses) {
          nextMastered.add(updatedItem.id);
          nextQueue = rest;
        } else {
          const insertIdx = Math.min(rest.length, rest.length > 2 ? 3 : 2);
          nextQueue = [...rest.slice(0, insertIdx), updatedItem, ...rest.slice(insertIdx)];
        }
      } else {
        updatedItem.streak = 0;
        updatedItem.failCount += 1;
        updatedItem.requiredPasses = 2;
        nextStubborn[updatedItem.id] = (nextStubborn[updatedItem.id] || 0) + 1;
        const insertIdx = Math.min(rest.length, rest.length > 2 ? 3 : 2);
        nextQueue = [...rest.slice(0, insertIdx), updatedItem, ...rest.slice(insertIdx)];
      }

      setAttempts(nextAttempts);
      setAllIkis(nextAllIkis);
      setMasteredIds(nextMastered);
      setStubbornMap(nextStubborn);
      setQueue(nextQueue);
      resetChunkState();

      if (nextQueue.length === 0) {
        finishDrill(true, nextAttempts, nextMastered, nextAllIkis, nextStubborn);
      }
    },
    [
      summary,
      loading,
      currentItem,
      cursorIdx,
      chunkHadError,
      chunkTimedOut,
      chunkErrors,
      attempts,
      allIkis,
      masteredIds,
      stubbornMap,
      queue,
      intervalLimitMs,
      initSessionWithChunks,
      initialPool,
      resetChunkState,
      onFocusChange,
      startTempoLoop,
      stopTempoLoop,
      finishDrill,
    ]
  );

  const progressPct =
    initialPool.length > 0 ? Math.round((masteredIds.size / initialPool.length) * 100) : 0;

  if (summary) {
    const nextPresetIdx = PACE_ORDER.indexOf(pacePreset) + 1;
    const canBumpPace = nextPresetIdx > 0 && nextPresetIdx < PACE_ORDER.length;
    const nextPreset = canBumpPace ? PACE_ORDER[nextPresetIdx] : null;
    const improved = summary.finalErrorRate < summary.initialErrorRate;

    return (
      <div className="typing-container">
        <div className="summary-card">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 className="page-title" style={{ margin: 0 }}>
                {summary.graduated ? '连击特训通关' : '特训阶段总结'}
              </h2>
              <span className="status-pill done">已隔离 · 未计入主热区</span>
            </div>
            <p className="page-subtitle">
              目标键 {config.targetKeys.map((k) => k.toUpperCase()).join(' / ')} · 共连击 {summary.totalAttempts} 次 · 用时{' '}
              {Math.max(1, Math.round(summary.durationMs / 1000))} 秒
            </p>
          </div>

          <div className="summary-stats">
            <div className="stat-box">
              <span className="stat-label">错误率变化（初期 → 收尾）</span>
              <span className="stat-value" style={{ fontSize: 22, color: improved ? 'var(--correct)' : 'var(--text-primary)' }}>
                {summary.initialErrorRate}% → {summary.finalErrorRate}%
              </span>
            </div>
            <div className="stat-box">
              <span className="stat-label">平均连击间隔（上限 {summary.intervalLimitMs}ms）</span>
              <span className="stat-value" style={{ fontSize: 22, color: 'var(--accent)' }}>
                {summary.avgIkiMs}ms
              </span>
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                连击达标率 {summary.onTempoRate}%
              </span>
            </div>
            <div className="stat-box">
              <span className="stat-label">攻克词根</span>
              <span className="stat-value" style={{ fontSize: 22, color: 'var(--correct)' }}>
                {summary.masteredCount} / {summary.poolSize}
              </span>
            </div>
          </div>

          {summary.stubbornChunks.length > 0 && (
            <div>
              <div className="stat-label" style={{ marginBottom: 8 }}>
                本次触发过回流巩固的连击块：
              </div>
              <div className="mistake-chip-list">
                {summary.stubbornChunks.map((sc) => (
                  <span
                    key={sc.text}
                    className="mistake-chip"
                    style={
                      sc.mastered
                        ? { background: 'var(--correct-soft)', color: 'var(--correct)' }
                        : undefined
                    }
                  >
                    {sc.text} ({sc.failCount}次回流){sc.mastered ? ' ✓' : ''}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button type="button" className="btn btn-primary" onClick={() => void loadDrill(drillLang)}>
              <RefreshCw size={14} /> 再练一组新词根
            </button>
            {nextPreset && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onPacePresetChange(nextPreset);
                  void loadDrill(drillLang);
                }}
              >
                <Zap size={14} /> 提升至「{PACE_LABELS[nextPreset]} {pacePresets[nextPreset]}ms」再练
              </button>
            )}
            <button type="button" className="btn" onClick={onExitToHub}>
              <ArrowLeft size={14} /> 返回特训台
            </button>
            {onBackToAnalytics && (
              <button type="button" className="btn btn-ghost" onClick={onBackToAnalytics}>
                查看热区统计
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="typing-container">
      {/* Toolbar */}
      <div className="stage-toolbar">
        <div className="toolbar-group">
          <span className="lang-pill" data-lang={drillLang}>
            直觉连击特训
          </span>
          <div className="drill-key-chips">
            {config.targetKeys.map((k) => (
              <span key={k} className="mini-key-chip active static">
                {k.toUpperCase()}
              </span>
            ))}
          </div>
          <select
            className="toolbar-select"
            value={drillLang}
            onChange={(e) => setDrillLang(e.target.value)}
            aria-label="选择词根语言"
          >
            {LANG_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onExitToHub}>
            <ArrowLeft size={13} /> 返回特训台
          </button>
        </div>

        <div className="toolbar-group">
          <div className="size-switcher" title="块内相邻按键时间上限（根据历史 WPM 自适应）">
            {PACE_ORDER.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`size-btn${pacePreset === preset ? ' active' : ''}`}
                onClick={() => {
                  onPacePresetChange(preset);
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
              >
                {PACE_LABELS[preset]} {pacePresets[preset]}ms
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => void loadDrill(drillLang)}
            title="换一组新词根"
          >
            <RefreshCw size={13} /> 换一组
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={() => initSessionWithChunks(initialPool)}
            title="重新开始本组 (Tab)"
          >
            <RotateCcw size={13} />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={attempts.length === 0}
            onClick={() => finishDrill(false, attempts, masteredIds, allIkis, stubbornMap)}
          >
            <Flag size={13} /> 提前结算
          </button>
        </div>
      </div>

      {/* Mastery Progress Bar */}
      <div className="progress-track">
        <div
          className="progress-fill"
          style={{ width: `${progressPct}%`, background: 'var(--correct)' }}
        />
      </div>

      {/* Drill Focus Arena */}
      <div
        className="typing-arena"
        onClick={() => inputRef.current?.focus()}
        role="application"
        aria-label="直觉连击特训区域"
      >
        <input
          ref={inputRef}
          className="hidden-input"
          type="text"
          value=""
          onChange={() => {}}
          onKeyDown={handleKeyDown}
          autoFocus
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          aria-label="特训键盘输入捕获框"
        />

        {loading ? (
          <div className="empty-state">正在为你生成高频词根连击块...</div>
        ) : !currentItem ? (
          <div className="empty-state">暂无匹配的词根块。</div>
        ) : (
          <>
            <div className="live-hud">
              <span className="hud-item">
                已掌握
                <strong>
                  {masteredIds.size} / {initialPool.length}
                </strong>
              </span>
              <span className="hud-item">
                近期错误率
                <strong
                  style={{
                    color:
                      attempts.length > 0 && liveMetrics.rollingErrRate < liveMetrics.initErrRate
                        ? 'var(--correct)'
                        : undefined,
                  }}
                >
                  {liveMetrics.rollingErrRate}%
                </strong>
              </span>
              <span className="hud-item">
                连击达标<strong>{liveMetrics.onTempoRate}%</strong>
              </span>
              <span className="hud-item">
                平均连击<strong>{liveMetrics.avgIki || '—'}{liveMetrics.avgIki ? 'ms' : ''}</strong>
              </span>
            </div>

            <div className="drill-badges">
              {currentItem.requiredPasses > 1 && (
                <span className="drill-pill requeue">
                  <CheckCircle2 size={12} /> 回流巩固 · 连对 {currentItem.streak}/{currentItem.requiredPasses}
                </span>
              )}
              {currentItem.isReview && (
                <span className="drill-pill review">
                  智能复习 · {currentItem.reviewReasons?.[0] || '自动加权'}
                </span>
              )}
              {currentItem.confusionPair && (
                <span className="drill-pill confusion">
                  易混区分 {currentItem.confusionPair}
                </span>
              )}
              {matchedPairs.length === 0 && currentItem.source === 'corpus' && (
                <span className="drill-pill">词库提取片段</span>
              )}
            </div>

            <div className="word-stage">
              {currentItem.text.split('').map((ch, i) => {
                const isTarget = targetKeySet.has(ch.toLowerCase());
                let cls = 'char';
                if (i < cursorIdx) {
                  cls += stepSlow[i] ? ' drill-slow' : ' correct';
                } else if (i === cursorIdx && missFlashActive) {
                  cls += ' drill-miss';
                }
                if (isTarget && i >= cursorIdx) {
                  cls += ' drill-target';
                }
                return (
                  <span key={`${currentItem.id}-${i}`} style={{ display: 'inline-flex', alignItems: 'center' }}>
                    {i === cursorIdx && (
                      <span className={`caret${cursorIdx > 0 ? ' typing' : ''}`} />
                    )}
                    <span className={cls}>{ch}</span>
                  </span>
                );
              })}
            </div>

            {/* Live Intra-Chunk Tempo Gauge */}
            <div className="drill-tempo-wrap">
              <div className="drill-tempo-track">
                <div
                  className={`drill-tempo-fill${tempoBrokenLive || chunkTimedOut ? ' broken' : ''}`}
                  style={{ width: `${cursorIdx === 0 ? 100 : tempoPct}%` }}
                />
              </div>
              <div
                className={`drill-tempo-caption${
                  missFlashActive
                    ? ' miss'
                    : tempoBrokenLive || chunkTimedOut
                    ? ' warn'
                    : ''
                }`}
              >
                {missFlashActive
                  ? `误按「${missFlashKey}」· 无需退格，直接按正确键继续`
                  : backspaceHint
                  ? '零退格模式：无需按 Backspace，直接按正确字母'
                  : cursorIdx === 0
                  ? `按下首字母开始连击 · 块内每键 ≤ ${intervalLimitMs}ms`
                  : tempoBrokenLive || chunkTimedOut
                  ? '节奏未连贯 · 打完后该块将自动回流巩固'
                  : '保持连击节奏…'}
              </div>
            </div>

            {upcomingItems.length > 0 && (
              <div className="next-preview" aria-hidden="true">
                {upcomingItems.map((item, idx) => (
                  <span
                    key={`${item.id}-up-${idx}`}
                    className={`drill-preview-item${item.requiredPasses > 1 ? ' requeue' : ''}`}
                  >
                    {item.text}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className="stage-hints">
        <span>本模式严格隔离：击键不计入主热区与错词本</span>
        <span>
          <span className="kbd">Esc</span> 重打当前块
        </span>
        <span>
          <span className="kbd">Tab</span> 重置本组
        </span>
        <span>蓝点为目标薄弱键 · 失误或超时需连续 2 次无错达标出队</span>
      </div>
    </div>
  );
}
