const SLUG_RE = /^[a-z0-9][a-z0-9-_]{1,63}$/;
const TEXT_RE = /^[a-zA-Z0-9 '\-.,?!:;()/_]+$/;

/**
 * Validate dictionary metadata object.
 */
export function validateDictionaryMeta(meta = {}) {
  const errors = [];
  if (!meta || typeof meta !== 'object') {
    return {
      dictionary: null,
      errors: [{ scope: 'dictionary', message: '缺少 dictionary 元数据对象' }],
    };
  }

  const slug = typeof meta.slug === 'string' ? meta.slug.trim().toLowerCase() : '';
  const name = typeof meta.name === 'string' ? meta.name.trim() : '';
  const language =
    typeof meta.language === 'string' && meta.language.trim()
      ? meta.language.trim().toLowerCase()
      : 'en';
  const description =
    typeof meta.description === 'string' ? meta.description.trim() : '';
  const rawSize = meta.defaultChapterSize ?? meta.default_chapter_size ?? 20;
  const defaultChapterSize = Number(rawSize);

  if (!SLUG_RE.test(slug)) {
    errors.push({
      scope: 'dictionary',
      field: 'slug',
      message: `slug "${slug}" 不合法，必须匹配 ${SLUG_RE}（2-64位小写字母、数字、-、_）`,
    });
  }
  if (!name || name.length > 80) {
    errors.push({
      scope: 'dictionary',
      field: 'name',
      message: 'name 不能为空且长度不超过 80 字符',
    });
  }
  if (!/^[a-z0-9_-]{1,24}$/.test(language)) {
    errors.push({
      scope: 'dictionary',
      field: 'language',
      message: `language "${language}" 不合法（仅支持小写字母、数字、-、_）`,
    });
  }
  if (description.length > 300) {
    errors.push({
      scope: 'dictionary',
      field: 'description',
      message: 'description 长度不能超过 300 字符',
    });
  }
  if (
    !Number.isInteger(defaultChapterSize) ||
    defaultChapterSize < 5 ||
    defaultChapterSize > 100
  ) {
    errors.push({
      scope: 'dictionary',
      field: 'defaultChapterSize',
      message: 'defaultChapterSize 必须是 5 到 100 之间的整数',
    });
  }

  return {
    dictionary: {
      slug,
      name,
      language,
      description,
      defaultChapterSize,
    },
    errors,
  };
}

/**
 * Validate a single word entry.
 */
export function validateWordEntry(entry, rowLabel = 'row') {
  const errors = [];
  if (!entry || typeof entry !== 'object') {
    return {
      word: null,
      errors: [{ row: rowLabel, field: 'entry', message: '词条必须是对象' }],
    };
  }

  const text = typeof entry.text === 'string' ? entry.text.trim() : '';
  const display = typeof entry.display === 'string' ? entry.display.trim() : '';
  const phonetic = typeof entry.phonetic === 'string' ? entry.phonetic.trim() : '';
  const translation =
    typeof entry.translation === 'string' ? entry.translation.trim() : '';

  let tags = [];
  if (Array.isArray(entry.tags)) {
    tags = entry.tags
      .map((t) => (typeof t === 'string' ? t.trim() : ''))
      .filter(Boolean)
      .slice(0, 10);
  } else if (typeof entry.tags === 'string' && entry.tags.trim()) {
    tags = entry.tags
      .split(/[;|,]/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);
  }

  if (!text) {
    errors.push({ row: rowLabel, field: 'text', message: 'text 不能为空' });
  } else if (text.length > 80) {
    errors.push({
      row: rowLabel,
      field: 'text',
      message: `text "${text.slice(0, 20)}..." 超过 80 字符限制`,
    });
  } else if (!TEXT_RE.test(text)) {
    errors.push({
      row: rowLabel,
      field: 'text',
      message: `text "${text}" 包含非法的非 ASCII 敲击字符（仅允许英文字母、数字、空格和基础半角标点）`,
    });
  }

  if (display.length > 120) {
    errors.push({
      row: rowLabel,
      field: 'display',
      message: 'display 长度不能超过 120 字符',
    });
  }
  if (phonetic.length > 120) {
    errors.push({
      row: rowLabel,
      field: 'phonetic',
      message: 'phonetic 长度不能超过 120 字符',
    });
  }
  if (translation.length > 200) {
    errors.push({
      row: rowLabel,
      field: 'translation',
      message: 'translation 长度不能超过 200 字符',
    });
  }

  return {
    word: { text, display, phonetic, translation, tags },
    errors,
  };
}

/**
 * RFC 4180 CSV parser supporting quoted fields, escaped quotes, and multiline values.
 */
function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  const clean = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function parseCsvToWords(content) {
  const rows = parseCsvRows(content);
  if (rows.length === 0) {
    return { rawWords: [], errors: [{ row: 'csv', message: 'CSV 内容为空' }] };
  }

  const headerLower = rows[0].map((c) => c.trim().toLowerCase());
  const hasHeader =
    headerLower.includes('text') ||
    headerLower.includes('word') ||
    headerLower.includes('translation') ||
    headerLower.includes('phonetic');

  let startIndex = 0;
  let colMap = { text: 0, display: 1, phonetic: 2, translation: 3, tags: 4 };
  if (hasHeader) {
    startIndex = 1;
    colMap = {
      text: headerLower.indexOf('text') !== -1 ? headerLower.indexOf('text') : headerLower.indexOf('word'),
      display: headerLower.indexOf('display'),
      phonetic: headerLower.indexOf('phonetic'),
      translation: headerLower.indexOf('translation'),
      tags: headerLower.indexOf('tags'),
    };
    if (colMap.text === -1) {
      return {
        rawWords: [],
        errors: [{ row: 'header', message: 'CSV 表头必须包含 text（或 word）列' }],
      };
    }
  }

  const rawWords = [];
  for (let i = startIndex; i < rows.length; i += 1) {
    const r = rows[i];
    const get = (idx) => (idx >= 0 && idx < r.length ? r[idx] : '');
    rawWords.push({
      rowLabel: `行 ${i + 1}`,
      entry: {
        text: get(colMap.text),
        display: get(colMap.display),
        phonetic: get(colMap.phonetic),
        translation: get(colMap.translation),
        tags: get(colMap.tags),
      },
    });
  }
  return { rawWords, errors: [] };
}

function parsePlainTextToWords(content) {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  const rawWords = [];
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const parts = trimmed.split('|').map((p) => p.trim());
    rawWords.push({
      rowLabel: `行 ${i + 1}`,
      entry: {
        text: parts[0] || '',
        translation: parts[1] || '',
        phonetic: parts[2] || '',
        display: parts[3] || '',
        tags: [],
      },
    });
  }
  return { rawWords, errors: [] };
}

