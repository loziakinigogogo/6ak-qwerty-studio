import { useEffect, useMemo, useState } from 'react';
import { Flame, Sparkles, Target, X, Zap } from 'lucide-react';
import { api } from '../api';
import type {
  DictionaryItem,
  DrillLaunchConfig,
  DrillSessionRecord,
  HeatmapKeyStat,
  HeatmapResponse,
  OverviewStats,
} from '../types';

interface AnalyticsViewProps {
  dictionaries: DictionaryItem[];
  activeDictLanguage: string;
  onStartDrill: (config: DrillLaunchConfig) => void;
  onOpenDrillHub?: () => void;
}

const KEY_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
  [' '],
];

const BUCKET_LABELS: Record<HeatmapKeyStat['bucket'], string> = {
  priority: '高频高错 · 优先特训',
  low_sample_error: '低频高错 · 样本偏少',
  steady: '高频稳健 · 已熟练',
  blind_spot: '盲区键 · 样本不足',
  not_applicable: '当前语言不常用',
};

const PACE_LABELS: Record<DrillSessionRecord['pacePreset'], string> = {
  relaxed: '宽松',
  recommended: '推荐',
  advanced: '进阶',
  sprint: '极速',
};

function isAlphaKey(ch: string) {
  return ch.length === 1 && ch >= 'a' && ch <= 'z';
}

