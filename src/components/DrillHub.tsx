import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Plus,
  Search,
  Target,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import type {
  DrillChunkCatalogItem,
  DrillLaunchConfig,
  DrillOverviewResponse,
  DrillPacePreset,
  DrillSessionRecord,
  HeatmapKeyStat,
} from '../types';
import { DrillStage } from './DrillStage';

interface DrillHubProps {
  activeDictLanguage: string;
  pendingLaunch: DrillLaunchConfig | null;
  onConsumePendingLaunch: () => void;
  resetSignal: number;
  pacePreset: DrillPacePreset;
  onPacePresetChange: (preset: DrillPacePreset) => void;
  onNavigateAnalytics: () => void;
  onDataChanged: () => void;
  onFocusChange: (focused: boolean) => void;
}

const KEY_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
];

const LANG_OPTIONS = [
  { value: 'en', label: '英文词根' },
  { value: 'pinyin', label: '中文拼音' },
  { value: 'romaji', label: '日语罗马字' },
];

const PACE_ORDER: DrillPacePreset[] = ['relaxed', 'recommended', 'advanced', 'sprint'];
const PACE_LABELS: Record<DrillPacePreset, string> = {
  relaxed: '宽松',
  recommended: '推荐',
  advanced: '进阶',
  sprint: '极速',
};

function isAlphaKey(ch: string) {
  return ch.length === 1 && ch >= 'a' && ch <= 'z';
}

function normalizeLang(lang: string): string {
  const lower = (lang || '').toLowerCase();
  return ['en', 'pinyin', 'romaji'].includes(lower) ? lower : 'en';
}

