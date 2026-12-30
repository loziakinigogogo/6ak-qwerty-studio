import { useCallback, useEffect, useState } from 'react';
import { Play, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { DictionaryItem, MistakeItem, WordItem } from '../types';

interface MistakesViewProps {
  dictionaries: DictionaryItem[];
  onPracticeMistakes: (words: WordItem[]) => void;
  onDataChanged: () => void;
}

export function MistakesView({
  dictionaries,
  onPracticeMistakes,
  onDataChanged,
}: MistakesViewProps) {
  const [filterSlug, setFilterSlug] = useState<string>('');
  const [mistakes, setMistakes] = useState<MistakeItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const loadMistakes = useCallback(async (slug: string) => {
    setLoading(true);
    try {
      const res = await api.getMistakes(slug || undefined);
      setMistakes(res.mistakes);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMistakes(filterSlug);
  }, [filterSlug, loadMistakes]);

  const handleRemove = async (wordId: number) => {
    try {
      await api.deleteMistake(wordId);
      await loadMistakes(filterSlug);
      onDataChanged();
    } catch (err) {
      console.error(err);
    }
  };

  const handleStartPractice = () => {
    if (mistakes.length === 0) return;
    const words: WordItem[] = mistakes.map((m) => ({
      id: m.id,
      dictionaryId: m.dictionaryId,
      text: m.text,
      display: m.display,
      phonetic: m.phonetic,
      translation: m.translation,
      tags: m.tags,
    }));
    onPracticeMistakes(words);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">错词本</h1>
          <p className="page-subtitle">
            记录打字时曾出现过误触或退格修改的词。在错词专项中一次拼对会自动减少计数直至移出。
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select
            className="toolbar-select"
            value={filterSlug}
            onChange={(e) => setFilterSlug(e.target.value)}
          >
            <option value="">全部词库</option>
            {dictionaries.map((d) => (
              <option key={d.slug} value={d.slug}>
                {d.name} ({d.mistakeCount})
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-primary"
            disabled={mistakes.length === 0}
            onClick={handleStartPractice}
          >
            <Play size={14} /> 开始错词专项练习 ({mistakes.length})
          </button>
        </div>
      </div>

      <div className="card">
        {loading ? (
          <div className="empty-state">加载中...</div>
        ) : mistakes.length === 0 ? (
          <div className="empty-state">目前没有错词记录，保持轻松稳步的打字节奏吧。</div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>敲击文本</th>
                <th>展示 / 音标</th>
                <th>释义</th>
                <th>所属词库</th>
                <th>次数</th>
                <th style={{ width: 64 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {mistakes.map((m) => (
                <tr key={m.id}>
                  <td className="mono" style={{ fontWeight: 600 }}>{m.text}</td>
                  <td>
                    {m.display && m.display !== m.text ? <span>{m.display} </span> : null}
                    {m.phonetic && (
                      <span className="mono" style={{ color: 'var(--accent)', fontSize: 12 }}>
                        {m.phonetic}
                      </span>
                    )}
                    {!m.phonetic && (!m.display || m.display === m.text) ? '-' : null}
                  </td>
                  <td>{m.translation || '-'}</td>
                  <td>
                    <span className="lang-pill" data-lang={m.language}>{m.language}</span>{' '}
                    <span style={{ color: 'var(--text-secondary)', fontSize: 12 }}>{m.dictionaryName}</span>
                  </td>
                  <td>
                    <span className="nav-badge">{m.mistakeCount}</span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      onClick={() => void handleRemove(m.id)}
                      title="移出错词本"
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