/**
 * Parse and strictly validate a dictionary import payload.
 * @param {object} options
 * @param {'json'|'csv'|'text'} options.format
 * @param {string|object} options.content
 * @param {object} [options.dictionary] Fallback/override dictionary metadata (required for csv/text)
 */
export function parseAndValidateImport({ format = 'json', content, dictionary: metaOverride }) {
  const errors = [];
  const warnings = [];
  let meta = metaOverride || null;
  let rawWords = [];

  const normalizedFormat = String(format || 'json').toLowerCase();

  if (normalizedFormat === 'json') {
    let parsed;
    if (typeof content === 'object' && content !== null) {
      parsed = content;
    } else if (typeof content === 'string') {
      try {
        parsed = JSON.parse(content.replace(/^\uFEFF/, ''));
      } catch (err) {
        return {
          valid: false,
          dictionary: null,
          words: [],
          errors: [{ scope: 'json', message: `JSON 解析失败: ${err.message}` }],
          warnings: [],
        };
      }
    } else {
      return {
        valid: false,
        dictionary: null,
        words: [],
        errors: [{ scope: 'json', message: '缺少 JSON 内容' }],
        warnings: [],
      };
    }

    if (Array.isArray(parsed)) {
      rawWords = parsed.map((entry, idx) => ({ rowLabel: `第 ${idx + 1} 项`, entry }));
    } else if (parsed && typeof parsed === 'object') {
      meta = { ...(parsed.dictionary || {}), ...(metaOverride || {}) };
      if (!Array.isArray(parsed.words)) {
        errors.push({ scope: 'json', field: 'words', message: 'JSON 中 words 必须是数组' });
      } else {
        rawWords = parsed.words.map((entry, idx) => ({
          rowLabel: `第 ${idx + 1} 项`,
          entry,
        }));
      }
    } else {
      errors.push({ scope: 'json', message: 'JSON 根节点必须是对象或词条数组' });
    }
  } else if (normalizedFormat === 'csv') {
    const res = parseCsvToWords(String(content || ''));
    errors.push(...res.errors);
    rawWords = res.rawWords;
  } else if (normalizedFormat === 'text' || normalizedFormat === 'txt') {
    const res = parsePlainTextToWords(String(content || ''));
    errors.push(...res.errors);
    rawWords = res.rawWords;
  } else {
    errors.push({ scope: 'format', message: `不支持的导入格式: ${format}` });
  }

  const metaCheck = validateDictionaryMeta(meta);
  errors.push(...metaCheck.errors);

  if (rawWords.length === 0 && errors.length === 0) {
    errors.push({ scope: 'words', message: '未解析到任何有效词条' });
  }

  const seen = new Set();
  const words = [];

  for (const item of rawWords) {
    const check = validateWordEntry(item.entry, item.rowLabel);
    if (check.errors.length > 0) {
      errors.push(...check.errors);
      continue;
    }
    if (seen.has(check.word.text)) {
      warnings.push({
        row: item.rowLabel,
        field: 'text',
        message: `重复词条 "${check.word.text}" 已自动跳过`,
      });
      continue;
    }
    seen.add(check.word.text);
    words.push(check.word);
  }

  return {
    valid: errors.length === 0,
    dictionary: metaCheck.dictionary,
    words,
    errors,
    warnings,
  };
}