export function AnalyticsView({
  dictionaries,
  activeDictLanguage,
  onStartDrill,
  onOpenDrillHub,
}: AnalyticsViewProps) {
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [heatmap, setHeatmap] = useState<HeatmapResponse | null>(null);
  const [recentDrills, setRecentDrills] = useState<DrillSessionRecord[]>([]);
  const [filterMode, setFilterMode] = useState<'all' | 'lang' | 'dict'>('all');
  const [selectedLang, setSelectedLang] = useState<string>('');
  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const [metric, setMetric] = useState<'diagnosis' | 'errorRate' | 'frequency'>('diagnosis');
  const [hoveredKey, setHoveredKey] = useState<HeatmapKeyStat | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  useEffect(() => {
    void api.getOverview().then(setOverview).catch(console.error);
    void api.getDrillSessions(10).then((res) => setRecentDrills(res.drillSessions)).catch(console.error);
  }, []);

  useEffect(() => {
    const params =
      filterMode === 'lang' && selectedLang
        ? { language: selectedLang }
        : filterMode === 'dict' && selectedSlug
        ? { dictionarySlug: selectedSlug }
        : undefined;
    void api.getHeatmap(params).then(setHeatmap).catch(console.error);
  }, [filterMode, selectedLang, selectedSlug]);

  const keyMap = useMemo(() => {
    const map = new Map<string, HeatmapKeyStat>();
    for (const k of heatmap?.keys || []) {
      map.set(k.key.toLowerCase(), k);
    }
    return map;
  }, [heatmap]);

  const maxFrequency = useMemo(() => {
    let max = 0;
    for (const k of heatmap?.keys || []) {
      if (k.total > max) max = k.total;
    }
    return Math.max(1, max);
  }, [heatmap]);

  const resolvedDrillLanguage = useMemo(() => {
    if (filterMode === 'lang' && selectedLang) return selectedLang;
    if (filterMode === 'dict' && selectedSlug) {
      const found = dictionaries.find((d) => d.slug === selectedSlug);
      if (found) return found.language;
    }
    return activeDictLanguage || 'en';
  }, [filterMode, selectedLang, selectedSlug, dictionaries, activeDictLanguage]);

  const resolvedDictSlug = filterMode === 'dict' && selectedSlug ? selectedSlug : undefined;

  const toggleKeySelection = (keyChar: string) => {
    if (!isAlphaKey(keyChar)) return;
    setSelectedKeys((prev) =>
      prev.includes(keyChar) ? prev.filter((k) => k !== keyChar) : [...prev, keyChar]
    );
  };

  const launchDrillWithKeys = (keys: string[], manualSelection = false) => {
    const clean = Array.from(new Set(keys.map((k) => k.toLowerCase()).filter(isAlphaKey)));
    if (clean.length === 0) return;
    onStartDrill({
      targetKeys: clean,
      language: resolvedDrillLanguage,
      dictionarySlug: resolvedDictSlug,
      manualSelection,
    });
  };

  const getKeyClassName = (keyChar: string): string => {
    const parts = ['kb-key'];
    if (keyChar === ' ') parts.push('wide');
    if (isAlphaKey(keyChar)) parts.push('selectable');
    if (selectedKeys.includes(keyChar)) parts.push('selected');

    if (metric === 'diagnosis' && isAlphaKey(keyChar)) {
      const stat = keyMap.get(keyChar);
      if (stat) {
        if (stat.bucket === 'not_applicable') parts.push('kb-key-na');
        else if (stat.bucket === 'blind_spot') parts.push('kb-key-blind');
        else if (stat.bucket === 'low_sample_error') parts.push('kb-key-low-sample');
      }
    }
    return parts.join(' ');
  };

  const getKeyStyle = (keyChar: string): React.CSSProperties => {
    const stat = keyMap.get(keyChar);
    if (!stat) return {};

    if (metric === 'diagnosis') {
      if (stat.bucket === 'not_applicable' || stat.bucket === 'blind_spot') {
        return {};
      }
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
      // priority: scale intensity by riskScore
      const intensity = Math.min(1, Math.max(0.2, stat.riskScore / 100));
      return {
        background: `color-mix(in srgb, var(--error) ${Math.round(22 + intensity * 56)}%, var(--bg-subtle))`,
        borderColor: `color-mix(in srgb, var(--error) ${Math.round(45 + intensity * 52)}%, var(--border))`,
      };
    }

    if (stat.total === 0) return {};

    if (metric === 'errorRate') {
      if (stat.errors === 0) {
        return {
          background: 'color-mix(in srgb, var(--correct) 14%, var(--bg-subtle))',
          borderColor: 'color-mix(in srgb, var(--correct) 35%, var(--border))',
        };
      }
      const intensity = Math.min(1, stat.errorRate / 25);
      return {
        background: `color-mix(in srgb, var(--error) ${Math.round(18 + intensity * 56)}%, var(--bg-subtle))`,
        borderColor: `color-mix(in srgb, var(--error) ${Math.round(35 + intensity * 60)}%, var(--border))`,
      };
    }

    const intensity = Math.min(1, stat.total / maxFrequency);
    return {
      background: `color-mix(in srgb, var(--accent) ${Math.round(14 + intensity * 62)}%, var(--bg-subtle))`,
      borderColor: `color-mix(in srgb, var(--accent) ${Math.round(28 + intensity * 65)}%, var(--border))`,
    };
  };

  const renderKeySubLabel = (keyChar: string, stat?: HeatmapKeyStat): string | null => {
    if (metric === 'diagnosis' && isAlphaKey(keyChar)) {
      if (!stat || stat.bucket === 'not_applicable') return '—';
      if (stat.bucket === 'blind_spot') return stat.total > 0 ? `${stat.total}次` : '未测';
      if (stat.bucket === 'low_sample_error') return `${stat.errors}/${stat.total}`;
      return `${stat.errorRate}%`;
    }
    if (!stat || stat.total === 0) return null;
    return metric === 'errorRate' ? `${stat.errorRate}%` : String(stat.total);
  };

  const totalMinutes = overview ? Math.round((overview.summary.totalDurationMs / 60000) * 10) / 10 : 0;
  const recommendedTargets = heatmap?.recommendedTargets || [];
  const blindSpotKeys = heatmap?.buckets?.blindSpot || [];
  const minSamples = heatmap?.meta?.minConfidentSamples ?? 15;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">打字习惯与键位热区</h1>
          <p className="page-subtitle">
            结合「错误率 × 样本置信度与频率」识别真实薄弱键，点击键帽可直接发起不计入主统计的连击特训。
          </p>
        </div>
      </div>

      {/* Overview cards */}
      <div className="stats-grid">
        <div className="card">
          <div className="stat-label">完成章节 / 练习次数</div>
          <div className="stat-value">{overview?.summary.sessionCount ?? 0}</div>
        </div>
        <div className="card">
          <div className="stat-label">平均速度 / 最佳 WPM</div>
          <div className="stat-value" style={{ color: 'var(--accent)' }}>
            {overview?.summary.avgWpm ?? 0}
            <span style={{ fontSize: 15, color: 'var(--text-muted)', marginLeft: 6 }}>
              / {overview?.summary.bestWpm ?? 0}
            </span>
          </div>
        </div>
        <div className="card">
          <div className="stat-label">平均准确率</div>
          <div className="stat-value" style={{ color: 'var(--correct)' }}>
            {overview?.summary.avgAccuracy ?? 0}%
          </div>
        </div>
        <div className="card">
          <div className="stat-label">累计时长（分钟）</div>
          <div className="stat-value">{totalMinutes}</div>
        </div>
      </div>

      {/* Heatmap card */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="toolbar-select"
              value={filterMode}
              onChange={(e) => {
                const mode = e.target.value as 'all' | 'lang' | 'dict';
                setFilterMode(mode);
                if (mode === 'lang' && !selectedLang && heatmap?.languages?.[0]) {
                  setSelectedLang(heatmap.languages[0]);
                }
                if (mode === 'dict' && !selectedSlug && dictionaries[0]) {
                  setSelectedSlug(dictionaries[0].slug);
                }
              }}
            >
              <option value="all">全部词库</option>
              <option value="lang">按语言类型筛选</option>
              <option value="dict">按单个词库筛选</option>
            </select>

            {filterMode === 'lang' && (
              <select
                className="toolbar-select"
                value={selectedLang}
                onChange={(e) => setSelectedLang(e.target.value)}
              >
                {(heatmap?.languages || []).map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            )}

            {filterMode === 'dict' && (
              <select
                className="toolbar-select"
                value={selectedSlug}
                onChange={(e) => setSelectedSlug(e.target.value)}
              >
                {dictionaries.map((d) => (
                  <option key={d.slug} value={d.slug}>
                    {d.name} ({d.language})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="size-switcher">
            <button
              type="button"
              className={`size-btn${metric === 'diagnosis' ? ' active' : ''}`}
              onClick={() => setMetric('diagnosis')}
            >
              综合诊断
            </button>
            <button
              type="button"
              className={`size-btn${metric === 'errorRate' ? ' active' : ''}`}
              onClick={() => setMetric('errorRate')}
            >
              错误率热区
            </button>
            <button
              type="button"
              className={`size-btn${metric === 'frequency' ? ' active' : ''}`}
              onClick={() => setMetric('frequency')}
            >
              敲击频率热区
            </button>
          </div>
        </div>

        <div className="keyboard-wrap">
          {KEY_ROWS.map((row, rIdx) => (
            <div key={rIdx} className="kb-row" style={{ marginLeft: rIdx === 1 ? 18 : rIdx === 2 ? 36 : 0 }}>
              {row.map((keyChar) => {
                const stat = keyMap.get(keyChar);
                const label = keyChar === ' ' ? 'SPACE' : keyChar.toUpperCase();
                const sub = renderKeySubLabel(keyChar, stat);
                const isSelected = selectedKeys.includes(keyChar);
                return (
                  <button
                    key={keyChar}
                    type="button"
                    className={getKeyClassName(keyChar)}
                    style={getKeyStyle(keyChar)}
                    onClick={() => toggleKeySelection(keyChar)}
                    onMouseEnter={() =>
                      setHoveredKey(
                        stat || {
                          key: keyChar,
                          total: 0,
                          errors: 0,
                          errorRate: 0,
                          smoothedErrorRate: 0,
                          confidence: 0,
                          riskScore: 0,
                          bucket: 'blind_spot',
                          corpusCount: 0,
                          inAlphabet: true,
                        }
                      )
                    }
                    onMouseLeave={() => setHoveredKey(null)}
                    aria-pressed={isAlphaKey(keyChar) ? isSelected : undefined}
                    title={isAlphaKey(keyChar) ? `点击${isSelected ? '取消' : ''}勾选 ${label} 参与特训` : '空格键'}
                  >
                    {isSelected && <span className="kb-selected-dot" />}
                    <span>{label}</span>
                    {sub !== null && <span className="kb-key-sub">{sub}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Legend */}
        {metric === 'diagnosis' && (
          <div className="diagnosis-legend">
            <span className="legend-item">
              <span className="legend-swatch swatch-priority" /> 高频高错（≥{minSamples}击）
            </span>
            <span className="legend-item">
              <span className="legend-swatch swatch-low-sample" /> 低频偶错（&lt;{minSamples}击，虚线）
            </span>
            <span className="legend-item">
              <span className="legend-swatch swatch-steady" /> 高频稳健
            </span>
            <span className="legend-item">
              <span className="legend-swatch swatch-blind" /> 盲区 / 样本不足（虚线）
            </span>
            <span className="legend-hint">点击任意字母键可自由勾选特训目标</span>
          </div>
        )}

        <div style={{ textAlign: 'center', fontSize: 12.5, color: 'var(--text-secondary)', minHeight: 22, marginTop: 6 }}>
          {hoveredKey ? (
            <>
              键位{' '}
              <span className="mono" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                {hoveredKey.key === ' ' ? 'SPACE' : hoveredKey.key.toUpperCase()}
              </span>
              ：敲击 <strong>{hoveredKey.total}</strong> 次 · 误触 <strong>{hoveredKey.errors}</strong> 次 · 错误率{' '}
              <strong>{hoveredKey.errorRate}%</strong>
              {hoveredKey.total > 0 && isAlphaKey(hoveredKey.key) && (
                <>
                  {' '}· 平滑风险率 <strong>{hoveredKey.smoothedErrorRate}%</strong>
                </>
              )}
              {isAlphaKey(hoveredKey.key) && (
                <>
                  {' '}· 当前词库含 <strong>{hoveredKey.corpusCount}</strong> 次 ·{' '}
                  <span style={{ color: 'var(--accent)' }}>{BUCKET_LABELS[hoveredKey.bucket]}</span>
                </>
              )}
            </>
          ) : (heatmap?.keys.some((k) => k.total > 0) ? (
            '将鼠标悬停在按键上查看样本置信度与诊断详情，点击键帽可手动选键发起连击特训。'
          ) : (
            '完成一章练习后，这里将自动呈现你的键位诊断热区。'
          ))}
        </div>

        {/* Drill launch action bar */}
        <div className="drill-launch-bar">
          <div className="drill-launch-info">
            <span className="drill-launch-label">
              {selectedKeys.length > 0 ? '已选特训目标键' : '推荐优先特训'}
            </span>
            <span className="lang-pill" data-lang={resolvedDrillLanguage}>
              {resolvedDrillLanguage}
            </span>
            <div className="drill-key-chips">
              {(selectedKeys.length > 0 ? selectedKeys : recommendedTargets).map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`mini-key-chip${selectedKeys.includes(k) ? ' active' : ''}`}
                  onClick={() => toggleKeySelection(k)}
                  title={selectedKeys.includes(k) ? '点击移除' : '点击勾选'}
                >
                  {k.toUpperCase()}
                  {selectedKeys.includes(k) && <X size={10} />}
                </button>
              ))}
              {selectedKeys.length === 0 && recommendedTargets.length === 0 && (
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>暂无推荐键，可直接点击上方键帽</span>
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
                  清空勾选
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => launchDrillWithKeys(selectedKeys, true)}
                >
                  <Zap size={14} /> 特训已选 {selectedKeys.length} 键
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={blindSpotKeys.length === 0}
                  onClick={() => launchDrillWithKeys(blindSpotKeys.slice(0, 5).map((k) => k.key))}
                >
                  <Target size={13} /> 热身盲区键
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={recommendedTargets.length === 0}
                  onClick={() => launchDrillWithKeys(recommendedTargets)}
                >
                  <Zap size={14} /> 一键特训 Top 薄弱键
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 4-bucket diagnosis */}
      {heatmap?.buckets && (
        <div className="diagnosis-grid">
          <div className="card diagnosis-card">
            <div className="diagnosis-card-head">
              <div>
                <div className="diagnosis-title">
                  <Flame size={14} color="var(--error)" /> 高频高错 · 优先特训
                </div>
                <div className="diagnosis-desc">样本 ≥{minSamples} 击且错误率偏高</div>
              </div>
              {heatmap.buckets.priority.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => launchDrillWithKeys(heatmap.buckets.priority.slice(0, 5).map((k) => k.key))}
                >
                  练这组
                </button>
              )}
            </div>
            <div className="diagnosis-chips">
              {heatmap.buckets.priority.length === 0 ? (
                <span className="diagnosis-empty">暂无高频高错键</span>
              ) : (
                heatmap.buckets.priority.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    className={`diag-chip chip-priority${selectedKeys.includes(s.key) ? ' selected' : ''}`}
                    onClick={() => toggleKeySelection(s.key)}
                  >
                    <span className="diag-chip-key">{s.key.toUpperCase()}</span>
                    <span className="diag-chip-meta">{s.errorRate}% · {s.total}击</span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="card diagnosis-card">
            <div className="diagnosis-card-head">
              <div>
                <div className="diagnosis-title">
                  <Sparkles size={14} color="var(--warn)" /> 低频高错 · 样本偏少
                </div>
                <div className="diagnosis-desc">&lt;{minSamples} 击偶错，避免假红误判</div>
              </div>
              {heatmap.buckets.lowSampleError.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => launchDrillWithKeys(heatmap.buckets.lowSampleError.slice(0, 5).map((k) => k.key))}
                >
                  补测这组
                </button>
              )}
            </div>
            <div className="diagnosis-chips">
              {heatmap.buckets.lowSampleError.length === 0 ? (
                <span className="diagnosis-empty">暂无低频偶错键</span>
              ) : (
                heatmap.buckets.lowSampleError.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    className={`diag-chip chip-low-sample${selectedKeys.includes(s.key) ? ' selected' : ''}`}
                    onClick={() => toggleKeySelection(s.key)}
                  >
                    <span className="diag-chip-key">{s.key.toUpperCase()}</span>
                    <span className="diag-chip-meta">{s.errors}/{s.total}错</span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="card diagnosis-card">
            <div className="diagnosis-card-head">
              <div>
                <div className="diagnosis-title">
                  <span className="legend-swatch swatch-steady" /> 高频稳健 · 已熟练
                </div>
                <div className="diagnosis-desc">样本充足且准确率稳定</div>
              </div>
            </div>
            <div className="diagnosis-chips">
              {heatmap.buckets.steady.length === 0 ? (
                <span className="diagnosis-empty">多练习几轮后将呈现稳健键位</span>
              ) : (
                heatmap.buckets.steady.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    className={`diag-chip chip-steady${selectedKeys.includes(s.key) ? ' selected' : ''}`}
                    onClick={() => toggleKeySelection(s.key)}
                  >
                    <span className="diag-chip-key">{s.key.toUpperCase()}</span>
                    <span className="diag-chip-meta">{s.errorRate}% · {s.total}击</span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="card diagnosis-card">
            <div className="diagnosis-card-head">
              <div>
                <div className="diagnosis-title">
                  <Target size={14} color="var(--text-secondary)" /> 盲区键 · 样本不足
                </div>
                <div className="diagnosis-desc">未敲击或命中极少（无错不等于熟练）</div>
              </div>
              {heatmap.buckets.blindSpot.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => launchDrillWithKeys(heatmap.buckets.blindSpot.slice(0, 5).map((k) => k.key))}
                >
                  热身这组
                </button>
              )}
            </div>
            <div className="diagnosis-chips">
              {heatmap.buckets.blindSpot.length === 0 ? (
                <span className="diagnosis-empty">所有有效字母均已覆盖充足样本</span>
              ) : (
                heatmap.buckets.blindSpot.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    className={`diag-chip chip-blind${selectedKeys.includes(s.key) ? ' selected' : ''}`}
                    onClick={() => toggleKeySelection(s.key)}
                  >
                    <span className="diag-chip-key">{s.key.toUpperCase()}</span>
                    <span className="diag-chip-meta">
                      {s.total}击{s.corpusCount < 10 ? ' · 词库少' : ''}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <div className="analytics-split">
        {/* Top confusion pairs */}
        <div className="card">
          <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>高频误按键组合（预期 → 实按）</h3>
          {!heatmap || heatmap.confusionPairs.length === 0 ? (
            <div className="empty-state">暂无错键组合记录</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>预期键</th>
                  <th>误按键</th>
                  <th>次数</th>
                </tr>
              </thead>
              <tbody>
                {heatmap.confusionPairs.map((p, idx) => (
                  <tr key={idx}>
                    <td className="mono" style={{ color: 'var(--accent)', fontWeight: 600 }}>
                      {p.expected === ' ' ? 'SPACE' : p.expected.toUpperCase()}
                    </td>
                    <td className="mono" style={{ color: 'var(--error)', fontWeight: 600 }}>
                      {p.actual === ' ' ? 'SPACE' : p.actual.toUpperCase()}
                    </td>
                    <td className="mono">{p.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Recent sessions */}
        <div className="card">
          <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>最近练习记录</h3>
          {!overview || overview.recentSessions.length === 0 ? (
            <div className="empty-state">还没有完成的练习记录</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>词库</th>
                  <th>模式</th>
                  <th>WPM</th>
                  <th>准确率</th>
                </tr>
              </thead>
              <tbody>
                {overview.recentSessions.slice(0, 12).map((s) => {
                  const modeLabel =
                    s.mode === 'mistakes'
                      ? '错词专项'
                      : s.mode === 'smart'
                      ? `智能 · ${s.chapterSize}词`
                      : s.mode === 'new'
                      ? `新词 · ${s.chapterSize}词`
                      : s.mode === 'review'
                      ? `复习 · ${s.chapterSize}词`
                      : `Ch.${s.chapterIndex}`;
                  return (
                    <tr key={s.id}>
                      <td>
                        {s.dictionaryName}{' '}
                        <span className="lang-pill" data-lang={s.language}>{s.language}</span>
                      </td>
                      <td className="mono">{modeLabel}</td>
                      <td className="mono" style={{ color: 'var(--accent)' }}>{Math.round(s.wpm)}</td>
                      <td className="mono">{Math.round(s.accuracy * 10) / 10}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Recent Drills Card (Strictly isolated) */}
      <div className="card" style={{ marginTop: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>最近连击特训记录</h3>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>独立统计，不计入主热区与错词本</span>
          </div>
          {onOpenDrillHub && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={onOpenDrillHub}>
              前往连击特训室 →
            </button>
          )}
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
