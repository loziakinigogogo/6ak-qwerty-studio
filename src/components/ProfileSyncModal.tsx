import { useEffect, useState } from 'react';
import { Check, Copy, Download, FileUp, X } from 'lucide-react';
import { api } from '../api';
import type { ProfileImportSummary, UserPreferences } from '../types';

interface ProfileSyncModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (prefs: UserPreferences) => void;
}

export function ProfileSyncModal({ open, onClose, onImported }: ProfileSyncModalProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copying' | 'copied' | 'error'>('idle');
  const [copyError, setCopyError] = useState<string>('');
  const [importText, setImportText] = useState<string>('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importing, setImporting] = useState<boolean>(false);
  const [importError, setImportError] = useState<string>('');
  const [summary, setSummary] = useState<ProfileImportSummary | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyJson = async () => {
    setCopyState('copying');
    setCopyError('');
    try {
      const snapshot = await api.exportProfile();
      const text = JSON.stringify(snapshot, null, 2);
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 2200);
    } catch (err) {
      setCopyState('error');
      setCopyError((err as Error).message || '复制失败');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportText(String(reader.result || ''));
      setImportError('');
      setSummary(null);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleImport = async () => {
    if (!importText.trim()) return;
    setImporting(true);
    setImportError('');
    setSummary(null);
    try {
      const res = await api.importProfile({ profile: importText, mode: importMode });
      setSummary(res.summary);
      onImported(res.preferences);
    } catch (err) {
      setImportError((err as Error).message || '导入失败');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="个人档案同步"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2 className="modal-title">个人档案同步</h2>
            <p className="modal-subtitle">
              偏好设置、练习记录、错词本与热区统计会自动同步到{' '}
              <code className="mono">data/profile.json</code>，与词库自增 ID 解耦，随时可直接拷贝或粘贴同步。
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="关闭弹窗"
          >
            <X size={15} />
          </button>
        </div>

        {/* Export / Copy */}
        <div className="modal-section">
          <div className="modal-section-title">导出 / 复制当前档案</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleCopyJson()}
              disabled={copyState === 'copying'}
            >
              {copyState === 'copied' ? <Check size={14} /> : <Copy size={14} />}
              {copyState === 'copied'
                ? '已复制到剪贴板'
                : copyState === 'copying'
                ? '生成中...'
                : '一键复制 JSON'}
            </button>
            <a
              className="btn"
              href={api.exportProfileDownloadUrl()}
              download="qwerty-profile.json"
            >
              <Download size={14} /> 下载 profile.json
            </a>
          </div>
          {copyState === 'error' && (
            <div className="banner banner-error" style={{ marginTop: 10 }}>
              {copyError}
            </div>
          )}
        </div>

        {/* Import / Merge */}
        <div className="modal-section">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              marginBottom: 10,
            }}
          >
            <div className="modal-section-title" style={{ margin: 0 }}>
              导入 / 合并档案
            </div>
            <label className="btn btn-sm">
              <FileUp size={13} /> 选择 JSON 文件
              <input type="file" accept=".json" hidden onChange={handleFileChange} />
            </label>
          </div>

          <div className="sync-mode-group">
            <label className="sync-mode-option">
              <input
                type="radio"
                name="sync-mode"
                checked={importMode === 'merge'}
                onChange={() => setImportMode('merge')}
              />
              <span>
                <strong>智能合并（推荐）</strong>
                <span className="sync-mode-desc">自动去重追加记录，重复导入同一文件完全安全</span>
              </span>
            </label>
            <label className="sync-mode-option">
              <input
                type="radio"
                name="sync-mode"
                checked={importMode === 'replace'}
                onChange={() => setImportMode('replace')}
              />
              <span>
                <strong>覆盖本地个人数据</strong>
                <span className="sync-mode-desc">清空当前偏好、记录、错词和热区后写入档案内容</span>
              </span>
            </label>
          </div>

          <textarea
            className="textarea"
            style={{ minHeight: 140, marginTop: 10 }}
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              setImportError('');
              setSummary(null);
            }}
            placeholder='粘贴 profile.json 内容，或点击右上角选择本地 .json 文件...'
          />

          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={importing || !importText.trim()}
              onClick={() => void handleImport()}
            >
              {importing ? '导入中...' : '确认导入'}
            </button>
            {importText && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setImportText('');
                  setImportError('');
                  setSummary(null);
                }}
              >
                清空
              </button>
            )}
          </div>

          {importError && (
            <div className="banner banner-error" style={{ marginTop: 10 }}>
              {importError}
            </div>
          )}

          {summary && (
            <div className="banner banner-ok" style={{ marginTop: 10 }}>
              <strong>
                {summary.mode === 'replace' ? '覆盖导入完成' : '智能合并完成'}：
              </strong>
              <span>
                偏好 {summary.preferencesUpdated} 项 · 新增练习记录 {summary.sessionsInserted} 条（跳过重复{' '}
                {summary.sessionsSkipped} 条）· 错词已挂接 {summary.mistakesSynced} 条 · 热区{' '}
                {summary.keyStatsSynced} 组
                {typeof summary.wordProgressSynced === 'number'
                  ? ` · 词级进度 ${summary.wordProgressSynced} 词`
                  : ''}
                {typeof summary.drillSessionsInserted === 'number'
                  ? ` · 特训记录 ${summary.drillSessionsInserted} 条`
                  : ''}
              </span>
              {(summary.mistakesPending > 0 || summary.missingDictionaries.length > 0) && (
                <span style={{ color: 'var(--warn)' }}>
                  提示：有 {summary.mistakesPending} 条错词暂未找到对应词库（缺少：
                  {summary.missingDictionaries.join('、')}），已保存在待挂接队列中，导入对应词库后会自动恢复。
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
