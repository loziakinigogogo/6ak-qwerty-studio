import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  CornerDownLeft,
  Eye,
  EyeOff,
  RotateCcw,
  Sparkles,
  Type,
} from 'lucide-react';
import { api } from '../api';
import { soundEngine } from '../audio/soundEngine';
import type {
  DictionaryItem,
  DictionaryProgress,
  KeyEventPayload,
  PracticeMode,
  PracticeWordItem,
  WordItem,
  WordResultPayload,
} from '../types';

interface TypingStageProps {
  dictionaries: DictionaryItem[];
  activeSlug: string;
  onSelectSlug: (slug: string) => void;
  chapterSize: number;
  onChapterSizeChange: (size: number) => void;
  showPhonetic: boolean;
  onTogglePhonetic: () => void;
  showTranslation: boolean;
  onToggleTranslation: () => void;
  confirmWithEnter: boolean;
  onToggleConfirmWithEnter: () => void;
  practiceMistakes?: WordItem[] | null;
  onExitMistakesMode: () => void;
  onDataChanged: () => void;
  onFocusChange: (focused: boolean) => void;
}

interface CompletedSummary {
  wpm: number;
  accuracy: number;
  durationMs: number;
  mistypedWords: PracticeWordItem[];
  totalWords: number;
}

const ROUND_SIZES = [10, 20, 30, 50];
const MAX_OVERFLOW = 8;

const MODE_OPTIONS: Array<{
  mode: PracticeMode;
  title: string;
  desc: string;
  shortLabel?: string;
}> = [
  {
    mode: 'smart',
    title: '智能推进（推荐）',
    desc: '自动混入待复习与易错词，其余推进新词',
  },
  {
    mode: 'new',
    title: '只练新词',
    desc: '按词库顺序只抽取从未练过的词条',
    shortLabel: '新词',
  },
  {
    mode: 'review',
    title: '专注复习',
    desc: '优先清空错词与到期复习词条',
    shortLabel: '复习',
  },
];