export function DrillHub({
  activeDictLanguage,
  pendingLaunch,
  onConsumePendingLaunch,
  resetSignal,
  pacePreset,
  onPacePresetChange,
  onNavigateAnalytics,
  onDataChanged,
  onFocusChange,
}: DrillHubProps) {
  const [selectedLang, setSelectedLang] = useState<string>(() => normalizeLang(activeDictLanguage));
  const [overview, setOverview] = useState<DrillOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [activeConfig, setActiveConfig] = useState<DrillLaunchConfig | null>(null);

  // Hot chunk catalog manager state
  const [catalogOpen, setCatalogOpen] = useState<boolean>(false);
  const [catalogChunks, setCatalogChunks] = useState<DrillChunkCatalogItem[]>([]);
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [newChunkText, setNewChunkText] = useState<string>('');
  const [chunkFeedback, setChunkFeedback] = useState<{ kind: 'ok' | 'err'; message: string } | null>(null);
  const [submittingChunk, setSubmittingChunk] = useState<boolean>(false);

  const refreshOverview = useCallback(async (lang: string, preset: DrillPacePreset) => {
    setLoading(true);
    try {
      const res = await api.getDrillOverview(lang, preset);
      setOverview(res);
    } catch (err) {
      console.error('加载特训工作台失败:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshCatalog = useCallback(async (lang: string) => {
    try {
      const res = await api.getDrillChunks(lang);
      setCatalogChunks(res.chunks);
    } catch (err) {
      console.error('加载词根库失败:', err);
    }
  }, []);

  useEffect(() => {
    void refreshOverview(selectedLang, pacePreset);
    if (catalogOpen) {
      void refreshCatalog(selectedLang);
    }
  }, [selectedLang, pacePreset, catalogOpen, refreshOverview, refreshCatalog]);

  // Accept incoming launch intent from AnalyticsView
  useEffect(() => {
    if (!pendingLaunch) return;
    setSelectedLang(normalizeLang(pendingLaunch.language));
    setActiveConfig(pendingLaunch);
    onConsumePendingLaunch();
  }, [pendingLaunch, onConsumePendingLaunch]);

  // Return to lobby when user clicks the top-level 连击特训 tab again while inside an active drill
  useEffect(() => {
    if (resetSignal === 0) return;
    setActiveConfig(null);
    onFocusChange(false);
    void refreshOverview(selectedLang, pacePreset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  const keyMap = useMemo(() => {
    const map = new Map<string, HeatmapKeyStat>();
    for (const k of overview?.heatmap?.keys || []) {
      map.set(k.key.toLowerCase(), k);
    }
    return map;
  }, [overview]);

  const toggleKey = (ch: string) => {
    if (!isAlphaKey(ch)) return;
    setSelectedKeys((prev) =>
      prev.includes(ch) ? prev.filter((k) => k !== ch) : [...prev, ch]
    );
  };

  const handleLanguageSwitch = (lang: string) => {
    setSelectedLang(lang);
    setSelectedKeys([]);
    setChunkFeedback(null);
  };

  const launchDrill = (keys: string[], manualSelection = false) => {
    const clean = Array.from(new Set(keys.map((k) => k.toLowerCase()).filter(isAlphaKey)));
    if (clean.length === 0) return;
    setActiveConfig({
      targetKeys: clean,
      language: selectedLang,
      manualSelection,
    });
  };

  const handleAddChunk = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = newChunkText.trim().toLowerCase();
    if (!/^[a-z]{3,5}$/.test(text)) {
      setChunkFeedback({ kind: 'err', message: '请输入 3 到 5 位纯小写英文字母（如 tion / zhang / kaku）' });
      return;
    }
    setSubmittingChunk(true);
    setChunkFeedback(null);
    try {
      await api.addDrillChunk({ language: selectedLang, text });
      setNewChunkText('');
      setChunkFeedback({ kind: 'ok', message: `已添加自定义词根「${text}」，下一轮特训立即生效` });
      await Promise.all([refreshCatalog(selectedLang), refreshOverview(selectedLang, pacePreset)]);
    } catch (err) {
      setChunkFeedback({ kind: 'err', message: (err as Error).message || '添加失败' });
    } finally {
      setSubmittingChunk(false);
    }
  };

  const handleDeleteChunk = async (chunk: DrillChunkCatalogItem) => {
    try {
      await api.deleteDrillChunk(chunk.id);
      setChunkFeedback({
        kind: 'ok',
        message:
          chunk.origin === 'custom'
            ? `已删除自定义词根「${chunk.text}」`
            : `已停用内置词根「${chunk.text}」`,
      });
      await Promise.all([refreshCatalog(selectedLang), refreshOverview(selectedLang, pacePreset)]);
    } catch (err) {
      setChunkFeedback({ kind: 'err', message: (err as Error).message || '操作失败' });
    }
  };

  const filteredCustom = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return catalogChunks.filter(
      (c) => c.origin === 'custom' && (!q || c.text.includes(q))
    );
  }, [catalogChunks, catalogSearch]);

  const filteredCurated = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return catalogChunks.filter(
      (c) => c.origin === 'curated' && (!q || c.text.includes(q))
    );
  }, [catalogChunks, catalogSearch]);

  const getKeyClass = (ch: string): string => {
    const parts = ['kb-key', 'selectable'];
    if (selectedKeys.includes(ch)) parts.push('selected');
    const stat = keyMap.get(ch);
    if (stat) {
      if (stat.bucket === 'not_applicable') parts.push('kb-key-na');
      else if (stat.bucket === 'blind_spot') parts.push('kb-key-blind');
      else if (stat.bucket === 'low_sample_error') parts.push('kb-key-low-sample');
    }
    return parts.join(' ');
  };

  const getKeyStyle = (ch: string): React.CSSProperties => {
    const stat = keyMap.get(ch);
    if (!stat || stat.bucket === 'not_applicable' || stat.bucket === 'blind_spot') return {};
    if (stat.bucket === 'low_sample_error') {
      return {
        background: 'color-mix(in srgb, var(--warn) 16%, var(--bg-subtle))',
        borderColor: 'color-mix(in srgb, var(--warn) 55%, var(--border))',
      };
    }
    if (stat.bucket === 'steady') {
      return {
        background: 'color-mix(in srgb, var(--correct) 16%, var(--bg-subtle))',
        borderColor: 'color-mix(in srgb, var(--correct) 40%, var(--border))',
      };
    }
    const intensity = Math.min(1, Math.max(0.2, stat.riskScore / 100));
    return {
      background: `color-mix(in srgb, var(--error) ${Math.round(22 + intensity * 56)}%, var(--bg-subtle))`,
      borderColor: `color-mix(in srgb, var(--error) ${Math.round(45 + intensity * 52)}%, var(--border))`,
    };
  };

  // Active Focus Drill Stage
  if (activeConfig) {
    return (
      <DrillStage
        config={activeConfig}
        pacePreset={pacePreset}
        onPacePresetChange={onPacePresetChange}
        onExitToHub={() => {
          setActiveConfig(null);
          onFocusChange(false);
          void refreshOverview(selectedLang, pacePreset);
        }}
        onBackToAnalytics={onNavigateAnalytics}
        onDataChanged={() => {
          onDataChanged();
          void refreshOverview(selectedLang, pacePreset);
        }}
        onFocusChange={onFocusChange}
      />
    );
  }

  const recommended = overview?.heatmap?.recommendedTargets || [];
  const blindSpots = overview?.heatmap?.buckets?.blindSpot || [];
  const presets = overview?.pacePresets || {
    relaxed: 460,
    recommended: 350,
    advanced: 260,
    sprint: 200,
  };
  const recentDrills: DrillSessionRecord[] = overview?.recentDrills || [];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">直觉连击特训</h1>
          <p className="page-subtitle">
            独立的肌肉记忆训练室：专注词根与音节连打、零退格纠偏与块内节奏限制，严格隔离不计入主热区与错词本，并记录带时间戳的连击样本。
          </p>
        </div>

        <div className="size-switcher" role="group" aria-label="切换特训语言">
          {LANG_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`size-btn${selectedLang === opt.value ? ' active' : ''}`}
              onClick={() => handleLanguageSwitch(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Launch & Interactive Keyboard Card */}
      <div className="card">
        <div className="drill-hub-header-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="drill-launch-label">节奏档位</span>
            <div className="size-switcher" title="块内相邻按键时间上限（根据历史 WPM 自适应）">
              {PACE_ORDER.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`size-btn${pacePreset === p ? ' active' : ''}`}
                  onClick={() => onPacePresetChange(p)}
                >
                  {PACE_LABELS[p]} {presets[p]}ms
                </button>
              ))}
            </div>
          </div>

          <div className="drill-meta-strip">
            <span>词根库 <strong>{overview?.chunkStats.total ?? 0}</strong> 块</span>
            <span>特训 <strong>{overview?.sessionCount ?? 0}</strong> 场</span>
            <span>样本 <strong>{overview?.telemetryCount ?? 0}</strong> 条</span>
            {(overview?.reviewSummary?.dueCount ?? 0) > 0 && (
              <span
                className="drill-pill review"
                style={{ padding: '2px 8px', fontSize: 11.5 }}
                title={(overview?.reviewSummary?.topCandidates || [])
                  .map((c) => `${c.text}（${c.reviewReasons.join('·')}）`)
                  .join(' / ')}
              >
                智能混排含复习 <strong>{overview?.reviewSummary?.dueCount}</strong> 块
              </span>
            )}
          </div>
        </div>

        <div className="keyboard-wrap" style={{ paddingBottom: 12 }}>
          {KEY_ROWS.map((row, rIdx) => (
            <div
              key={rIdx}
              className="kb-row"
              style={{ marginLeft: rIdx === 1 ? 18 : rIdx === 2 ? 36 : 0 }}
            >
              {row.map((ch) => {
                const stat = keyMap.get(ch);
                const isSelected = selectedKeys.includes(ch);
                const sub = !stat || stat.bucket === 'not_applicable'
                  ? '—'
                  : stat.bucket === 'blind_spot'
                  ? stat.total > 0
                    ? `${stat.total}次`
                    : '未测'
                  : stat.bucket === 'low_sample_error'
                  ? `${stat.errors}/${stat.total}`
                  : `${stat.errorRate}%`;
                return (
                  <button
                    key={ch}
                    type="button"
                    className={getKeyClass(ch)}
                    style={getKeyStyle(ch)}
                    onClick={() => toggleKey(ch)}
                    aria-pressed={isSelected}
                    title={`点击${isSelected ? '取消' : ''}勾选 ${ch.toUpperCase()}`}
                  >
                    {isSelected && <span className="kb-selected-dot" />}
                    <span>{ch.toUpperCase()}</span>
                    <span className="kb-key-sub">{sub}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="drill-launch-bar" style={{ marginTop: 8 }}>
          <div className="drill-launch-info">
            <span className="drill-launch-label">
              {selectedKeys.length > 0 ? '已选目标键' : '推荐薄弱键'}
            </span>
            <span className="lang-pill" data-lang={selectedLang}>
              {selectedLang}
            </span>
            <div className="drill-key-chips">
              {(selectedKeys.length > 0 ? selectedKeys : recommended).map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`mini-key-chip${selectedKeys.includes(k) ? ' active' : ''}`}
                  onClick={() => toggleKey(k)}
                >
                  {k.toUpperCase()}
                  {selectedKeys.includes(k) && <X size={10} />}
                </button>
              ))}
              {selectedKeys.length === 0 && recommended.length === 0 && (
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {loading ? '诊断加载中...' : '请直接点击上方键帽选择目标键'}
                </span>
              )}
            </div>
          </div>

          <div className="drill-launch-actions">
            {selectedKeys.length > 0 ? (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setSelectedKeys([])}
                >
                  清空选择
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => launchDrill(selectedKeys, true)}
                >
                  <Zap size={14} /> 开始特训已选 {selectedKeys.length} 键
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={blindSpots.length === 0}
                  onClick={() => launchDrill(blindSpots.slice(0, 5).map((k) => k.key), true)}
                >
                  <Target size={13} /> 热身盲区键
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={recommended.length === 0}
                  onClick={() => launchDrill(recommended, false)}
                >
                  <Zap size={14} /> 一键智能特训
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Hot-updatable Chunk Catalog Manager */}
      <div className="card drill-chunk-manager" style={{ marginTop: 18 }}>
        <button
          type="button"
          className="drill-catalog-toggle"
          onClick={() => setCatalogOpen((o) => !o)}
          aria-expanded={catalogOpen}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600, fontSize: 14.5 }}>词根库热管理</span>
            <span className="status-pill">
              精选 {overview?.chunkStats.curated ?? 0} 块 · 自定义 {overview?.chunkStats.custom ?? 0} 块
            </span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              新增/停用后无需重启，下一轮特训立即生效
            </span>
          </div>
          {catalogOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {catalogOpen && (
          <div className="drill-catalog-body">
            <div className="drill-catalog-controls">
              <form className="drill-add-chunk-form" onSubmit={(e) => void handleAddChunk(e)}>
                <input
                  className="input mono"
                  style={{ width: 170 }}
                  maxLength={5}
                  value={newChunkText}
                  onChange={(e) => setNewChunkText(e.target.value)}
                  placeholder="3-5 位小写词根"
                  aria-label="自定义词根"
                />
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={submittingChunk || !newChunkText.trim()}
                >
                  <Plus size={13} /> 添加到 {selectedLang}
                </button>
              </form>

              <div className="drill-search-wrap">
                <Search size={13} color="var(--text-muted)" />
                <input
                  className="input mono"
                  style={{ paddingLeft: 28, width: 190 }}
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="筛选已有词根..."
                  aria-label="筛选词根"
                />
              </div>
            </div>

            {chunkFeedback && (
              <div
                className={`banner ${chunkFeedback.kind === 'ok' ? 'banner-ok' : 'banner-error'}`}
                style={{ padding: '8px 12px' }}
              >
                {chunkFeedback.message}
              </div>
            )}

            <div>
              <div className="stat-label" style={{ marginBottom: 6 }}>
                自定义词根（{filteredCustom.length}）
              </div>
              {filteredCustom.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  暂无自定义词根，可在上方添加你想反复连打的 3–5 字母组合。
                </div>
              ) : (
                <div className="chunk-tag-grid">
                  {filteredCustom.map((c) => (
                    <span key={c.id} className="chunk-tag custom">
                      <span className="mono">{c.text}</span>
                      <button
                        type="button"
                        className="chunk-tag-remove"
                        onClick={() => void handleDeleteChunk(c)}
                        title={`删除 ${c.text}`}
                        aria-label={`删除 ${c.text}`}
                      >
                        <Trash2 size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="stat-label" style={{ marginBottom: 6 }}>
                精选内置词根（显示 {Math.min(60, filteredCurated.length)} / {filteredCurated.length}）
              </div>
              <div className="chunk-tag-grid">
                {filteredCurated.slice(0, 60).map((c) => (
                  <span key={c.id} className="chunk-tag">
                    <span className="mono">{c.text}</span>
                    <button
                      type="button"
                      className="chunk-tag-remove"
                      onClick={() => void handleDeleteChunk(c)}
                      title={`停用 ${c.text}`}
                      aria-label={`停用 ${c.text}`}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Recent Drills Table */}
      <div className="card" style={{ marginTop: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>最近连击特训记录</h3>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={onNavigateAnalytics}
          >
            查看键位热区诊断 →
          </button>
        </div>
        {recentDrills.length === 0 ? (
          <div className="empty-state" style={{ padding: '24px 16px' }}>
            还没有连击特训记录。点击上方「一键特训 Top 薄弱键」即可开始培养词根肌肉记忆。
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>目标键</th>
                <th>语言</th>
                <th>节奏上限</th>
                <th>错误率变化</th>
                <th>平均连击</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {recentDrills.map((d, idx) => {
                const improved = d.finalErrorRate < d.initialErrorRate;
                return (
                  <tr key={d.id ?? idx}>
                    <td>
                      <div className="drill-key-chips">
                        {d.targetKeys.map((k) => (
                          <span key={k} className="mini-key-chip static">{k.toUpperCase()}</span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <span className="lang-pill" data-lang={d.language}>{d.language}</span>
                    </td>
                    <td className="mono">
                      {PACE_LABELS[d.pacePreset] || d.pacePreset} · {d.intervalLimitMs}ms
                    </td>
                    <td className="mono">
                      <span>{d.initialErrorRate}% → {d.finalErrorRate}%</span>
                      {improved && (
                        <span className="delta-badge">
                          -{(d.initialErrorRate - d.finalErrorRate).toFixed(1)}%
                        </span>
                      )}
                    </td>
                    <td className="mono" style={{ color: 'var(--accent)' }}>{d.avgIkiMs}ms</td>
                    <td>
                      <span className={`status-pill${d.graduated ? ' done' : ''}`}>
                        {d.graduated ? '已达标' : '提前结束'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
