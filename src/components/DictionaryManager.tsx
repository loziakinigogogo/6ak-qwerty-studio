import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Download,
  FileUp,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { DictionaryItem, ImportPreviewResponse, WordItem } from '../types';

interface DictionaryManagerProps {
  dictionaries: DictionaryItem[];
  activeSlug: string;
  onSelectSlug: (slug: string) => void;
  onDataChanged: () => void;
}

export function DictionaryManager({
  dictionaries,
  activeSlug,
  onSelectSlug,
  onDataChanged,
}: DictionaryManagerProps) {
  const [selectedSlug, setSelectedSlug] = useState<string>(activeSlug || dictionaries[0]?.slug || '');
  const [words, setWords] = useState<WordItem[]>([]);
  const [search, setSearch] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Add word state
  const [newWord, setNewWord] = useState({ text: '', display: '', phonetic: '', translation: '' });

  // Edit word state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState({ text: '', display: '', phonetic: '', translation: '' });

  // Create dictionary toggle
  const [showCreateDict, setShowCreateDict] = useState(false);
  const [newDict, setNewDict] = useState({
    slug: '',
    name: '',
    language: 'en',
    description: '',
    defaultChapterSize: 20,
  });

  // Import panel state
  const [showImport, setShowImport] = useState(false);
  const [importFormat, setImportFormat] = useState<'json' | 'csv' | 'text'>('json');
  const [importContent, setImportContent] = useState('');
  const [importReplace, setImportReplace] = useState(false);
  const [importMeta, setImportMeta] = useState({
    slug: '',
    name: '',
    language: 'en',
    description: '',
    defaultChapterSize: 20,
  });
  const [previewResult, setPreviewResult] = useState<ImportPreviewResponse | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!selectedSlug && dictionaries.length > 0) {
      setSelectedSlug(dictionaries[0].slug);
    }
  }, [dictionaries, selectedSlug]);

  const loadWords = useCallback(async (slug: string, q: string) => {
    if (!slug) return;
    setLoading(true);
    try {
      const res = await api.getWords(slug, { search: q || undefined });
      setWords(res.words);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWords(selectedSlug, search);
  }, [selectedSlug, search, loadWords]);

  const selectedDict = dictionaries.find((d) => d.slug === selectedSlug);

  const handleAddWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlug) return;
    setStatusMsg(null);
    try {
      await api.addWord(selectedSlug, newWord);
      setNewWord({ text: '', display: '', phonetic: '', translation: '' });
      setStatusMsg({ type: 'ok', text: '词条已添加' });
      await loadWords(selectedSlug, search);
      onDataChanged();
    } catch (err) {
      setStatusMsg({ type: 'error', text: (err as Error).message });
    }
  };

  const handleSaveEdit = async (id: number) => {
    setStatusMsg(null);
    try {
      await api.updateWord(id, editDraft);
      setEditingId(null);
      setStatusMsg({ type: 'ok', text: '词条已更新' });
      await loadWords(selectedSlug, search);
    } catch (err) {
      setStatusMsg({ type: 'error', text: (err as Error).message });
    }
  };

  const handleDeleteWord = async (id: number) => {
    try {
      await api.deleteWord(id);
      await loadWords(selectedSlug, search);
      onDataChanged();
    } catch (err) {
      setStatusMsg({ type: 'error', text: (err as Error).message });
    }
  };

  const handleCreateDict = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      const res = await api.createDictionary(newDict);
      setShowCreateDict(false);
      setNewDict({ slug: '', name: '', language: 'en', description: '', defaultChapterSize: 20 });
      onDataChanged();
      setSelectedSlug(res.dictionary.slug);
      setStatusMsg({ type: 'ok', text: `已创建词库「${res.dictionary.name}」` });
    } catch (err) {
      setStatusMsg({ type: 'error', text: (err as Error).message });
    }
  };

  const handleDeleteDict = async (slug: string, name: string) => {
    if (!window.confirm(`确认删除词库「${name}」及其所有词条和错词记录吗？`)) return;
    try {
      await api.deleteDictionary(slug);
      onDataChanged();
      const remaining = dictionaries.filter((d) => d.slug !== slug);
      const next = remaining[0]?.slug || '';
      setSelectedSlug(next);
      if (activeSlug === slug && next) onSelectSlug(next);
    } catch (err) {
      setStatusMsg({ type: 'error', text: (err as Error).message });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.toLowerCase().split('.').pop();
    if (ext === 'csv') setImportFormat('csv');
    else if (ext === 'txt' || ext === 'text') setImportFormat('text');
    else setImportFormat('json');

    const reader = new FileReader();
    reader.onload = () => {
      setImportContent(String(reader.result || ''));
      setPreviewResult(null);
    };
    reader.readAsText(file, 'utf-8');
  };

  const runImportCheck = async (dryRun: boolean) => {
    setImporting(true);
    setStatusMsg(null);
    try {
      const payload = {
        format: importFormat,
        content: importContent,
        replace: importReplace,
        dryRun,
        ...(importFormat !== 'json' ? { dictionary: importMeta } : {}),
      };
      const res = await api.importDictionary(payload);
      setPreviewResult(res);
      if (!dryRun && res.summary) {
        onDataChanged();
        setSelectedSlug(res.summary.slug);
        setStatusMsg({
          type: 'ok',
          text: `导入完成：${res.summary.slug}（新增 ${res.summary.inserted}，更新 ${res.summary.updated}，总计 ${res.summary.totalWords} 词）`,
        });
      }
    } catch (err) {
      const customErr = err as Error & { data?: ImportPreviewResponse };
      if (customErr.data && Array.isArray(customErr.data.errors)) {
        setPreviewResult(customErr.data);
      } else {
        setStatusMsg({ type: 'error', text: customErr.message });
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">词库管理</h1>
          <p className="page-subtitle">
            所有词库持久化在本地 SQLite (`data/qwerty.db`)，也支持通过 CLI 或 HTTP API 让其他 Agent 批量录入（详见 `DICT_SCHEMA.md`）。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setShowCreateDict((v) => !v);
              setShowImport(false);
            }}
          >
            <Plus size={14} /> 新建空词库
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setShowImport((v) => !v);
              setShowCreateDict(false);
            }}
          >
            <FileUp size={14} /> 导入词库 (JSON/CSV/Text)
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`banner ${statusMsg.type === 'ok' ? 'banner-ok' : 'banner-error'}`}
          style={{ marginBottom: 14 }}
        >
          {statusMsg.text}
        </div>
      )}

      {showCreateDict && (
        <form className="card" style={{ marginBottom: 16 }} onSubmit={handleCreateDict}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>新建空词库</h3>
          <div className="form-row">
            <div className="field">
              <label>Slug（唯一标识，如 tech-en）</label>
              <input
                className="input mono"
                required
                value={newDict.slug}
                onChange={(e) => setNewDict({ ...newDict, slug: e.target.value })}
                placeholder="my-custom-dict"
              />
            </div>
            <div className="field">
              <label>名称</label>
              <input
                className="input"
                required
                value={newDict.name}
                onChange={(e) => setNewDict({ ...newDict, name: e.target.value })}
                placeholder="我的专属词库"
              />
            </div>
            <div className="field">
              <label>语言分类（用于热区对比）</label>
              <select
                className="select"
                value={newDict.language}
                onChange={(e) => setNewDict({ ...newDict, language: e.target.value })}
              >
                <option value="en">en（英文）</option>
                <option value="pinyin">pinyin（中文拼音）</option>
                <option value="romaji">romaji（日语罗马字）</option>
                <option value="custom">custom（自定义）</option>
              </select>
            </div>
            <div className="field">
              <label>默认每轮词数</label>
              <input
                className="input"
                type="number"
                min={5}
                max={100}
                value={newDict.defaultChapterSize}
                onChange={(e) =>
                  setNewDict({ ...newDict, defaultChapterSize: Number(e.target.value) })
                }
              />
            </div>
          </div>
          <div className="field" style={{ marginTop: 10 }}>
            <label>描述（可选）</label>
            <input
              className="input"
              value={newDict.description}
              onChange={(e) => setNewDict({ ...newDict, description: e.target.value })}
              placeholder="简短说明词库来源或练习目标"
            />
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button type="submit" className="btn btn-primary btn-sm">创建词库</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCreateDict(false)}>取消</button>
          </div>
        </form>
      )}

      {showImport && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>批量导入与规则校验</h3>
            <label className="btn btn-sm">
              <FileUp size={13} /> 选择本地文件
              <input type="file" accept=".json,.csv,.txt" hidden onChange={handleFileUpload} />
            </label>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
            <select
              className="toolbar-select"
              value={importFormat}
              onChange={(e) => {
                setImportFormat(e.target.value as 'json' | 'csv' | 'text');
                setPreviewResult(null);
              }}
            >
              <option value="json">JSON（含 dictionary 元数据）</option>
              <option value="csv">CSV（text,display,phonetic,translation,tags）</option>
              <option value="text">纯文本（每行 text | translation | phonetic | display）</option>
            </select>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-secondary)' }}>
              <input
                type="checkbox"
                checked={importReplace}
                onChange={(e) => setImportReplace(e.target.checked)}
              />
              整库替换（清空同名 slug 原有词条）
            </label>
          </div>

          {importFormat !== 'json' && (
            <div className="form-row" style={{ marginBottom: 10 }}>
              <div className="field">
                <label>目标词库 Slug（必填）</label>
                <input
                  className="input mono"
                  value={importMeta.slug}
                  onChange={(e) => setImportMeta({ ...importMeta, slug: e.target.value })}
                  placeholder="my-pinyin-pack"
                />
              </div>
              <div className="field">
                <label>目标词库名称（必填）</label>
                <input
                  className="input"
                  value={importMeta.name}
                  onChange={(e) => setImportMeta({ ...importMeta, name: e.target.value })}
                  placeholder="我的拼音词包"
                />
              </div>
              <div className="field">
                <label>语言分类</label>
                <select
                  className="select"
                  value={importMeta.language}
                  onChange={(e) => setImportMeta({ ...importMeta, language: e.target.value })}
                >
                  <option value="en">en</option>
                  <option value="pinyin">pinyin</option>
                  <option value="romaji">romaji</option>
                  <option value="custom">custom</option>
                </select>
              </div>
              <div className="field">
                <label>默认每轮词数</label>
                <input
                  className="input"
                  type="number"
                  min={5}
                  max={100}
                  value={importMeta.defaultChapterSize}
                  onChange={(e) =>
                    setImportMeta({ ...importMeta, defaultChapterSize: Number(e.target.value) })
                  }
                />
              </div>
            </div>
          )}

          <textarea
            className="textarea"
            value={importContent}
            onChange={(e) => {
              setImportContent(e.target.value);
              setPreviewResult(null);
            }}
            placeholder={
              importFormat === 'json'
                ? '{\n  "dictionary": { "slug": "demo", "name": "示例", "language": "en" },\n  "words": [{ "text": "hello", "phonetic": "/həˈloʊ/", "translation": "你好" }]\n}'
                : importFormat === 'csv'
                ? 'text,display,phonetic,translation,tags\nchengxu,程序,chéng xù,软件步骤,tech'
                : 'hello | 你好 | /həˈloʊ/\nworld | 世界 | /wɜːrld/'
            }
          />

          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button
              type="button"
              className="btn"
              disabled={importing || !importContent.trim()}
              onClick={() => void runImportCheck(true)}
            >
              校验并预览
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={importing || !importContent.trim()}
              onClick={() => void runImportCheck(false)}
            >
              确认写入 SQLite
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setShowImport(false);
                setPreviewResult(null);
              }}
            >
              关闭
            </button>
          </div>

          {previewResult && (
            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {previewResult.valid ? (
                <div className="banner banner-ok">
                  校验通过：{previewResult.dictionary?.slug}（{previewResult.dictionary?.name}），共 {previewResult.totalParsed} 条有效词目。
                </div>
              ) : (
                <div className="banner banner-error">
                  <strong>校验未通过（{previewResult.errors.length} 个错误）：</strong>
                  {previewResult.errors.slice(0, 10).map((err, i) => (
                    <span key={i} className="mono" style={{ fontSize: 12 }}>
                      [{err.row || err.scope}{err.field ? `.${err.field}` : ''}] {err.message}
                    </span>
                  ))}
                  {previewResult.errors.length > 10 && (
                    <span>...还有 {previewResult.errors.length - 10} 条错误</span>
                  )}
                </div>
              )}

              {previewResult.warnings.length > 0 && (
                <div className="banner banner-warn">
                  <strong>提示（{previewResult.warnings.length} 条）：</strong>
                  {previewResult.warnings.slice(0, 5).map((w, i) => (
                    <span key={i} style={{ fontSize: 12 }}>
                      [{w.row}] {w.message}
                    </span>
                  ))}
                </div>
              )}

              {previewResult.valid && previewResult.dryRun && previewResult.preview && previewResult.preview.length > 0 && (
                <div style={{ overflowX: 'auto' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>敲击文本 (text)</th>
                        <th>展示 (display)</th>
                        <th>音标 / 读音</th>
                        <th>释义</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewResult.preview.slice(0, 8).map((w) => (
                        <tr key={w.text}>
                          <td className="mono">{w.text}</td>
                          <td>{w.display || '-'}</td>
                          <td className="mono" style={{ color: 'var(--accent)' }}>{w.phonetic || '-'}</td>
                          <td>{w.translation || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="dict-layout">
        {/* Left: dictionary cards */}
        <div className="dict-list">
          {dictionaries.map((d) => (
            <button
              key={d.slug}
              type="button"
              className={`dict-card${d.slug === selectedSlug ? ' active' : ''}`}
              onClick={() => setSelectedSlug(d.slug)}
            >
              <div className="dict-card-top">
                <span className="dict-name">{d.name}</span>
                <span className="lang-pill" data-lang={d.language}>{d.language}</span>
              </div>
              <div className="dict-meta mono">{d.slug}</div>
              <div className="dict-meta">
                {d.wordCount} 词 · 已学 {d.coveredCount} · 待复习 {d.dueCount}
              </div>
            </button>
          ))}
        </div>

        {/* Right: selected dictionary words */}
        <div className="card">
          {!selectedDict ? (
            <div className="empty-state">请选择左侧词库</div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h2 style={{ margin: 0, fontSize: 17 }}>{selectedDict.name}</h2>
                    <span className="lang-pill" data-lang={selectedDict.language}>{selectedDict.language}</span>
                  </div>
                  <p className="page-subtitle">{selectedDict.description || selectedDict.slug}</p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <a
                    className="btn btn-sm"
                    href={api.exportDictionaryUrl(selectedDict.slug)}
                    download={`${selectedDict.slug}.json`}
                  >
                    <Download size={13} /> 导出 JSON
                  </a>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => void handleDeleteDict(selectedDict.slug, selectedDict.name)}
                  >
                    <Trash2 size={13} /> 删除
                  </button>
                </div>
              </div>

              {/* Quick add word form */}
              <form
                onSubmit={handleAddWord}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1.2fr 1fr 1fr 1.4fr auto',
                  gap: 8,
                  marginBottom: 14,
                }}
              >
                <input
                  className="input mono"
                  required
                  placeholder="text (ASCII 敲击)"
                  value={newWord.text}
                  onChange={(e) => setNewWord({ ...newWord, text: e.target.value })}
                />
                <input
                  className="input"
                  placeholder="display (可选)"
                  value={newWord.display}
                  onChange={(e) => setNewWord({ ...newWord, display: e.target.value })}
                />
                <input
                  className="input mono"
                  placeholder="音标 / 读音"
                  value={newWord.phonetic}
                  onChange={(e) => setNewWord({ ...newWord, phonetic: e.target.value })}
                />
                <input
                  className="input"
                  placeholder="释义"
                  value={newWord.translation}
                  onChange={(e) => setNewWord({ ...newWord, translation: e.target.value })}
                />
                <button type="submit" className="btn btn-primary btn-sm">
                  <Plus size={14} /> 添加
                </button>
              </form>

              {/* Search */}
              <div style={{ position: 'relative', marginBottom: 10 }}>
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 32 }}
                  placeholder="搜索敲击文本、汉字/假名、音标或释义..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              {loading ? (
                <div className="empty-state">加载中...</div>
              ) : words.length === 0 ? (
                <div className="empty-state">没有匹配的词条</div>
              ) : (
                <div style={{ overflowX: 'auto', maxHeight: 520, overflowY: 'auto' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>敲击文本</th>
                        <th>展示</th>
                        <th>音标 / 读音</th>
                        <th>释义</th>
                        <th style={{ width: 92 }}>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {words.map((w) => {
                        const isEditing = editingId === w.id;
                        return (
                          <tr key={w.id}>
                            <td className="mono">
                              {isEditing ? (
                                <input
                                  className="input mono"
                                  value={editDraft.text}
                                  onChange={(e) => setEditDraft({ ...editDraft, text: e.target.value })}
                                />
                              ) : (
                                w.text
                              )}
                            </td>
                            <td>
                              {isEditing ? (
                                <input
                                  className="input"
                                  value={editDraft.display}
                                  onChange={(e) => setEditDraft({ ...editDraft, display: e.target.value })}
                                />
                              ) : (
                                w.display || '-'
                              )}
                            </td>
                            <td className="mono" style={{ color: 'var(--accent)' }}>
                              {isEditing ? (
                                <input
                                  className="input mono"
                                  value={editDraft.phonetic}
                                  onChange={(e) => setEditDraft({ ...editDraft, phonetic: e.target.value })}
                                />
                              ) : (
                                w.phonetic || '-'
                              )}
                            </td>
                            <td>
                              {isEditing ? (
                                <input
                                  className="input"
                                  value={editDraft.translation}
                                  onChange={(e) => setEditDraft({ ...editDraft, translation: e.target.value })}
                                />
                              ) : (
                                w.translation || '-'
                              )}
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 4 }}>
                                {isEditing ? (
                                  <>
                                    <button
                                      type="button"
                                      className="icon-btn"
                                      style={{ width: 28, height: 28, color: 'var(--correct)' }}
                                      onClick={() => void handleSaveEdit(w.id)}
                                      title="保存"
                                    >
                                      <Check size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      className="icon-btn"
                                      style={{ width: 28, height: 28 }}
                                      onClick={() => setEditingId(null)}
                                      title="取消"
                                    >
                                      <X size={13} />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      className="icon-btn"
                                      style={{ width: 28, height: 28 }}
                                      onClick={() => {
                                        setEditingId(w.id);
                                        setEditDraft({
                                          text: w.text,
                                          display: w.display,
                                          phonetic: w.phonetic,
                                          translation: w.translation,
                                        });
                                      }}
                                      title="编辑"
                                    >
                                      <Pencil size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      className="icon-btn"
                                      style={{ width: 28, height: 28, color: 'var(--error)' }}
                                      onClick={() => void handleDeleteWord(w.id)}
                                      title="删除"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