export function TypingStage({
  dictionaries,
  activeSlug,
  onSelectSlug,
  chapterSize,
  onChapterSizeChange,
  showPhonetic,
  onTogglePhonetic,
  showTranslation,
  onToggleTranslation,
  confirmWithEnter,
  onToggleConfirmWithEnter,
  practiceMistakes = null,
  onExitMistakesMode,
  onDataChanged,
  onFocusChange,
}: TypingStageProps) {
  const isMistakesMode = Boolean(practiceMistakes && practiceMistakes.length > 0);
  const [practiceMode, setPracticeMode] = useState<PracticeMode>('smart');
  const [progress, setProgress] = useState<DictionaryProgress | null>(null);
  const [composition, setComposition] = useState<{
    reviewCount: number;
    newCount: number;
    consolidateCount: number;
  }>({ reviewCount: 0, newCount: 0, consolidateCount: 0 });
  const [words, setWords] = useState<PracticeWordItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  // Active typing state
  const [wordIndex, setWordIndex] = useState<number>(0);
  const [typed, setTyped] = useState<string>('');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState<number>(Date.now());
  const [totalKeystrokes, setTotalKeystrokes] = useState<number>(0);
  const [errorKeystrokes, setErrorKeystrokes] = useState<number>(0);
  const [completedChars, setCompletedChars] = useState<number>(0);
  const [currentWordHadError, setCurrentWordHadError] = useState<boolean>(false);
  const [summary, setSummary] = useState<CompletedSummary | null>(null);
  const [isRetrySubset, setIsRetrySubset] = useState<boolean>(false);
  const [progressPopoverOpen, setProgressPopoverOpen] = useState<boolean>(false);
  const [enterRejectHint, setEnterRejectHint] = useState<boolean>(false);

  const wordResultsRef = useRef<WordResultPayload[]>([]);
  const keyEventsRef = useRef<KeyEventPayload[]>([]);
  const mistypedRef = useRef<PracticeWordItem[]>([]);
  const lastKeyTsRef = useRef<number | null>(null);
  const wordIkiSumRef = useRef<number>(0);
  const wordIkiCountRef = useRef<number>(0);
  const roundWordsRef = useRef<PracticeWordItem[]>([]);
  const arenaRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const progressPickerRef = useRef<HTMLDivElement>(null);
  const enterRejectTimerRef = useRef<number | null>(null);

  const clearEnterRejectHint = useCallback(() => {
    if (enterRejectTimerRef.current !== null) {
      window.clearTimeout(enterRejectTimerRef.current);
      enterRejectTimerRef.current = null;
    }
    setEnterRejectHint(false);
  }, []);

  useEffect(() => {
    return () => {
      if (enterRejectTimerRef.current !== null) {
        window.clearTimeout(enterRejectTimerRef.current);
      }
    };
  }, []);

  const resetRunState = useCallback(() => {
    setWordIndex(0);
    setTyped('');
    setStartedAt(null);
    setNowTick(Date.now());
    setTotalKeystrokes(0);
    setErrorKeystrokes(0);
    setCompletedChars(0);
    setCurrentWordHadError(false);
    setSummary(null);
    clearEnterRejectHint();
    wordResultsRef.current = [];
    keyEventsRef.current = [];
    mistypedRef.current = [];
    lastKeyTsRef.current = null;
    wordIkiSumRef.current = 0;
    wordIkiCountRef.current = 0;
    onFocusChange(false);
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [clearEnterRejectHint, onFocusChange]);

  const loadPracticeRound = useCallback(
    async (slug: string, size: number, mode: PracticeMode, excludeIds?: number[]) => {
      if (!slug) return;
      setLoading(true);
      try {
        const res = await api.getPracticeQueue(slug, {
          size,
          mode,
          exclude: excludeIds,
        });
        setProgress(res.progress);
        setComposition(res.composition);
        setWords(res.words);
        roundWordsRef.current = res.words;
        setIsRetrySubset(false);
        resetRunState();
      } catch (err) {
        console.error('加载练习词组失败:', err);
      } finally {
        setLoading(false);
      }
    },
    [resetRunState]
  );

  useEffect(() => {
    if (isMistakesMode && practiceMistakes) {
      setWords(practiceMistakes);
      roundWordsRef.current = practiceMistakes;
      setIsRetrySubset(false);
      resetRunState();
      return;
    }
    if (activeSlug) {
      void loadPracticeRound(activeSlug, chapterSize, practiceMode);
    }
  }, [
    activeSlug,
    chapterSize,
    practiceMode,
    isMistakesMode,
    practiceMistakes,
    loadPracticeRound,
    resetRunState,
  ]);

  useEffect(() => {
    if (!startedAt || summary) return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 400);
    return () => window.clearInterval(timer);
  }, [startedAt, summary]);

  const currentWord = words[wordIndex] || null;
  const upcomingWords = useMemo(
    () => words.slice(wordIndex + 1, wordIndex + 4),
    [words, wordIndex]
  );

  const liveStats = useMemo(() => {
    if (!startedAt) {
      return { wpm: 0, accuracy: 100 };
    }
    const elapsedMin = Math.max((nowTick - startedAt) / 60000, 1 / 60);
    const wpm = Math.round(completedChars / 5 / elapsedMin);
    const accuracy =
      totalKeystrokes > 0
        ? Math.round(((totalKeystrokes - errorKeystrokes) / totalKeystrokes) * 1000) / 10
        : 100;
    return { wpm: Number.isFinite(wpm) ? wpm : 0, accuracy };
  }, [startedAt, nowTick, completedChars, totalKeystrokes, errorKeystrokes]);

  const finishRun = useCallback(
    async (
      finalCompletedChars: number,
      finalTotalKeys: number,
      finalErrorKeys: number,
      runStart: number
    ) => {
      const durationMs = Math.max(500, Date.now() - runStart);
      const elapsedMin = durationMs / 60000;
      const wpm = Math.round(finalCompletedChars / 5 / elapsedMin);
      const accuracy =
        finalTotalKeys > 0
          ? Math.round(((finalTotalKeys - finalErrorKeys) / finalTotalKeys) * 1000) / 10
          : 100;

      onFocusChange(false);
      setSummary({
        wpm,
        accuracy,
        durationMs,
        mistypedWords: [...mistypedRef.current],
        totalWords: words.length,
      });

      const dictSlug = isMistakesMode
        ? words[0]?.dictionaryId
          ? dictionaries.find((d) => d.id === words[0].dictionaryId)?.slug || activeSlug
          : activeSlug
        : activeSlug;

      if (dictSlug && !isRetrySubset) {
        try {
          const res = await api.recordSession({
            dictionarySlug: dictSlug,
            chapterIndex: 0,
            chapterSize: words.length,
            mode: isMistakesMode ? 'mistakes' : practiceMode,
            wpm,
            accuracy,
            durationMs,
            totalChars: finalCompletedChars,
            errorCount: finalErrorKeys,
            wordResults: wordResultsRef.current,
            keyEvents: keyEventsRef.current,
          });
          if (!isMistakesMode && res.progress) {
            setProgress(res.progress);
          }
          onDataChanged();
        } catch (err) {
          console.error('保存练习记录失败:', err);
        }
      }
    },
    [
      activeSlug,
      dictionaries,
      isMistakesMode,
      isRetrySubset,
      onDataChanged,
      onFocusChange,
      practiceMode,
      words,
    ]
  );

  useEffect(() => {
    if (!progressPopoverOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (progressPickerRef.current && !progressPickerRef.current.contains(e.target as Node)) {
        setProgressPopoverOpen(false);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProgressPopoverOpen(false);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [progressPopoverOpen]);

  const commitCurrentWord = useCallback(
    (
      finalTotalKeys: number,
      finalErrorKeys: number,
      wordHasErr: boolean,
      runStart: number
    ) => {
      if (!currentWord) return;
      soundEngine.playWordComplete();
      const wordAvgIki =
        wordIkiCountRef.current > 0
          ? Math.round(wordIkiSumRef.current / wordIkiCountRef.current)
          : undefined;
      lastKeyTsRef.current = null;
      wordIkiSumRef.current = 0;
      wordIkiCountRef.current = 0;

      wordResultsRef.current.push({
        wordId: currentWord.id,
        hadError: wordHasErr,
        ...(wordAvgIki !== undefined ? { avgIkiMs: wordAvgIki } : {}),
      });
      if (wordHasErr) {
        mistypedRef.current.push(currentWord);
      }

      const nextCompletedChars = completedChars + currentWord.text.length;
      setCompletedChars(nextCompletedChars);
      setTyped('');
      setCurrentWordHadError(false);
      clearEnterRejectHint();

      if (wordIndex + 1 >= words.length) {
        void finishRun(nextCompletedChars, finalTotalKeys, finalErrorKeys, runStart);
      } else {
        setWordIndex((prev) => prev + 1);
      }
    },
    [clearEnterRejectHint, completedChars, currentWord, finishRun, wordIndex, words.length]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (summary || !currentWord || progressPopoverOpen) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        setTyped('');
        clearEnterRejectHint();
        lastKeyTsRef.current = null;
        soundEngine.playBackspace();
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        resetRunState();
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) {
        if (e.key === 'Backspace' && (e.ctrlKey || e.altKey)) {
          e.preventDefault();
          setTyped('');
          clearEnterRejectHint();
          lastKeyTsRef.current = null;
          soundEngine.playBackspace();
        }
        return;
      }

      if (e.key === 'Backspace') {
        e.preventDefault();
        clearEnterRejectHint();
        if (typed.length > 0) {
          setTyped((prev) => prev.slice(0, -1));
          soundEngine.playBackspace();
        }
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.repeat) return;
        if (typed === currentWord.text) {
          commitCurrentWord(
            totalKeystrokes,
            errorKeystrokes,
            currentWordHadError,
            startedAt ?? Date.now()
          );
        } else if (confirmWithEnter) {
          soundEngine.playKey(true);
          setEnterRejectHint(true);
          if (enterRejectTimerRef.current !== null) {
            window.clearTimeout(enterRejectTimerRef.current);
          }
          enterRejectTimerRef.current = window.setTimeout(() => {
            setEnterRejectHint(false);
            enterRejectTimerRef.current = null;
          }, 650);
        }
        return;
      }

      if (e.key.length !== 1) return;
      e.preventDefault();
      clearEnterRejectHint();

      const target = currentWord.text;
      if (typed.length >= target.length + MAX_OVERFLOW) {
        soundEngine.playKey(true);
        return;
      }

      const runStart = startedAt ?? Date.now();
      if (!startedAt) {
        setStartedAt(runStart);
        setNowTick(runStart);
        onFocusChange(true);
      }

      const charIdx = typed.length;
      const expectedChar = charIdx < target.length ? target[charIdx] : '';
      const isCorrect = expectedChar !== '' && e.key === expectedChar;
      const nextTyped = typed + e.key;
      const nextTotalKeys = totalKeystrokes + 1;
      const nextErrorKeys = errorKeystrokes + (isCorrect ? 0 : 1);
      const wordHasErr = currentWordHadError || !isCorrect;

      setTotalKeystrokes(nextTotalKeys);
      setErrorKeystrokes(nextErrorKeys);
      setCurrentWordHadError(wordHasErr);

      if (expectedChar) {
        const nowPerf = performance.now();
        const rawIki =
          lastKeyTsRef.current !== null ? Math.round(nowPerf - lastKeyTsRef.current) : undefined;
        const ikiMs =
          rawIki !== undefined && rawIki >= 15 && rawIki <= 2000 ? rawIki : undefined;
        lastKeyTsRef.current = nowPerf;
        if (ikiMs !== undefined) {
          wordIkiSumRef.current += ikiMs;
          wordIkiCountRef.current += 1;
        }
        keyEventsRef.current.push({
          expectedKey: expectedChar,
          actualKey: e.key,
          isError: !isCorrect,
          ...(ikiMs !== undefined ? { ikiMs } : {}),
        });
      }

      if (nextTyped === target) {
        if (confirmWithEnter) {
          soundEngine.playKey(false);
          setTyped(nextTyped);
        } else {
          commitCurrentWord(nextTotalKeys, nextErrorKeys, wordHasErr, runStart);
        }
      } else {
        soundEngine.playKey(!isCorrect);
        setTyped(nextTyped);
      }
    },
    [
      summary,
      currentWord,
      typed,
      startedAt,
      totalKeystrokes,
      errorKeystrokes,
      currentWordHadError,
      progressPopoverOpen,
      confirmWithEnter,
      commitCurrentWord,
      clearEnterRejectHint,
      onFocusChange,
      resetRunState,
    ]
  );

  const focusInput = () => {
    inputRef.current?.focus();
  };

  const isActivelyTyping = Boolean(startedAt && !summary);
  const isReadyToConfirm = Boolean(confirmWithEnter && currentWord && typed === currentWord.text);
  const progressPct = words.length > 0 ? Math.round((wordIndex / words.length) * 100) : 0;

  const activeModeMeta = MODE_OPTIONS.find((m) => m.mode === practiceMode) || MODE_OPTIONS[0];

  const masteryPercents = useMemo(() => {
    if (!progress || progress.total === 0) {
      return { mastered: 0, learning: 0, due: 0, unseen: 100 };
    }
    const t = progress.total;
    return {
      mastered: (progress.masteredCount / t) * 100,
      learning: (progress.learningCount / t) * 100,
      due: (progress.dueCount / t) * 100,
      unseen: (progress.unseenCount / t) * 100,
    };
  }, [progress]);

  // Render characters with gentle error highlight and smooth caret
  const renderWordChars = () => {
    if (!currentWord) return null;
    const target = currentWord.text;
    const elements: React.ReactNode[] = [];
    const totalLen = Math.max(target.length, typed.length);

    for (let i = 0; i < totalLen; i += 1) {
      if (i === typed.length) {
        elements.push(
          <span key="caret" className={`caret${isActivelyTyping ? ' typing' : ''}`} />
        );
      }
      if (i < target.length) {
        const expected = target[i];
        const actual = i < typed.length ? typed[i] : null;
        const isSpace = expected === ' ';
        let cls = 'char';
        if (isSpace) cls += ' space';
        if (actual !== null) {
          cls += actual === expected ? ' correct' : ' wrong';
        }
        elements.push(
          <span key={`t-${i}`} className={cls}>
            {isSpace ? '\u00A0' : expected}
          </span>
        );
      } else {
        const extraChar = typed[i];
        elements.push(
          <span key={`e-${i}`} className="char extra">
            {extraChar === ' ' ? '\u00A0' : extraChar}
          </span>
        );
      }
    }

    if (typed.length >= totalLen) {
      elements.push(
        <span key="caret-end" className={`caret${isActivelyTyping ? ' typing' : ''}`} />
      );
    }
    return elements;
  };

  if (summary) {
    const seconds = Math.round(summary.durationMs / 1000);
    return (
      <div className="typing-container">
        <div className="summary-card">
          <div>
            <h2 className="page-title">
              {isMistakesMode ? '错词专项完成' : isRetrySubset ? '错词重练完成' : '本轮练习完成'}
            </h2>
            <p className="page-subtitle">
              共练习 {summary.totalWords} 个词，用时 {seconds} 秒
              {!isMistakesMode && progress
                ? ` · 已学 ${progress.coveredCount} / ${progress.total} · 待复习 ${progress.dueCount}`
                : ''}
            </p>
          </div>

          <div className="summary-stats">
            <div className="stat-box">
              <span className="stat-label">速度 (WPM)</span>
              <span className="stat-value" style={{ color: 'var(--accent)' }}>
                {summary.wpm}
              </span>
            </div>
            <div className="stat-box">
              <span className="stat-label">准确率</span>
              <span
                className="stat-value"
                style={{ color: summary.accuracy >= 95 ? 'var(--correct)' : 'var(--warn)' }}
              >
                {summary.accuracy}%
              </span>
            </div>
            <div className="stat-box">
              <span className="stat-label">出现过失误的词</span>
              <span
                className="stat-value"
                style={{ color: summary.mistypedWords.length ? 'var(--error)' : 'var(--correct)' }}
              >
                {summary.mistypedWords.length}
              </span>
            </div>
          </div>

          {summary.mistypedWords.length > 0 && (
            <div>
              <div className="stat-label" style={{ marginBottom: 8 }}>
                这些词打字时有过修改或误触（已记入错词本，后续会自动安排复习）：
              </div>
              <div className="mistake-chip-list">
                {summary.mistypedWords.map((w) => (
                  <span key={`${w.id}-${w.text}`} className="mistake-chip">
                    {w.text}
                    {w.display && w.display !== w.text ? ` · ${w.display}` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {!isMistakesMode && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const excludeIds = roundWordsRef.current.map((w) => w.id);
                  void loadPracticeRound(activeSlug, chapterSize, practiceMode, excludeIds);
                }}
              >
                下一轮 <ArrowRight size={15} />
              </button>
            )}
            {summary.mistypedWords.length > 0 && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setWords(summary.mistypedWords);
                  setIsRetrySubset(true);
                  resetRunState();
                }}
              >
                <Sparkles size={14} /> 重练本组错词 ({summary.mistypedWords.length})
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => {
                if (isRetrySubset && roundWordsRef.current.length > 0) {
                  setWords(roundWordsRef.current);
                  setIsRetrySubset(false);
                }
                resetRunState();
              }}
            >
              <RotateCcw size={14} /> 重练本轮
            </button>
            {isMistakesMode && (
              <button type="button" className="btn btn-ghost" onClick={onExitMistakesMode}>
                返回智能练习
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
      <div className={`stage-toolbar${isActivelyTyping ? ' dimmed' : ''}`}>
        <div className="toolbar-group">
          {isMistakesMode ? (
            <>
              <span className="lang-pill" data-lang="pinyin">错词专项模式</span>
              <button type="button" className="btn btn-sm btn-ghost" onClick={onExitMistakesMode}>
                退出错词模式
              </button>
            </>
          ) : (
            <>
              <select
                className="toolbar-select"
                value={activeSlug}
                onChange={(e) => {
                  onSelectSlug(e.target.value);
                  setProgressPopoverOpen(false);
                }}
                aria-label="选择词库"
              >
                {dictionaries.map((d) => (
                  <option key={d.slug} value={d.slug}>
                    {d.name} ({d.wordCount} 词)
                  </option>
                ))}
              </select>

              <div className="size-switcher" title="每轮词数">
                {ROUND_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    className={`size-btn${chapterSize === sz ? ' active' : ''}`}
                    onClick={() => {
                      onChapterSizeChange(sz);
                      setProgressPopoverOpen(false);
                    }}
                  >
                    {sz}
                  </button>
                ))}
              </div>

              {progress && (
                <div className="progress-pill" ref={progressPickerRef}>
                  <button
                    type="button"
                    className={`progress-pill-trigger${progressPopoverOpen ? ' open' : ''}`}
                    onClick={() => setProgressPopoverOpen((open) => !open)}
                    aria-expanded={progressPopoverOpen}
                    aria-haspopup="dialog"
                    title="查看词库进度并切换练习模式"
                  >
                    <span>
                      已学 <strong>{progress.coveredCount}</strong>{' '}
                      <span className="progress-total">/ {progress.total}</span>
                    </span>
                    {activeModeMeta.shortLabel && (
                      <span className="progress-mode-badge">{activeModeMeta.shortLabel}</span>
                    )}
                    {progress.dueCount > 0 && (
                      <span className="progress-due-badge">待复习 {progress.dueCount}</span>
                    )}
                    <ChevronDown size={13} className="progress-chevron" />
                  </button>

                  {progressPopoverOpen && (
                    <div className="progress-popover" role="dialog" aria-label="词库掌握进度与模式">
                      <div className="progress-popover-header">
                        <span>词库掌握进度</span>
                        <span className="progress-popover-meta">
                          {progress.total > 0
                            ? `${Math.round((progress.coveredCount / progress.total) * 100)}% 已覆盖`
                            : '0 词'}
                        </span>
                      </div>

                      <div className="mastery-bar" aria-hidden="true">
                        <span
                          className="mastery-seg mastered"
                          style={{ width: `${masteryPercents.mastered}%` }}
                        />
                        <span
                          className="mastery-seg learning"
                          style={{ width: `${masteryPercents.learning}%` }}
                        />
                        <span
                          className="mastery-seg due"
                          style={{ width: `${masteryPercents.due}%` }}
                        />
                      </div>

                      <div className="mastery-legend">
                        <span className="mastery-stat">
                          <i className="dot mastered" /> 已掌握 <strong>{progress.masteredCount}</strong>
                        </span>
                        <span className="mastery-stat">
                          <i className="dot learning" /> 学习中 <strong>{progress.learningCount}</strong>
                        </span>
                        <span className="mastery-stat">
                          <i className="dot due" /> 待复习 <strong>{progress.dueCount}</strong>
                        </span>
                        <span className="mastery-stat">
                          <i className="dot unseen" /> 未学 <strong>{progress.unseenCount}</strong>
                        </span>
                      </div>

                      <div className="mode-list">
                        {MODE_OPTIONS.map((opt) => (
                          <button
                            key={opt.mode}
                            type="button"
                            className={`mode-option${practiceMode === opt.mode ? ' active' : ''}`}
                            onClick={() => {
                              setPracticeMode(opt.mode);
                              setProgressPopoverOpen(false);
                              requestAnimationFrame(() => inputRef.current?.focus());
                            }}
                          >
                            <span className="mode-option-title">{opt.title}</span>
                            <span className="mode-option-desc">{opt.desc}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="toolbar-group">
          <button
            type="button"
            className={`btn btn-sm${showPhonetic ? '' : ' btn-ghost'}`}
            onClick={onTogglePhonetic}
            title="切换音标 / 读音显示"
          >
            <Type size={13} /> 音标
          </button>
          <button
            type="button"
            className={`btn btn-sm${showTranslation ? '' : ' btn-ghost'}`}
            onClick={onToggleTranslation}
            title="切换释义显示"
          >
            {showTranslation ? <Eye size={13} /> : <EyeOff size={13} />} 释义
          </button>
          <button
            type="button"
            className={`btn btn-sm${confirmWithEnter ? '' : ' btn-ghost'}`}
            onClick={() => {
              onToggleConfirmWithEnter();
              requestAnimationFrame(() => inputRef.current?.focus());
            }}
            title="切换拼完单词后按 Enter 确认切词"
          >
            <CornerDownLeft size={13} /> 回车确认
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={resetRunState}
            title="重新开始本轮 (Tab)"
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Focus Typing Arena */}
      <div
        ref={arenaRef}
        className="typing-arena"
        onClick={focusInput}
        role="application"
        aria-label="打字练习区域"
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
          aria-label="键盘输入捕获框"
        />

        {loading ? (
          <div className="empty-state">加载词库中...</div>
        ) : !currentWord ? (
          <div className="empty-state" style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
            {progress && progress.total === 0 ? (
              <span>当前词库还没有词条，请先前往「词库」添加或导入。</span>
            ) : practiceMode === 'new' ? (
              <>
                <span>本词库所有词条都已学过一轮！</span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setPracticeMode('smart')}
                >
                  切回智能推进
                </button>
              </>
            ) : practiceMode === 'review' ? (
              <>
                <span>当前没有待复习词条，记忆都在稳固期内。</span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setPracticeMode('smart')}
                >
                  切回智能推进
                </button>
              </>
            ) : (
              <span>当前词库还没有词条，请先前往「词库」添加或导入。</span>
            )}
          </div>
        ) : (
          <>
            <div className="live-hud">
              <span className="hud-item">
                进度<strong>{wordIndex + 1} / {words.length}</strong>
              </span>
              {!isMistakesMode && composition.reviewCount > 0 && (
                <span className="hud-item">
                  本轮复习<strong>{composition.reviewCount}</strong>
                </span>
              )}
              <span className="hud-item">
                WPM<strong>{liveStats.wpm}</strong>
              </span>
              <span className="hud-item">
                准确率<strong>{liveStats.accuracy}%</strong>
              </span>
            </div>

            <div className="word-meta-top">
              {!isMistakesMode && currentWord.queueRole === 'review' && (
                <span className="word-role-tag">复习</span>
              )}
              {currentWord.display && currentWord.display !== currentWord.text && (
                <span className="word-display-label">{currentWord.display}</span>
              )}
              {showPhonetic && currentWord.phonetic && (
                <span className="word-phonetic">{currentWord.phonetic}</span>
              )}
            </div>

            <div className={`word-stage${isReadyToConfirm ? ' ready' : ''}`}>{renderWordChars()}</div>

            {confirmWithEnter && (
              <div className="confirm-hint-slot" aria-live="polite">
                <span
                  className={`confirm-hint-pill${
                    isReadyToConfirm ? ' ready' : enterRejectHint ? ' incomplete' : ''
                  }`}
                >
                  <CornerDownLeft size={12} />
                  {isReadyToConfirm
                    ? '按 Enter 确认下一词'
                    : enterRejectHint
                    ? '请先完整拼对当前词'
                    : '拼完按 Enter 确认'}
                </span>
              </div>
            )}

            <div className="word-translation">
              {showTranslation && currentWord.translation ? currentWord.translation : ''}
            </div>

            {upcomingWords.length > 0 && (
              <div className="next-preview" aria-hidden="true">
                {upcomingWords.map((w) => (
                  <span key={w.id}>{w.text}</span>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className="stage-hints">
        <span><span className="kbd">Backspace</span> 回退修改</span>
        <span><span className="kbd">Esc</span> / <span className="kbd">Ctrl+Backspace</span> 清空当前词</span>
        <span><span className="kbd">Tab</span> 重练本轮</span>
        {confirmWithEnter ? (
          <span><span className="kbd">Enter</span> 拼对后确认下一词 · 误触仅柔和标红</span>
        ) : (
          <span>全词拼对自动切换下一词 · 误触仅柔和标红</span>
        )}
      </div>
    </div>
  );
}
