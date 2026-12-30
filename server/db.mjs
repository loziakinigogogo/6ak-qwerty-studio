import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { parseAndValidateImport, validateDictionaryMeta, validateWordEntry } from './validator.mjs';
import {
  DEFAULT_CURATED_CHUNKS,
  computePacePresets,
  generateDrillChunks,
  getAlphabetForLanguage,
  shuffleWithSpacing,
} from './drillEngine.mjs';
import {
  analyzeDrillReviewCandidates,
  computeRealPracticeKeyProfile,
} from './reviewEngine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DB_PATH = path.join(DATA_DIR, 'qwerty.db');
const PROFILE_PATH = path.join(DATA_DIR, 'profile.json');
const PROFILE_TMP_PATH = path.join(DATA_DIR, 'profile.json.tmp');
const SEEDS_DIR = path.join(ROOT_DIR, 'seeds');
const PROFILE_SCHEMA_VERSION = 1;
const ALLOWED_PREF_KEYS = new Set([
  'theme',
  'soundProfile',
  'volume',
  'chapterSize',
  'showPhonetic',
  'showTranslation',
  'confirmWithEnter',
  'activeSlug',
  'drillPacePreset',
]);

const SRS_INTERVAL_DAYS = [0, 1, 3, 7, 15, 30];
const VALID_PRACTICE_MODES = ['smart', 'new', 'review'];
const VALID_SESSION_MODES = ['smart', 'new', 'review', 'mistakes', 'chapter'];

let dbInstance = null;

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS dictionaries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      description TEXT DEFAULT '',
      default_chapter_size INTEGER NOT NULL DEFAULT 20,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS words (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dictionary_id INTEGER NOT NULL REFERENCES dictionaries(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      display TEXT DEFAULT '',
      phonetic TEXT DEFAULT '',
      translation TEXT DEFAULT '',
      tags TEXT DEFAULT '[]',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(dictionary_id, text)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dictionary_id INTEGER NOT NULL REFERENCES dictionaries(id) ON DELETE CASCADE,
      chapter_index INTEGER NOT NULL DEFAULT 0,
      chapter_size INTEGER NOT NULL DEFAULT 20,
      mode TEXT NOT NULL DEFAULT 'chapter',
      wpm REAL NOT NULL,
      accuracy REAL NOT NULL,
      duration_ms INTEGER NOT NULL,
      total_chars INTEGER NOT NULL,
      error_count INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS mistakes (
      word_id INTEGER PRIMARY KEY REFERENCES words(id) ON DELETE CASCADE,
      dictionary_id INTEGER NOT NULL REFERENCES dictionaries(id) ON DELETE CASCADE,
      mistake_count INTEGER NOT NULL DEFAULT 1,
      last_mistake_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS key_stats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dictionary_id INTEGER NOT NULL REFERENCES dictionaries(id) ON DELETE CASCADE,
      expected_key TEXT NOT NULL,
      actual_key TEXT NOT NULL,
      is_error INTEGER NOT NULL,
      count INTEGER NOT NULL DEFAULT 1,
      UNIQUE(dictionary_id, expected_key, actual_key, is_error)
    );

    CREATE TABLE IF NOT EXISTS preferences (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS pending_mistakes (
      dictionary_slug TEXT NOT NULL,
      word_text TEXT NOT NULL,
      mistake_count INTEGER NOT NULL DEFAULT 1,
      last_mistake_at TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (dictionary_slug, word_text)
    );

    CREATE TABLE IF NOT EXISTS drill_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      language TEXT NOT NULL DEFAULT 'en',
      dictionary_slug TEXT NOT NULL DEFAULT '',
      target_keys TEXT NOT NULL DEFAULT '[]',
      pace_preset TEXT NOT NULL DEFAULT 'recommended',
      interval_limit_ms INTEGER NOT NULL DEFAULT 350,
      completed_chunks INTEGER NOT NULL DEFAULT 0,
      total_attempts INTEGER NOT NULL DEFAULT 0,
      initial_error_rate REAL NOT NULL DEFAULT 0,
      final_error_rate REAL NOT NULL DEFAULT 0,
      avg_iki_ms INTEGER NOT NULL DEFAULT 0,
      on_tempo_rate REAL NOT NULL DEFAULT 100,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      graduated INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS drill_chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      language TEXT NOT NULL,
      text TEXT NOT NULL,
      origin TEXT NOT NULL DEFAULT 'curated',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(language, text)
    );

    CREATE TABLE IF NOT EXISTS drill_chunk_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      drill_session_id INTEGER REFERENCES drill_sessions(id) ON DELETE CASCADE,
      language TEXT NOT NULL,
      chunk_text TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'root',
      target_keys TEXT NOT NULL DEFAULT '[]',
      had_error INTEGER NOT NULL DEFAULT 0,
      timed_out INTEGER NOT NULL DEFAULT 0,
      error_keys INTEGER NOT NULL DEFAULT 0,
      total_keys INTEGER NOT NULL DEFAULT 0,
      avg_iki_ms INTEGER NOT NULL DEFAULT 0,
      max_iki_ms INTEGER NOT NULL DEFAULT 0,
      interval_limit_ms INTEGER NOT NULL DEFAULT 350,
      passed INTEGER NOT NULL DEFAULT 0,
      recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_drill_chunk_events_lang_chunk
      ON drill_chunk_events(language, chunk_text, recorded_at);

    CREATE TABLE IF NOT EXISTS daily_key_stats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      stat_date TEXT NOT NULL,
      dictionary_id INTEGER NOT NULL REFERENCES dictionaries(id) ON DELETE CASCADE,
      expected_key TEXT NOT NULL,
      actual_key TEXT NOT NULL,
      is_error INTEGER NOT NULL,
      count INTEGER NOT NULL DEFAULT 1,
      sum_iki_ms INTEGER NOT NULL DEFAULT 0,
      iki_count INTEGER NOT NULL DEFAULT 0,
      UNIQUE(stat_date, dictionary_id, expected_key, actual_key, is_error)
    );

    CREATE INDEX IF NOT EXISTS idx_daily_key_stats_date_dict
      ON daily_key_stats(stat_date, dictionary_id);

    CREATE TABLE IF NOT EXISTS word_progress (
      word_id INTEGER PRIMARY KEY REFERENCES words(id) ON DELETE CASCADE,
      dictionary_id INTEGER NOT NULL REFERENCES dictionaries(id) ON DELETE CASCADE,
      attempts INTEGER NOT NULL DEFAULT 0,
      clean_count INTEGER NOT NULL DEFAULT 0,
      mistake_count INTEGER NOT NULL DEFAULT 0,
      streak INTEGER NOT NULL DEFAULT 0,
      avg_iki_ms INTEGER NOT NULL DEFAULT 0,
      last_practiced_at TEXT NOT NULL,
      next_review_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_word_progress_dict_review
      ON word_progress(dictionary_id, next_review_at);
  `);
}

function runInTransaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

function seedIfEmpty(db) {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM dictionaries').get();
  if (row.cnt > 0) return;

  if (!fs.existsSync(SEEDS_DIR)) return;
  const files = fs
    .readdirSync(SEEDS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();

  for (const file of files) {
    const fullPath = path.join(SEEDS_DIR, file);
    const content = fs.readFileSync(fullPath, 'utf8');
    const validated = parseAndValidateImport({ format: 'json', content });
    if (validated.valid) {
      importDictionary(validated.dictionary, validated.words, { replace: false }, db);
    } else {
      console.warn(`[seed] 跳过校验失败的种子文件 ${file}:`, validated.errors);
    }
  }
}

function seedDrillChunksIfEmpty(db) {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM drill_chunks').get();
  if (Number(row.cnt) > 0) return;

  const insert = db.prepare(`
    INSERT OR IGNORE INTO drill_chunks (language, text, origin, enabled)
    VALUES (?, ?, 'curated', 1)
  `);
  runInTransaction(db, () => {
    for (const [lang, list] of Object.entries(DEFAULT_CURATED_CHUNKS)) {
      for (const text of list) {
        insert.run(lang, text);
      }
    }
  });
}

export function getDb() {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  dbInstance = new DatabaseSync(DB_PATH);
  initSchema(dbInstance);
  seedIfEmpty(dbInstance);
  seedDrillChunksIfEmpty(dbInstance);
  if (!fs.existsSync(PROFILE_PATH)) {
    writeProfileSnapshot(dbInstance);
  }
  return dbInstance;
}

export function listDictionaries() {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const rows = db
    .prepare(`
      SELECT
        d.id,
        d.slug,
        d.name,
        d.language,
        d.description,
        d.default_chapter_size AS defaultChapterSize,
        d.created_at AS createdAt,
        d.updated_at AS updatedAt,
        (SELECT COUNT(*) FROM words w WHERE w.dictionary_id = d.id) AS wordCount,
        (SELECT COUNT(*) FROM mistakes m WHERE m.dictionary_id = d.id) AS mistakeCount,
        (SELECT COUNT(*) FROM word_progress wp WHERE wp.dictionary_id = d.id AND wp.attempts > 0) AS coveredCount,
        (
          SELECT COUNT(*)
          FROM words w
          LEFT JOIN word_progress wp ON wp.word_id = w.id
          LEFT JOIN mistakes m ON m.word_id = w.id
          WHERE w.dictionary_id = d.id
            AND (
              m.mistake_count > 0
              OR (wp.attempts > 0 AND (wp.streak = 0 OR wp.next_review_at <= ?))
            )
        ) AS dueCount,
        (
          SELECT COUNT(*)
          FROM words w
          JOIN word_progress wp ON wp.word_id = w.id
          LEFT JOIN mistakes m ON m.word_id = w.id
          WHERE w.dictionary_id = d.id
            AND COALESCE(m.mistake_count, 0) = 0
            AND wp.streak >= 2
            AND wp.next_review_at > ?
        ) AS masteredCount
      FROM dictionaries d
      ORDER BY d.id ASC
    `)
    .all(nowIso, nowIso);
  return rows;
}

export function getDictionaryBySlug(slug) {
  const db = getDb();
  return db
    .prepare(`
      SELECT id, slug, name, language, description,
             default_chapter_size AS defaultChapterSize,
             created_at AS createdAt, updated_at AS updatedAt
      FROM dictionaries
      WHERE slug = ?
    `)
    .get(slug);
}

export function createDictionary(meta) {
  const db = getDb();
  const check = validateDictionaryMeta(meta);
  if (check.errors.length > 0) {
    return { error: check.errors };
  }
  const d = check.dictionary;
  const existing = getDictionaryBySlug(d.slug);
  if (existing) {
    return { error: [{ scope: 'dictionary', field: 'slug', message: `词库 slug "${d.slug}" 已存在` }], conflict: true };
  }
  db.prepare(`
    INSERT INTO dictionaries (slug, name, language, description, default_chapter_size)
    VALUES (?, ?, ?, ?, ?)
  `).run(d.slug, d.name, d.language, d.description, d.defaultChapterSize);
  return { dictionary: getDictionaryBySlug(d.slug) };
}

export function deleteDictionary(slug) {
  const db = getDb();
  const res = db.prepare('DELETE FROM dictionaries WHERE slug = ?').run(slug);
  return res.changes > 0;
}

function reconcilePendingMistakes(dictionaryId, dictionarySlug, db) {
  const pendingRows = db
    .prepare(
      'SELECT word_text, mistake_count, last_mistake_at FROM pending_mistakes WHERE dictionary_slug = ?'
    )
    .all(dictionarySlug);
  if (pendingRows.length === 0) return 0;

  const findWord = db.prepare('SELECT id FROM words WHERE dictionary_id = ? AND text = ?');
  const upsertMistake = db.prepare(`
    INSERT INTO mistakes (word_id, dictionary_id, mistake_count, last_mistake_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(word_id) DO UPDATE SET
      mistake_count = MAX(mistake_count, excluded.mistake_count),
      last_mistake_at = MAX(last_mistake_at, excluded.last_mistake_at)
  `);
  const deletePending = db.prepare(
    'DELETE FROM pending_mistakes WHERE dictionary_slug = ? AND word_text = ?'
  );

  let attached = 0;
  for (const row of pendingRows) {
    const word = findWord.get(dictionaryId, row.word_text);
    if (word) {
      upsertMistake.run(word.id, dictionaryId, row.mistake_count, row.last_mistake_at);
      deletePending.run(dictionarySlug, row.word_text);
      attached += 1;
    }
  }
  return attached;
}

export function importDictionary(dictionaryMeta, words, options = {}, customDb = null) {
  const db = customDb || getDb();
  const replace = Boolean(options.replace);

  const summary = runInTransaction(db, () => {
    let dict = db
      .prepare('SELECT id, slug FROM dictionaries WHERE slug = ?')
      .get(dictionaryMeta.slug);

    if (!dict) {
      const insert = db
        .prepare(`
          INSERT INTO dictionaries (slug, name, language, description, default_chapter_size)
          VALUES (?, ?, ?, ?, ?)
        `)
        .run(
          dictionaryMeta.slug,
          dictionaryMeta.name,
          dictionaryMeta.language,
          dictionaryMeta.description,
          dictionaryMeta.defaultChapterSize
        );
      dict = { id: Number(insert.lastInsertRowid), slug: dictionaryMeta.slug };
    } else {
      db.prepare(`
        UPDATE dictionaries
        SET name = ?, language = ?, description = ?, default_chapter_size = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(
        dictionaryMeta.name,
        dictionaryMeta.language,
        dictionaryMeta.description,
        dictionaryMeta.defaultChapterSize,
        dict.id
      );
    }

    let startOrder = 0;
    if (replace) {
      db.prepare('DELETE FROM words WHERE dictionary_id = ?').run(dict.id);
    } else {
      const maxRow = db
        .prepare('SELECT COALESCE(MAX(sort_order), -1) AS maxOrder FROM words WHERE dictionary_id = ?')
        .get(dict.id);
      startOrder = Number(maxRow.maxOrder) + 1;
    }

    const selectExisting = db.prepare(
      'SELECT id FROM words WHERE dictionary_id = ? AND text = ?'
    );
    const insertWord = db.prepare(`
      INSERT INTO words (dictionary_id, text, display, phonetic, translation, tags, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const updateWord = db.prepare(`
      UPDATE words
      SET display = ?, phonetic = ?, translation = ?, tags = ?
      WHERE id = ?
    `);

    let inserted = 0;
    let updated = 0;

    words.forEach((w, idx) => {
      const tagsJson = JSON.stringify(w.tags || []);
      const existing = replace ? null : selectExisting.get(dict.id, w.text);
      if (existing) {
        updateWord.run(w.display || '', w.phonetic || '', w.translation || '', tagsJson, existing.id);
        updated += 1;
      } else {
        insertWord.run(
          dict.id,
          w.text,
          w.display || '',
          w.phonetic || '',
          w.translation || '',
          tagsJson,
          startOrder + idx
        );
        inserted += 1;
      }
    });

    const attachedMistakes = reconcilePendingMistakes(dict.id, dict.slug, db);

    const totalRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM words WHERE dictionary_id = ?')
      .get(dict.id);

    return {
      slug: dict.slug,
      inserted,
      updated,
      totalWords: Number(totalRow.cnt),
      replaced: replace,
      attachedMistakes,
    };
  });

  if (!customDb && summary.attachedMistakes > 0) {
    writeProfileSnapshot(db);
  }
  return summary;
}

function parseWordRow(row) {
  let tags = [];
  try {
    tags = JSON.parse(row.tags || '[]');
  } catch {
    tags = [];
  }
  return {
    id: row.id,
    dictionaryId: row.dictionary_id,
    text: row.text,
    display: row.display || '',
    phonetic: row.phonetic || '',
    translation: row.translation || '',
    tags,
    sortOrder: row.sort_order,
  };
}

function getDictionaryProgress(dictId, customDb = null, nowIso = new Date().toISOString()) {
  const db = customDb || getDb();
  const rows = db
    .prepare(`
      SELECT
        w.id,
        COALESCE(wp.attempts, 0) AS wp_attempts,
        COALESCE(wp.streak, 0) AS wp_streak,
        COALESCE(wp.next_review_at, '') AS wp_next_review_at,
        COALESCE(m.mistake_count, 0) AS active_mistake_count
      FROM words w
      LEFT JOIN word_progress wp ON wp.word_id = w.id
      LEFT JOIN mistakes m ON m.word_id = w.id
      WHERE w.dictionary_id = ?
    `)
    .all(dictId);

  let unseenCount = 0;
  let dueCount = 0;
  let learningCount = 0;
  let masteredCount = 0;

  for (const r of rows) {
    const attempts = Number(r.wp_attempts) || 0;
    const streak = Number(r.wp_streak) || 0;
    const nextReviewAt = String(r.wp_next_review_at || '');
    const activeMistake = Number(r.active_mistake_count) || 0;

    if (activeMistake > 0 || (attempts > 0 && (streak === 0 || nextReviewAt <= nowIso))) {
      dueCount += 1;
    } else if (attempts === 0) {
      unseenCount += 1;
    } else if (streak >= 2) {
      masteredCount += 1;
    } else {
      learningCount += 1;
    }
  }

  const total = rows.length;
  return {
    total,
    coveredCount: total - unseenCount,
    unseenCount,
    dueCount,
    learningCount,
    masteredCount,
  };
}

function interleaveReviewWords(reviewItems, otherItems) {
  if (reviewItems.length === 0) return otherItems.slice();
  if (otherItems.length === 0) return reviewItems.slice();

  const result = [];
  const total = reviewItems.length + otherItems.length;
  const step = total / reviewItems.length;
  let rIdx = 0;
  let oIdx = 0;
  let nextReviewPos = step * 0.5;

  for (let i = 0; i < total; i += 1) {
    const shouldPlaceReview =
      rIdx < reviewItems.length && (oIdx >= otherItems.length || i >= Math.floor(nextReviewPos));
    if (shouldPlaceReview) {
      result.push(reviewItems[rIdx]);
      rIdx += 1;
      nextReviewPos += step;
    } else {
      result.push(otherItems[oIdx]);
      oIdx += 1;
    }
  }
  return result;
}

export function getPracticeQueue(slug, { size = 20, mode = 'smart', excludeIds = [] } = {}) {
  const db = getDb();
  const dict = getDictionaryBySlug(slug);
  if (!dict) return null;

  const requestedSize = Math.max(5, Math.min(100, Number(size) || dict.defaultChapterSize || 20));
  const resolvedMode = VALID_PRACTICE_MODES.includes(mode) ? mode : 'smart';
  const excludeSet = new Set(
    (excludeIds instanceof Set ? Array.from(excludeIds) : Array.isArray(excludeIds) ? excludeIds : [])
      .map((n) => Number(n))
      .filter((n) => Number.isInteger(n) && n > 0)
  );
  const nowIso = new Date().toISOString();

  const rows = db
    .prepare(`
      SELECT
        w.*,
        COALESCE(wp.attempts, 0) AS wp_attempts,
        COALESCE(wp.mistake_count, 0) AS wp_mistake_count,
        COALESCE(wp.streak, 0) AS wp_streak,
        COALESCE(wp.last_practiced_at, '') AS wp_last_practiced_at,
        COALESCE(wp.next_review_at, '') AS wp_next_review_at,
        COALESCE(m.mistake_count, 0) AS active_mistake_count
      FROM words w
      LEFT JOIN word_progress wp ON wp.word_id = w.id
      LEFT JOIN mistakes m ON m.word_id = w.id
      WHERE w.dictionary_id = ?
      ORDER BY w.sort_order ASC, w.id ASC
    `)
    .all(dict.id);

  const unseen = [];
  const due = [];
  const learning = [];
  const mastered = [];

  for (const r of rows) {
    const attempts = Number(r.wp_attempts) || 0;
    const streak = Number(r.wp_streak) || 0;
    const activeMistake = Number(r.active_mistake_count) || 0;
    const wpMistake = Number(r.wp_mistake_count) || 0;
    const nextReviewAt = String(r.wp_next_review_at || '');
    const lastPracticedAt = String(r.wp_last_practiced_at || '');

    const item = {
      ...parseWordRow(r),
      attempts,
      streak,
      mistakeCount: Math.max(activeMistake, wpMistake),
      _activeMistake: activeMistake,
      _lastPracticedAt: lastPracticedAt,
      _nextReviewAt: nextReviewAt,
      _isUrgent: activeMistake > 0 || streak === 0,
      _isMastered: false,
    };

    if (activeMistake > 0 || (attempts > 0 && (streak === 0 || nextReviewAt <= nowIso))) {
      due.push(item);
    } else if (attempts === 0) {
      unseen.push(item);
    } else if (streak >= 2) {
      item._isMastered = true;
      mastered.push(item);
    } else {
      learning.push(item);
    }
  }

  due.sort((a, b) => {
    const tierDiff = Number(b._isUrgent) - Number(a._isUrgent);
    if (tierDiff !== 0) return tierDiff;
    const exclDiff = Number(excludeSet.has(a.id)) - Number(excludeSet.has(b.id));
    if (exclDiff !== 0) return exclDiff;
    if (b.mistakeCount !== a.mistakeCount) return b.mistakeCount - a.mistakeCount;
    const aTime = a._lastPracticedAt || a._nextReviewAt;
    const bTime = b._lastPracticedAt || b._nextReviewAt;
    if (aTime !== bTime) return aTime.localeCompare(bTime);
    return a.sortOrder - b.sortOrder || a.id - b.id;
  });

  const consolidation = [...learning, ...mastered].sort((a, b) => {
    const exclDiff = Number(excludeSet.has(a.id)) - Number(excludeSet.has(b.id));
    if (exclDiff !== 0) return exclDiff;
    const masteryDiff = Number(a._isMastered) - Number(b._isMastered);
    if (masteryDiff !== 0) return masteryDiff;
    if (a._nextReviewAt !== b._nextReviewAt) return a._nextReviewAt.localeCompare(b._nextReviewAt);
    if (a._lastPracticedAt !== b._lastPracticedAt) return a._lastPracticedAt.localeCompare(b._lastPracticedAt);
    return a.sortOrder - b.sortOrder || a.id - b.id;
  });

  const progress = {
    total: rows.length,
    coveredCount: rows.length - unseen.length,
    unseenCount: unseen.length,
    dueCount: due.length,
    learningCount: learning.length,
    masteredCount: mastered.length,
  };

  const toPublicWord = (item, queueRole) => ({
    id: item.id,
    dictionaryId: item.dictionaryId,
    text: item.text,
    display: item.display,
    phonetic: item.phonetic,
    translation: item.translation,
    tags: item.tags,
    sortOrder: item.sortOrder,
    queueRole,
    attempts: item.attempts,
    streak: item.streak,
    mistakeCount: item.mistakeCount,
  });

  let finalWords = [];
  let reviewCount = 0;
  let newCount = 0;
  let consolidateCount = 0;

  if (resolvedMode === 'new') {
    const picked = unseen.slice(0, requestedSize);
    finalWords = picked.map((item) => toPublicWord(item, 'new'));
    newCount = finalWords.length;
  } else if (resolvedMode === 'review') {
    const picked = due.slice(0, requestedSize);
    finalWords = picked.map((item) => toPublicWord(item, 'review'));
    reviewCount = finalWords.length;
  } else {
    const targetTotal = Math.min(requestedSize, rows.length);
    const reviewPicked = [];
    const nonReviewPicked = [];
    const usedIds = new Set();

    if (unseen.length > 0 && due.length > 0) {
      const maxDue = Math.min(due.length, Math.max(1, Math.round(requestedSize * 0.35)));
      for (let i = 0; i < maxDue; i += 1) {
        const w = due[i];
        reviewPicked.push(toPublicWord(w, 'review'));
        usedIds.add(w.id);
      }
    }

    for (const w of unseen) {
      if (reviewPicked.length + nonReviewPicked.length >= targetTotal) break;
      if (usedIds.has(w.id)) continue;
      nonReviewPicked.push(toPublicWord(w, 'new'));
      usedIds.add(w.id);
      newCount += 1;
    }

    for (const w of due) {
      if (reviewPicked.length + nonReviewPicked.length >= targetTotal) break;
      if (usedIds.has(w.id)) continue;
      reviewPicked.push(toPublicWord(w, 'review'));
      usedIds.add(w.id);
    }

    for (const w of consolidation) {
      if (reviewPicked.length + nonReviewPicked.length >= targetTotal) break;
      if (usedIds.has(w.id)) continue;
      nonReviewPicked.push(toPublicWord(w, 'consolidate'));
      usedIds.add(w.id);
      consolidateCount += 1;
    }

    reviewCount = reviewPicked.length;
    finalWords = interleaveReviewWords(reviewPicked, nonReviewPicked);
  }

  return {
    dictionary: dict,
    mode: resolvedMode,
    requestedSize,
    progress,
    composition: {
      reviewCount,
      newCount,
      consolidateCount,
    },
    words: finalWords,
  };
}

export function getDictionaryWords(slug, { chapter, chapterSize, search } = {}) {
  const db = getDb();
  const dict = getDictionaryBySlug(slug);
  if (!dict) return null;

  const size = Math.max(5, Math.min(100, Number(chapterSize) || dict.defaultChapterSize || 20));
  const trimmedSearch = typeof search === 'string' ? search.trim() : '';

  let rows;
  let total;

  if (trimmedSearch) {
    const pattern = `%${trimmedSearch}%`;
    total = Number(
      db
        .prepare(`
          SELECT COUNT(*) AS cnt FROM words
          WHERE dictionary_id = ? AND (text LIKE ? OR display LIKE ? OR translation LIKE ? OR phonetic LIKE ?)
        `)
        .get(dict.id, pattern, pattern, pattern, pattern).cnt
    );
    rows = db
      .prepare(`
        SELECT * FROM words
        WHERE dictionary_id = ? AND (text LIKE ? OR display LIKE ? OR translation LIKE ? OR phonetic LIKE ?)
        ORDER BY sort_order ASC, id ASC
      `)
      .all(dict.id, pattern, pattern, pattern, pattern);
  } else {
    total = Number(
      db.prepare('SELECT COUNT(*) AS cnt FROM words WHERE dictionary_id = ?').get(dict.id).cnt
    );
    if (chapter !== undefined && chapter !== null && chapter !== '') {
      const ch = Math.max(1, Number(chapter) || 1);
      const offset = (ch - 1) * size;
      rows = db
        .prepare(`
          SELECT * FROM words
          WHERE dictionary_id = ?
          ORDER BY sort_order ASC, id ASC
          LIMIT ? OFFSET ?
        `)
        .all(dict.id, size, offset);
    } else {
      rows = db
        .prepare('SELECT * FROM words WHERE dictionary_id = ? ORDER BY sort_order ASC, id ASC')
        .all(dict.id);
    }
  }

  const totalChapters = Math.max(1, Math.ceil(total / size));

  return {
    dictionary: dict,
    total,
    chapterSize: size,
    totalChapters,
    chapter: chapter ? Number(chapter) : null,
    words: rows.map(parseWordRow),
  };
}

export function addWordToDictionary(slug, entry) {
  const db = getDb();
  const dict = getDictionaryBySlug(slug);
  if (!dict) return { notFound: true };

  const check = validateWordEntry(entry, 'new-word');
  if (check.errors.length > 0) return { error: check.errors };

  const w = check.word;
  const existing = db
    .prepare('SELECT id FROM words WHERE dictionary_id = ? AND text = ?')
    .get(dict.id, w.text);
  if (existing) {
    return {
      error: [{ row: 'new-word', field: 'text', message: `词条 "${w.text}" 已存在于该词库` }],
      conflict: true,
    };
  }

  const maxRow = db
    .prepare('SELECT COALESCE(MAX(sort_order), -1) AS maxOrder FROM words WHERE dictionary_id = ?')
    .get(dict.id);
  const res = db
    .prepare(`
      INSERT INTO words (dictionary_id, text, display, phonetic, translation, tags, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      dict.id,
      w.text,
      w.display,
      w.phonetic,
      w.translation,
      JSON.stringify(w.tags),
      Number(maxRow.maxOrder) + 1
    );

  const created = db.prepare('SELECT * FROM words WHERE id = ?').get(Number(res.lastInsertRowid));
  const attached = reconcilePendingMistakes(dict.id, dict.slug, db);
  if (attached > 0) {
    writeProfileSnapshot(db);
  }
  return { word: parseWordRow(created) };
}

export function updateWordById(id, entry) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM words WHERE id = ?').get(Number(id));
  if (!existing) return { notFound: true };

  const check = validateWordEntry(
    {
      text: entry.text ?? existing.text,
      display: entry.display ?? existing.display,
      phonetic: entry.phonetic ?? existing.phonetic,
      translation: entry.translation ?? existing.translation,
      tags: entry.tags ?? JSON.parse(existing.tags || '[]'),
    },
    `word-${id}`
  );
  if (check.errors.length > 0) return { error: check.errors };

  const w = check.word;
  const dup = db
    .prepare('SELECT id FROM words WHERE dictionary_id = ? AND text = ? AND id != ?')
    .get(existing.dictionary_id, w.text, existing.id);
  if (dup) {
    return {
      error: [{ row: `word-${id}`, field: 'text', message: `词条 "${w.text}" 已存在` }],
      conflict: true,
    };
  }

  db.prepare(`
    UPDATE words SET text = ?, display = ?, phonetic = ?, translation = ?, tags = ?
    WHERE id = ?
  `).run(w.text, w.display, w.phonetic, w.translation, JSON.stringify(w.tags), existing.id);

  const updated = db.prepare('SELECT * FROM words WHERE id = ?').get(existing.id);
  return { word: parseWordRow(updated) };
}

export function deleteWordById(id) {
  const db = getDb();
  const res = db.prepare('DELETE FROM words WHERE id = ?').run(Number(id));
  return res.changes > 0;
}

export function exportDictionary(slug) {
  const db = getDb();
  const dict = getDictionaryBySlug(slug);
  if (!dict) return null;

  const rows = db
    .prepare('SELECT * FROM words WHERE dictionary_id = ? ORDER BY sort_order ASC, id ASC')
    .all(dict.id);

  return {
    dictionary: {
      slug: dict.slug,
      name: dict.name,
      language: dict.language,
      description: dict.description,
      defaultChapterSize: dict.defaultChapterSize,
    },
    words: rows.map((r) => ({
      text: r.text,
      ...(r.display ? { display: r.display } : {}),
      ...(r.phonetic ? { phonetic: r.phonetic } : {}),
      ...(r.translation ? { translation: r.translation } : {}),
      tags: JSON.parse(r.tags || '[]'),
    })),
  };
}

export function recordSession(payload) {
  const db = getDb();
  const dict = getDictionaryBySlug(payload.dictionarySlug);
  if (!dict) return { notFound: true };

  const mode = VALID_SESSION_MODES.includes(payload.mode) ? payload.mode : 'smart';
  const wordResults = Array.isArray(payload.wordResults) ? payload.wordResults : [];
  const keyEvents = Array.isArray(payload.keyEvents) ? payload.keyEvents : [];
  const chapterIndex = Number(payload.chapterIndex) || 0;
  const chapterSize = Number(payload.chapterSize) || wordResults.length || 20;
  const wpm = Math.max(0, Number(payload.wpm) || 0);
  const accuracy = Math.max(0, Math.min(100, Number(payload.accuracy) || 0));
  const durationMs = Math.max(0, Math.round(Number(payload.durationMs) || 0));
  const totalChars = Math.max(0, Math.round(Number(payload.totalChars) || 0));
  const errorCount = Math.max(0, Math.round(Number(payload.errorCount) || 0));
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const result = runInTransaction(db, () => {
    const insertSession = db
      .prepare(`
        INSERT INTO sessions (dictionary_id, chapter_index, chapter_size, mode, wpm, accuracy, duration_ms, total_chars, error_count)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(dict.id, chapterIndex, chapterSize, mode, wpm, accuracy, durationMs, totalChars, errorCount);

    const checkWord = db.prepare('SELECT id, dictionary_id FROM words WHERE id = ?');
    const getProgress = db.prepare(
      'SELECT attempts, clean_count, mistake_count, streak, avg_iki_ms FROM word_progress WHERE word_id = ?'
    );
    const upsertProgress = db.prepare(`
      INSERT INTO word_progress (
        word_id, dictionary_id, attempts, clean_count, mistake_count,
        streak, avg_iki_ms, last_practiced_at, next_review_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(word_id) DO UPDATE SET
        attempts = excluded.attempts,
        clean_count = excluded.clean_count,
        mistake_count = excluded.mistake_count,
        streak = excluded.streak,
        avg_iki_ms = excluded.avg_iki_ms,
        last_practiced_at = excluded.last_practiced_at,
        next_review_at = excluded.next_review_at
    `);
    const upsertMistake = db.prepare(`
      INSERT INTO mistakes (word_id, dictionary_id, mistake_count, last_mistake_at)
      VALUES (?, ?, 1, CURRENT_TIMESTAMP)
      ON CONFLICT(word_id) DO UPDATE SET
        mistake_count = mistake_count + 1,
        last_mistake_at = CURRENT_TIMESTAMP
    `);
    const getMistake = db.prepare('SELECT mistake_count FROM mistakes WHERE word_id = ?');
    const decrementMistake = db.prepare(
      'UPDATE mistakes SET mistake_count = mistake_count - 1 WHERE word_id = ?'
    );
    const deleteMistake = db.prepare('DELETE FROM mistakes WHERE word_id = ?');

    for (const wr of wordResults) {
      const wordId = Number(wr.wordId);
      if (!wordId) continue;
      const wordRow = checkWord.get(wordId);
      if (!wordRow) continue;

      const hadError = Boolean(wr.hadError);
      const prev = getProgress.get(wordRow.id);
      const prevAttempts = prev ? Number(prev.attempts) || 0 : 0;
      const prevClean = prev ? Number(prev.clean_count) || 0 : 0;
      const prevMistakes = prev ? Number(prev.mistake_count) || 0 : 0;
      const prevStreak = prev ? Number(prev.streak) || 0 : 0;
      const prevAvgIki = prev ? Number(prev.avg_iki_ms) || 0 : 0;

      const nextAttempts = prevAttempts + 1;
      const nextClean = prevClean + (hadError ? 0 : 1);
      const nextMistakes = prevMistakes + (hadError ? 1 : 0);
      const nextStreak = hadError ? 0 : prevStreak + 1;

      const rawIki = Number(wr.avgIkiMs);
      const nextAvgIki =
        Number.isFinite(rawIki) && rawIki >= 15 && rawIki <= 2000
          ? prevAvgIki > 0
            ? Math.round(prevAvgIki * 0.7 + rawIki * 0.3)
            : Math.round(rawIki)
          : prevAvgIki;

      const nextReviewAt = hadError
        ? nowIso
        : new Date(nowMs + SRS_INTERVAL_DAYS[Math.min(nextStreak, SRS_INTERVAL_DAYS.length - 1)] * 86400000).toISOString();

      upsertProgress.run(
        wordRow.id,
        wordRow.dictionary_id,
        nextAttempts,
        nextClean,
        nextMistakes,
        nextStreak,
        nextAvgIki,
        nowIso,
        nextReviewAt
      );

      if (hadError) {
        upsertMistake.run(wordRow.id, wordRow.dictionary_id);
      } else {
        const m = getMistake.get(wordRow.id);
        if (m) {
          if (m.mistake_count <= 1) {
            deleteMistake.run(wordRow.id);
          } else {
            decrementMistake.run(wordRow.id);
          }
        }
      }
    }

    const upsertKeyStat = db.prepare(`
      INSERT INTO key_stats (dictionary_id, expected_key, actual_key, is_error, count)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(dictionary_id, expected_key, actual_key, is_error) DO UPDATE SET
        count = count + excluded.count
    `);
    const upsertDailyKeyStat = db.prepare(`
      INSERT INTO daily_key_stats (stat_date, dictionary_id, expected_key, actual_key, is_error, count, sum_iki_ms, iki_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(stat_date, dictionary_id, expected_key, actual_key, is_error) DO UPDATE SET
        count = count + excluded.count,
        sum_iki_ms = sum_iki_ms + excluded.sum_iki_ms,
        iki_count = iki_count + excluded.iki_count
    `);

    const statDate =
      typeof payload.statDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.statDate.trim())
        ? payload.statDate.trim()
        : new Date().toISOString().slice(0, 10);

    const aggregated = new Map();
    for (const ev of keyEvents) {
      const expected = String(ev.expectedKey ?? '').toLowerCase();
      const actual = String(ev.actualKey ?? '').toLowerCase();
      if (!expected || expected.length > 8 || actual.length > 8) continue;
      const isError = ev.isError ? 1 : 0;
      const rawIki = Number(ev.ikiMs);
      const validIki = Number.isFinite(rawIki) && rawIki >= 15 && rawIki <= 2000 ? Math.round(rawIki) : 0;
      const mapKey = `${expected}\0${actual}\0${isError}`;
      const prev = aggregated.get(mapKey);
      if (prev) {
        prev.count += 1;
        if (validIki > 0) {
          prev.sumIkiMs += validIki;
          prev.ikiCount += 1;
        }
      } else {
        aggregated.set(mapKey, {
          expected,
          actual,
          isError,
          count: 1,
          sumIkiMs: validIki,
          ikiCount: validIki > 0 ? 1 : 0,
        });
      }
    }

    for (const item of aggregated.values()) {
      upsertKeyStat.run(dict.id, item.expected, item.actual, item.isError, item.count);
      upsertDailyKeyStat.run(
        statDate,
        dict.id,
        item.expected,
        item.actual,
        item.isError,
        item.count,
        item.sumIkiMs,
        item.ikiCount
      );
    }

    return {
      sessionId: Number(insertSession.lastInsertRowid),
      progress: getDictionaryProgress(dict.id, db, nowIso),
    };
  });

  writeProfileSnapshot(db);
  return result;
}

export function getOverviewStats() {
  const db = getDb();
  const totals = db
    .prepare(`
      SELECT
        COUNT(*) AS sessionCount,
        COALESCE(AVG(wpm), 0) AS avgWpm,
        COALESCE(MAX(wpm), 0) AS bestWpm,
        COALESCE(AVG(accuracy), 0) AS avgAccuracy,
        COALESCE(SUM(duration_ms), 0) AS totalDurationMs,
        COALESCE(SUM(total_chars), 0) AS totalChars
      FROM sessions
    `)
    .get();

  const mistakeTotal = db.prepare('SELECT COUNT(*) AS cnt FROM mistakes').get().cnt;

  const recentSessions = db
    .prepare(`
      SELECT
        s.id,
        d.slug AS dictionarySlug,
        d.name AS dictionaryName,
        d.language,
        s.chapter_index AS chapterIndex,
        s.chapter_size AS chapterSize,
        s.mode,
        s.wpm,
        s.accuracy,
        s.duration_ms AS durationMs,
        s.total_chars AS totalChars,
        s.error_count AS errorCount,
        s.created_at AS createdAt
      FROM sessions s
      JOIN dictionaries d ON d.id = s.dictionary_id
      ORDER BY s.id DESC
      LIMIT 20
    `)
    .all();

  return {
    summary: {
      sessionCount: Number(totals.sessionCount),
      avgWpm: Math.round(Number(totals.avgWpm) * 10) / 10,
      bestWpm: Math.round(Number(totals.bestWpm)),
      avgAccuracy: Math.round(Number(totals.avgAccuracy) * 10) / 10,
      totalDurationMs: Number(totals.totalDurationMs),
      totalChars: Number(totals.totalChars),
      mistakeCount: Number(mistakeTotal),
    },
    recentSessions,
  };
}

export function getHeatmapStats({ dictionarySlug, language } = {}) {
  const db = getDb();
  const conditions = [];
  const params = [];

  if (dictionarySlug) {
    conditions.push('d.slug = ?');
    params.push(dictionarySlug);
  }
  if (language) {
    conditions.push('d.language = ?');
    params.push(language.toLowerCase());
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const perKeyRows = db
    .prepare(`
      SELECT
        ks.expected_key AS key,
        SUM(ks.count) AS total,
        SUM(CASE WHEN ks.is_error = 1 THEN ks.count ELSE 0 END) AS errors
      FROM key_stats ks
      JOIN dictionaries d ON d.id = ks.dictionary_id
      ${where}
      GROUP BY ks.expected_key
      ORDER BY errors DESC, total DESC
    `)
    .all(...params);

  let scopeLanguage = 'all';
  if (language) {
    scopeLanguage = language.toLowerCase();
  } else if (dictionarySlug) {
    const dictRow = getDictionaryBySlug(dictionarySlug);
    if (dictRow) scopeLanguage = dictRow.language;
  }

  const alphabet = getAlphabetForLanguage(scopeLanguage);

  // Compute corpus letter counts within the same scope
  const corpusWordRows = db
    .prepare(`
      SELECT w.text
      FROM words w
      JOIN dictionaries d ON d.id = w.dictionary_id
      ${where}
    `)
    .all(...params);

  const corpusCounts = new Map();
  for (const row of corpusWordRows) {
    const txt = String(row.text || '').toLowerCase();
    for (const ch of txt) {
      if (ch >= 'a' && ch <= 'z') {
        corpusCounts.set(ch, (corpusCounts.get(ch) || 0) + 1);
      }
    }
  }

  const rawByKey = new Map();
  let globalHits = 0;
  let globalErrors = 0;
  for (const r of perKeyRows) {
    const k = String(r.key || '').toLowerCase();
    const total = Number(r.total);
    const errors = Number(r.errors);
    rawByKey.set(k, { key: k, total, errors });
    if (k.length === 1 && k >= 'a' && k <= 'z') {
      globalHits += total;
      globalErrors += errors;
    }
  }

  const rawGlobalErrorRate = globalHits > 0 ? globalErrors / globalHits : 0;
  const p0 = Math.max(0.03, Math.min(0.12, globalHits > 0 ? rawGlobalErrorRate : 0.05));
  const MIN_CONFIDENT_SAMPLES = 15;
  const PRIOR_M = 12;

  const avgWpmRow = db.prepare('SELECT COALESCE(AVG(wpm), 0) AS avgWpm FROM sessions').get();
  const avgWpm = Number(avgWpmRow?.avgWpm || 0);
  const pacePresets = computePacePresets(avgWpm);

  // Silently blend time-decayed daily_key_stats into diagnosis scoring (no UI filter clutter)
  const dailyRows = db
    .prepare(`
      SELECT dks.stat_date, dks.expected_key, dks.is_error, dks.count, dks.sum_iki_ms, dks.iki_count
      FROM daily_key_stats dks
      JOIN dictionaries d ON d.id = dks.dictionary_id
      ${where}
    `)
    .all(...params);
  const realKeyProfile = computeRealPracticeKeyProfile({
    dailyRows,
    lifetimeRows: perKeyRows,
    targetIkiMs: pacePresets.recommended,
  });

  const alphaLetters = 'abcdefghijklmnopqrstuvwxyz'.split('');
  let maxTotal = 1;
  for (const ch of alphaLetters) {
    const entry = rawByKey.get(ch);
    if (entry && entry.total > maxTotal) maxTotal = entry.total;
  }

  const keys = [];
  const letterStats = [];

  for (const ch of alphaLetters) {
    const entry = rawByKey.get(ch);
    const total = entry ? entry.total : 0;
    const errors = entry ? entry.errors : 0;
    const errorRate = total > 0 ? Math.round((errors / total) * 1000) / 10 : 0;
    const inAlphabet = alphabet.has(ch) || total > 0;
    const rp = realKeyProfile.get(ch);
    const effectiveErrors =
      rp && rp.alpha > 0 && total >= MIN_CONFIDENT_SAMPLES
        ? (rp.blendedErrorRate / 100) * total
        : errors;
    const smoothedErrorRate =
      total > 0 ? Math.round(((effectiveErrors + PRIOR_M * p0) / (total + PRIOR_M)) * 1000) / 10 : 0;
    const confidence = Math.round(Math.min(1, total / MIN_CONFIDENT_SAMPLES) * 100) / 100;
    const freqWeight = 0.55 + 0.45 * Math.sqrt(total / maxTotal);
    const riskScore =
      total === 0
        ? 0
        : Math.min(
            100,
            Math.max(
              0,
              Math.round(
                (Math.max(0, smoothedErrorRate - 1.5) / 11) *
                  100 *
                  freqWeight *
                  (0.45 + 0.55 * confidence)
              )
            )
          );

    const effectiveDiagRate = rp && rp.alpha >= 0.5 ? rp.blendedErrorRate : errorRate;
    let bucket = 'steady';
    if (!inAlphabet) {
      bucket = 'not_applicable';
    } else if (total < MIN_CONFIDENT_SAMPLES) {
      bucket = errors > 0 ? 'low_sample_error' : 'blind_spot';
    } else {
      bucket =
        (errors >= 2 && effectiveDiagRate >= 4.0) || (errors >= 1 && effectiveDiagRate >= 6.0)
          ? 'priority'
          : 'steady';
    }

    const stat = {
      key: ch,
      total,
      errors,
      errorRate,
      smoothedErrorRate,
      confidence,
      riskScore,
      bucket,
      corpusCount: corpusCounts.get(ch) || 0,
      inAlphabet,
    };
    keys.push(stat);
    letterStats.push(stat);
  }

  // Append non-alpha keys (e.g. space) so existing heatmap displays remain intact
  for (const [k, entry] of rawByKey.entries()) {
    if (k.length === 1 && k >= 'a' && k <= 'z') continue;
    const { total, errors } = entry;
    const errorRate = total > 0 ? Math.round((errors / total) * 1000) / 10 : 0;
    const smoothedErrorRate =
      total > 0 ? Math.round(((errors + PRIOR_M * p0) / (total + PRIOR_M)) * 1000) / 10 : 0;
    const confidence = Math.round(Math.min(1, total / MIN_CONFIDENT_SAMPLES) * 100) / 100;
    const bucket =
      total < MIN_CONFIDENT_SAMPLES
        ? errors > 0
          ? 'low_sample_error'
          : 'blind_spot'
        : errors >= 2 && errorRate >= 4.0
        ? 'priority'
        : 'steady';
    keys.push({
      key: k,
      total,
      errors,
      errorRate,
      smoothedErrorRate,
      confidence,
      riskScore: bucket === 'priority' ? Math.min(100, Math.round(errorRate * 4)) : 0,
      bucket,
      corpusCount: 0,
      inAlphabet: true,
    });
  }

  const buckets = {
    priority: letterStats
      .filter((s) => s.bucket === 'priority')
      .sort((a, b) => b.riskScore - a.riskScore || b.errorRate - a.errorRate || b.total - a.total),
    lowSampleError: letterStats
      .filter((s) => s.bucket === 'low_sample_error')
      .sort((a, b) => b.errors - a.errors || b.errorRate - a.errorRate || b.total - a.total),
    steady: letterStats
      .filter((s) => s.bucket === 'steady')
      .sort((a, b) => b.total - a.total || a.errorRate - b.errorRate),
    blindSpot: letterStats
      .filter((s) => s.bucket === 'blind_spot')
      .sort((a, b) => a.total - b.total || a.corpusCount - b.corpusCount),
  };

  const recommended = [];
  for (const s of buckets.priority) {
    if (recommended.length >= 5) break;
    recommended.push(s.key);
  }
  if (recommended.length < 3) {
    for (const s of buckets.lowSampleError) {
      if (recommended.length >= 5) break;
      recommended.push(s.key);
    }
  }
  if (recommended.length === 0) {
    const fallbackBlind = buckets.blindSpot
      .slice()
      .sort((a, b) => b.corpusCount - a.corpusCount)
      .slice(0, 4);
    for (const s of fallbackBlind) {
      recommended.push(s.key);
    }
  }

  const confusionWhere = where
    ? `${where} AND ks.is_error = 1 AND ks.actual_key != ''`
    : `WHERE ks.is_error = 1 AND ks.actual_key != ''`;

  const confusionPairs = db
    .prepare(`
      SELECT
        ks.expected_key AS expected,
        ks.actual_key AS actual,
        SUM(ks.count) AS count
      FROM key_stats ks
      JOIN dictionaries d ON d.id = ks.dictionary_id
      ${confusionWhere}
      GROUP BY ks.expected_key, ks.actual_key
      ORDER BY count DESC
      LIMIT 15
    `)
    .all(...params)
    .map((r) => ({
      expected: r.expected,
      actual: r.actual,
      count: Number(r.count),
    }));

  const languages = db
    .prepare('SELECT DISTINCT language FROM dictionaries ORDER BY language ASC')
    .all()
    .map((r) => r.language);

  return {
    keys,
    confusionPairs,
    languages,
    buckets,
    recommendedTargets: recommended,
    meta: {
      minConfidentSamples: MIN_CONFIDENT_SAMPLES,
      globalErrorRate: Math.round(rawGlobalErrorRate * 1000) / 10,
      avgWpm: Math.round(avgWpm * 10) / 10,
      recommendedIntervalMs: pacePresets.recommended,
      scopeLanguage,
    },
  };
}

export function generateDrillPlan({
  targetKeys,
  language,
  dictionarySlug,
  pacePreset = 'recommended',
  manualSelection = false,
  count = 12,
} = {}) {
  const db = getDb();
  const avgWpmRow = db.prepare('SELECT COALESCE(AVG(wpm), 0) AS avgWpm FROM sessions').get();
  const avgWpm = Math.round(Number(avgWpmRow?.avgWpm || 0) * 10) / 10;

  let resolvedLang =
    typeof language === 'string' && language.trim() ? language.trim().toLowerCase() : '';
  const cleanSlug =
    typeof dictionarySlug === 'string' && dictionarySlug.trim() ? dictionarySlug.trim() : '';

  if (cleanSlug && !resolvedLang) {
    const dict = getDictionaryBySlug(cleanSlug);
    if (dict) resolvedLang = dict.language;
  }
  if (!['en', 'pinyin', 'romaji'].includes(resolvedLang)) {
    resolvedLang = 'en';
  }

  const activePreset = ['relaxed', 'recommended', 'advanced', 'sprint'].includes(pacePreset)
    ? pacePreset
    : 'recommended';
  const pacePresets = computePacePresets(avgWpm);
  const currentIntervalLimitMs = pacePresets[activePreset];

  const normalizedTargets = [];
  const targetSeen = new Set();
  for (const raw of Array.isArray(targetKeys) ? targetKeys : []) {
    const ch = String(raw || '').toLowerCase().trim();
    if (/^[a-z]$/.test(ch) && !targetSeen.has(ch)) {
      targetSeen.add(ch);
      normalizedTargets.push(ch);
    }
  }
  if (normalizedTargets.length === 0) {
    normalizedTargets.push('t', 'n', 'i', 'a');
  }

  const scopeConditions = [];
  const scopeParams = [];
  if (cleanSlug) {
    scopeConditions.push('d.slug = ?');
    scopeParams.push(cleanSlug);
  } else {
    scopeConditions.push('d.language = ?');
    scopeParams.push(resolvedLang);
  }
  const scopeWhere = `WHERE ${scopeConditions.join(' AND ')}`;

  const corpusWords = db
    .prepare(`
      SELECT w.text
      FROM words w
      JOIN dictionaries d ON d.id = w.dictionary_id
      ${scopeWhere}
    `)
    .all(...scopeParams)
    .map((r) => r.text);

  const confusionPairs = db
    .prepare(`
      SELECT
        ks.expected_key AS expected,
        ks.actual_key AS actual,
        SUM(ks.count) AS count
      FROM key_stats ks
      JOIN dictionaries d ON d.id = ks.dictionary_id
      ${scopeWhere} AND ks.is_error = 1 AND ks.actual_key != ''
      GROUP BY ks.expected_key, ks.actual_key
      ORDER BY count DESC
      LIMIT 30
    `)
    .all(...scopeParams)
    .map((r) => ({
      expected: r.expected,
      actual: r.actual,
      count: Number(r.count),
    }));

  const lifetimeRows = db
    .prepare(`
      SELECT
        ks.expected_key AS key,
        SUM(ks.count) AS total,
        SUM(CASE WHEN ks.is_error = 1 THEN ks.count ELSE 0 END) AS errors
      FROM key_stats ks
      JOIN dictionaries d ON d.id = ks.dictionary_id
      ${scopeWhere}
      GROUP BY ks.expected_key
    `)
    .all(...scopeParams);

  const dailyRows = db
    .prepare(`
      SELECT dks.stat_date, dks.expected_key, dks.is_error, dks.count, dks.sum_iki_ms, dks.iki_count
      FROM daily_key_stats dks
      JOIN dictionaries d ON d.id = dks.dictionary_id
      ${scopeWhere}
    `)
    .all(...scopeParams);

  const drillEvents = db
    .prepare(`
      SELECT *
      FROM (
        SELECT * FROM drill_chunk_events
        WHERE language = ?
        ORDER BY recorded_at DESC, id DESC
        LIMIT 1500
      )
      ORDER BY recorded_at ASC, id ASC
    `)
    .all(resolvedLang);

  const realKeyProfile = computeRealPracticeKeyProfile({
    dailyRows,
    lifetimeRows,
    targetIkiMs: currentIntervalLimitMs,
  });

  const reviewAnalysis = analyzeDrillReviewCandidates({
    events: drillEvents,
    realKeyProfile,
    currentIntervalLimitMs,
    targetKeys: normalizedTargets,
  });

  const desiredCount = Math.max(4, Math.min(30, Number(count) || 12));
  const maxReviewSlots = Math.min(Math.round(desiredCount * 0.4), reviewAnalysis.candidates.length);
  const pickedReviews = [];

  if (maxReviewSlots > 0) {
    if (manualSelection) {
      const targetAligned = reviewAnalysis.candidates.filter((c) => c.targetHits.length > 0);
      for (const c of targetAligned) {
        if (pickedReviews.length >= maxReviewSlots) break;
        pickedReviews.push(c);
      }
      if (pickedReviews.length < maxReviewSlots) {
        const pickedSet = new Set(pickedReviews.map((c) => c.text));
        let urgentAdded = 0;
        for (const c of reviewAnalysis.candidates) {
          if (pickedReviews.length >= maxReviewSlots || urgentAdded >= 2) break;
          if (!pickedSet.has(c.text) && c.reviewPriority >= 65) {
            pickedReviews.push(c);
            pickedSet.add(c.text);
            urgentAdded += 1;
          }
        }
      }
    } else {
      for (const c of reviewAnalysis.candidates) {
        if (pickedReviews.length >= maxReviewSlots) break;
        pickedReviews.push(c);
      }
    }
  }

  const excludeTexts = new Set(pickedReviews.map((c) => c.text));

  const curatedChunks = db
    .prepare('SELECT text FROM drill_chunks WHERE language = ? AND enabled = 1 ORDER BY id ASC')
    .all(resolvedLang)
    .map((r) => r.text);

  const freshCount = Math.max(0, desiredCount - pickedReviews.length);
  const { chunks: freshChunks, matchedConfusionPairs } = generateDrillChunks({
    targetKeys: normalizedTargets,
    language: resolvedLang,
    corpusWords,
    confusionPairs,
    curatedChunks,
    excludeTexts,
    cooldownTexts: reviewAnalysis.cooldownSet,
    count: freshCount,
  });

  const pairSet = new Set(matchedConfusionPairs);
  const reviewChunks = pickedReviews.map((r, idx) => {
    let bestPair = null;
    for (const cp of confusionPairs) {
      const exp = String(cp.expected || '').toLowerCase();
      const act = String(cp.actual || '').toLowerCase();
      if (exp && act && exp !== act && r.text.includes(exp) && r.text.includes(act)) {
        bestPair = `${exp.toUpperCase()}→${act.toUpperCase()}`;
        pairSet.add(bestPair);
        break;
      }
    }
    return {
      id: `drill-rev-${resolvedLang}-${r.text}-${idx}`,
      text: r.text,
      targetHits: r.targetHits.length > 0 ? r.targetHits : [r.text[0]],
      confusionPair: bestPair,
      source: r.source,
      isReview: true,
      reviewPriority: r.reviewPriority,
      reviewReasons: r.reviewReasons,
    };
  });

  const taggedFreshChunks = freshChunks.map((c) => ({
    ...c,
    isReview: false,
    reviewPriority: 0,
    reviewReasons: [],
  }));

  const finalChunks = shuffleWithSpacing([...reviewChunks, ...taggedFreshChunks]);

  return {
    language: resolvedLang,
    dictionarySlug: cleanSlug,
    targetKeys: normalizedTargets,
    chunks: finalChunks,
    pacePresets,
    recommendedPreset: 'recommended',
    avgWpm,
    matchedConfusionPairs: Array.from(pairSet),
    reviewMixCount: pickedReviews.length,
    totalReviewDue: reviewAnalysis.dueCount,
  };
}

function parseDrillChunkRow(row) {
  return {
    id: Number(row.id),
    language: row.language,
    text: row.text,
    origin: row.origin === 'custom' ? 'custom' : 'curated',
    enabled: Boolean(row.enabled),
    createdAt: row.created_at,
  };
}

export function listDrillChunks({ language } = {}) {
  const db = getDb();
  const cleanLang =
    typeof language === 'string' && ['en', 'pinyin', 'romaji'].includes(language.trim().toLowerCase())
      ? language.trim().toLowerCase()
      : null;

  const rows = cleanLang
    ? db
        .prepare('SELECT * FROM drill_chunks WHERE language = ? AND enabled = 1 ORDER BY origin DESC, text ASC')
        .all(cleanLang)
    : db
        .prepare('SELECT * FROM drill_chunks WHERE enabled = 1 ORDER BY language ASC, origin DESC, text ASC')
        .all();

  const chunks = rows.map(parseDrillChunkRow);
  const byLanguage = { en: 0, pinyin: 0, romaji: 0 };
  let curated = 0;
  let custom = 0;
  for (const c of chunks) {
    if (c.origin === 'custom') custom += 1;
    else curated += 1;
    if (c.language in byLanguage) byLanguage[c.language] += 1;
  }

  return {
    chunks,
    summary: {
      total: chunks.length,
      curated,
      custom,
      byLanguage,
    },
  };
}

export function addDrillChunk({ language, text } = {}) {
  const db = getDb();
  const lang = String(language || '').trim().toLowerCase();
  if (!['en', 'pinyin', 'romaji'].includes(lang)) {
    return { error: '语言必须是 en、pinyin 或 romaji' };
  }
  const cleanText = String(text || '').trim().toLowerCase();
  if (!/^[a-z]{3,5}$/.test(cleanText)) {
    return { error: '词根块必须是 3 到 5 位纯小写英文字母' };
  }

  const existing = db
    .prepare('SELECT * FROM drill_chunks WHERE language = ? AND text = ?')
    .get(lang, cleanText);

  if (existing) {
    if (existing.enabled) {
      return { error: `词根 "${cleanText}" 已存在于 ${lang} 词根库中`, conflict: true };
    }
    db.prepare('UPDATE drill_chunks SET enabled = 1 WHERE id = ?').run(existing.id);
    const updated = db.prepare('SELECT * FROM drill_chunks WHERE id = ?').get(existing.id);
    writeProfileSnapshot(db);
    return { chunk: parseDrillChunkRow(updated) };
  }

  const res = db
    .prepare(`
      INSERT INTO drill_chunks (language, text, origin, enabled)
      VALUES (?, ?, 'custom', 1)
    `)
    .run(lang, cleanText);
  const created = db
    .prepare('SELECT * FROM drill_chunks WHERE id = ?')
    .get(Number(res.lastInsertRowid));
  writeProfileSnapshot(db);
  return { chunk: parseDrillChunkRow(created) };
}

export function deleteDrillChunk(id) {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM drill_chunks WHERE id = ?').get(Number(id));
  if (!existing) return false;
  if (existing.origin === 'custom') {
    db.prepare('DELETE FROM drill_chunks WHERE id = ?').run(existing.id);
  } else {
    db.prepare('UPDATE drill_chunks SET enabled = 0 WHERE id = ?').run(existing.id);
  }
  writeProfileSnapshot(db);
  return true;
}

export function getDrillOverview({ language, pacePreset = 'recommended' } = {}) {
  const db = getDb();
  const lang =
    typeof language === 'string' && ['en', 'pinyin', 'romaji'].includes(language.trim().toLowerCase())
      ? language.trim().toLowerCase()
      : 'en';

  const heatmap = getHeatmapStats({ language: lang });
  const pacePresets = computePacePresets(heatmap.meta.avgWpm);
  const activePreset = ['relaxed', 'recommended', 'advanced', 'sprint'].includes(pacePreset)
    ? pacePreset
    : 'recommended';
  const currentIntervalLimitMs = pacePresets[activePreset];

  const chunkCounts = db
    .prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN origin = 'custom' THEN 1 ELSE 0 END) AS custom,
        SUM(CASE WHEN origin = 'curated' THEN 1 ELSE 0 END) AS curated
      FROM drill_chunks
      WHERE language = ? AND enabled = 1
    `)
    .get(lang);

  const telemetryRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM drill_chunk_events WHERE language = ?')
    .get(lang);
  const sessionRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM drill_sessions WHERE language = ?')
    .get(lang);

  const dailyRows = db
    .prepare(`
      SELECT dks.stat_date, dks.expected_key, dks.is_error, dks.count, dks.sum_iki_ms, dks.iki_count
      FROM daily_key_stats dks
      JOIN dictionaries d ON d.id = dks.dictionary_id
      WHERE d.language = ?
    `)
    .all(lang);

  const drillEvents = db
    .prepare(`
      SELECT *
      FROM (
        SELECT * FROM drill_chunk_events
        WHERE language = ?
        ORDER BY recorded_at DESC, id DESC
        LIMIT 1500
      )
      ORDER BY recorded_at ASC, id ASC
    `)
    .all(lang);

  const realKeyProfile = computeRealPracticeKeyProfile({
    dailyRows,
    lifetimeRows: heatmap.keys,
    targetIkiMs: currentIntervalLimitMs,
  });

  const reviewAnalysis = analyzeDrillReviewCandidates({
    events: drillEvents,
    realKeyProfile,
    currentIntervalLimitMs,
    targetKeys: heatmap.recommendedTargets,
  });

  const recentDrills = listDrillSessions(15);

  return {
    language: lang,
    heatmap,
    pacePresets,
    chunkStats: {
      total: Number(chunkCounts?.total || 0),
      curated: Number(chunkCounts?.curated || 0),
      custom: Number(chunkCounts?.custom || 0),
    },
    telemetryCount: Number(telemetryRow?.cnt || 0),
    sessionCount: Number(sessionRow?.cnt || 0),
    recentDrills,
    reviewSummary: {
      dueCount: reviewAnalysis.dueCount,
      topCandidates: reviewAnalysis.candidates.slice(0, 6).map((c) => ({
        text: c.text,
        reviewPriority: c.reviewPriority,
        reviewReasons: c.reviewReasons,
        emaIkiMs: c.emaIkiMs,
        daysSinceLast: c.daysSinceLast,
      })),
    },
  };
}

function parseDrillSessionRow(row) {
  let targetKeys = [];
  try {
    const parsed = JSON.parse(row.target_keys || '[]');
    if (Array.isArray(parsed)) targetKeys = parsed.map((k) => String(k).toLowerCase());
  } catch {
    targetKeys = [];
  }
  return {
    id: Number(row.id),
    language: row.language,
    dictionarySlug: row.dictionary_slug || '',
    targetKeys,
    pacePreset: row.pace_preset,
    intervalLimitMs: Number(row.interval_limit_ms),
    completedChunks: Number(row.completed_chunks),
    totalAttempts: Number(row.total_attempts),
    initialErrorRate: Number(row.initial_error_rate),
    finalErrorRate: Number(row.final_error_rate),
    avgIkiMs: Number(row.avg_iki_ms),
    onTempoRate: Number(row.on_tempo_rate),
    durationMs: Number(row.duration_ms),
    graduated: Boolean(row.graduated),
    createdAt: row.created_at,
  };
}

export function recordDrillSession(payload = {}) {
  const db = getDb();
  const language =
    ['en', 'pinyin', 'romaji'].includes(String(payload.language || '').toLowerCase())
      ? String(payload.language).toLowerCase()
      : 'en';
  const dictionarySlug =
    typeof payload.dictionarySlug === 'string' ? payload.dictionarySlug.trim().slice(0, 64) : '';
  const targetKeys = Array.isArray(payload.targetKeys)
    ? Array.from(
        new Set(
          payload.targetKeys
            .map((k) => String(k || '').toLowerCase().trim())
            .filter((k) => /^[a-z]$/.test(k))
        )
      )
    : [];
  const pacePreset = ['relaxed', 'recommended', 'advanced', 'sprint'].includes(payload.pacePreset)
    ? payload.pacePreset
    : 'recommended';
  const intervalLimitMs = Math.max(80, Math.min(2000, Math.round(Number(payload.intervalLimitMs) || 350)));
  const completedChunks = Math.max(0, Math.round(Number(payload.completedChunks) || 0));
  const totalAttempts = Math.max(0, Math.round(Number(payload.totalAttempts) || 0));
  const initialErrorRate = Math.max(0, Math.min(100, Math.round((Number(payload.initialErrorRate) || 0) * 10) / 10));
  const finalErrorRate = Math.max(0, Math.min(100, Math.round((Number(payload.finalErrorRate) || 0) * 10) / 10));
  const avgIkiMs = Math.max(0, Math.round(Number(payload.avgIkiMs) || 0));
  const onTempoRate = Math.max(0, Math.min(100, Math.round((Number(payload.onTempoRate) || 0) * 10) / 10));
  const durationMs = Math.max(0, Math.round(Number(payload.durationMs) || 0));
  const graduated = payload.graduated ? 1 : 0;
  const attemptEvents = Array.isArray(payload.attemptEvents) ? payload.attemptEvents : [];
  const targetKeysJson = JSON.stringify(targetKeys);

  // Strictly isolated: only writes to drill_sessions & drill_chunk_events, never to sessions/key_stats/mistakes.
  const drillSessionId = runInTransaction(db, () => {
    const res = db
      .prepare(`
        INSERT INTO drill_sessions (
          language, dictionary_slug, target_keys, pace_preset, interval_limit_ms,
          completed_chunks, total_attempts, initial_error_rate, final_error_rate,
          avg_iki_ms, on_tempo_rate, duration_ms, graduated
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        language,
        dictionarySlug,
        targetKeysJson,
        pacePreset,
        intervalLimitMs,
        completedChunks,
        totalAttempts,
        initialErrorRate,
        finalErrorRate,
        avgIkiMs,
        onTempoRate,
        durationMs,
        graduated
      );
    const sid = Number(res.lastInsertRowid);

    if (attemptEvents.length > 0) {
      const insertEvent = db.prepare(`
        INSERT INTO drill_chunk_events (
          drill_session_id, language, chunk_text, source, target_keys,
          had_error, timed_out, error_keys, total_keys,
          avg_iki_ms, max_iki_ms, interval_limit_ms, passed, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const ev of attemptEvents) {
        if (!ev || typeof ev !== 'object') continue;
        const chunkText = String(ev.chunkText || '').trim().toLowerCase();
        if (!/^[a-z]{3,8}$/.test(chunkText)) continue;
        const source = ev.source === 'corpus' ? 'corpus' : 'root';
        const recordedAt =
          typeof ev.recordedAt === 'string' && ev.recordedAt.trim()
            ? ev.recordedAt.trim()
            : new Date().toISOString();
        insertEvent.run(
          sid,
          language,
          chunkText,
          source,
          targetKeysJson,
          ev.hadError ? 1 : 0,
          ev.timedOut ? 1 : 0,
          Math.max(0, Math.round(Number(ev.errorKeys) || 0)),
          Math.max(0, Math.round(Number(ev.totalKeys) || 0)),
          Math.max(0, Math.round(Number(ev.avgIkiMs) || 0)),
          Math.max(0, Math.round(Number(ev.maxIkiMs) || 0)),
          intervalLimitMs,
          ev.passed ? 1 : 0,
          recordedAt
        );
      }
    }

    return sid;
  });

  const row = db
    .prepare('SELECT * FROM drill_sessions WHERE id = ?')
    .get(drillSessionId);
  writeProfileSnapshot(db);
  return {
    drillSessionId,
    session: parseDrillSessionRow(row),
  };
}

export function listDrillSessions(limit = 20) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
  return db
    .prepare('SELECT * FROM drill_sessions ORDER BY id DESC LIMIT ?')
    .all(safeLimit)
    .map(parseDrillSessionRow);
}

export function getMistakes({ dictionarySlug } = {}) {
  const db = getDb();
  const where = dictionarySlug ? 'WHERE d.slug = ?' : '';
  const params = dictionarySlug ? [dictionarySlug] : [];

  return db
    .prepare(`
      SELECT
        w.id,
        w.dictionary_id AS dictionaryId,
        d.slug AS dictionarySlug,
        d.name AS dictionaryName,
        d.language,
        w.text,
        w.display,
        w.phonetic,
        w.translation,
        w.tags,
        m.mistake_count AS mistakeCount,
        m.last_mistake_at AS lastMistakeAt
      FROM mistakes m
      JOIN words w ON w.id = m.word_id
      JOIN dictionaries d ON d.id = m.dictionary_id
      ${where}
      ORDER BY m.mistake_count DESC, m.last_mistake_at DESC
    `)
    .all(...params)
    .map((r) => ({
      id: r.id,
      dictionaryId: r.dictionaryId,
      dictionarySlug: r.dictionarySlug,
      dictionaryName: r.dictionaryName,
      language: r.language,
      text: r.text,
      display: r.display || '',
      phonetic: r.phonetic || '',
      translation: r.translation || '',
      tags: JSON.parse(r.tags || '[]'),
      mistakeCount: Number(r.mistakeCount),
      lastMistakeAt: r.lastMistakeAt,
    }));
}

export function deleteMistakeByWordId(wordId) {
  const db = getDb();
  const res = db.prepare('DELETE FROM mistakes WHERE word_id = ?').run(Number(wordId));
  if (res.changes > 0) {
    writeProfileSnapshot(db);
    return true;
  }
  return false;
}

function sanitizePreferenceValue(key, value) {
  switch (key) {
    case 'theme':
      return value === 'light' ? 'light' : value === 'dark' ? 'dark' : undefined;
    case 'soundProfile':
      return ['thocky', 'clicky', 'tactile', 'soft', 'off'].includes(value) ? value : undefined;
    case 'volume': {
      const n = Number(value);
      return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : undefined;
    }
    case 'chapterSize': {
      const n = Number(value);
      return Number.isInteger(n) && n >= 5 && n <= 100 ? n : undefined;
    }
    case 'showPhonetic':
    case 'showTranslation':
    case 'confirmWithEnter':
      return typeof value === 'boolean' ? value : undefined;
    case 'activeSlug':
      return typeof value === 'string' && value.trim() ? value.trim() : undefined;
    case 'drillPacePreset':
      return ['relaxed', 'recommended', 'advanced', 'sprint'].includes(value) ? value : undefined;
    default:
      return undefined;
  }
}

export function getPreferences(customDb = null) {
  const db = customDb || getDb();
  const rows = db.prepare('SELECT key, value FROM preferences').all();
  const prefs = {};
  for (const row of rows) {
    if (!ALLOWED_PREF_KEYS.has(row.key)) continue;
    try {
      const parsed = JSON.parse(row.value);
      const clean = sanitizePreferenceValue(row.key, parsed);
      if (clean !== undefined) prefs[row.key] = clean;
    } catch {
      // ignore corrupted preference entry
    }
  }
  return prefs;
}

export function updatePreferences(patch = {}) {
  const db = getDb();
  if (!patch || typeof patch !== 'object') {
    return getPreferences(db);
  }
  const upsert = db.prepare(`
    INSERT INTO preferences (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = CURRENT_TIMESTAMP
  `);

  runInTransaction(db, () => {
    for (const [key, rawVal] of Object.entries(patch)) {
      if (!ALLOWED_PREF_KEYS.has(key)) continue;
      const clean = sanitizePreferenceValue(key, rawVal);
      if (clean === undefined) continue;
      upsert.run(key, JSON.stringify(clean));
    }
  });

  writeProfileSnapshot(db);
  return getPreferences(db);
}

export function exportProfile(customDb = null) {
  const db = customDb || getDb();
  const preferences = getPreferences(db);

  const sessions = db
    .prepare(`
      SELECT
        d.slug AS dictionarySlug,
        s.chapter_index AS chapterIndex,
        s.chapter_size AS chapterSize,
        s.mode,
        s.wpm,
        s.accuracy,
        s.duration_ms AS durationMs,
        s.total_chars AS totalChars,
        s.error_count AS errorCount,
        s.created_at AS createdAt
      FROM sessions s
      JOIN dictionaries d ON d.id = s.dictionary_id
      ORDER BY s.created_at ASC, s.id ASC
    `)
    .all()
    .map((r) => ({
      dictionarySlug: r.dictionarySlug,
      chapterIndex: Number(r.chapterIndex),
      chapterSize: Number(r.chapterSize),
      mode: VALID_SESSION_MODES.includes(r.mode) ? r.mode : 'smart',
      wpm: Number(r.wpm),
      accuracy: Number(r.accuracy),
      durationMs: Number(r.durationMs),
      totalChars: Number(r.totalChars),
      errorCount: Number(r.errorCount),
      createdAt: r.createdAt,
    }));

  const activeMistakes = db
    .prepare(`
      SELECT
        d.slug AS dictionarySlug,
        w.text AS wordText,
        m.mistake_count AS mistakeCount,
        m.last_mistake_at AS lastMistakeAt
      FROM mistakes m
      JOIN words w ON w.id = m.word_id
      JOIN dictionaries d ON d.id = m.dictionary_id
      ORDER BY d.slug ASC, w.text ASC
    `)
    .all()
    .map((r) => ({
      dictionarySlug: r.dictionarySlug,
      wordText: r.wordText,
      mistakeCount: Number(r.mistakeCount),
      lastMistakeAt: r.lastMistakeAt,
    }));

  const pendingMistakes = db
    .prepare(`
      SELECT
        dictionary_slug AS dictionarySlug,
        word_text AS wordText,
        mistake_count AS mistakeCount,
        last_mistake_at AS lastMistakeAt
      FROM pending_mistakes
      ORDER BY dictionary_slug ASC, word_text ASC
    `)
    .all()
    .map((r) => ({
      dictionarySlug: r.dictionarySlug,
      wordText: r.wordText,
      mistakeCount: Number(r.mistakeCount),
      lastMistakeAt: r.lastMistakeAt,
    }));

  const mistakeMap = new Map();
  for (const m of [...pendingMistakes, ...activeMistakes]) {
    const k = `${m.dictionarySlug}\0${m.wordText}`;
    const prev = mistakeMap.get(k);
    if (!prev || m.mistakeCount > prev.mistakeCount || m.lastMistakeAt > prev.lastMistakeAt) {
      mistakeMap.set(k, m);
    }
  }

  const keyStats = db
    .prepare(`
      SELECT
        d.slug AS dictionarySlug,
        ks.expected_key AS expectedKey,
        ks.actual_key AS actualKey,
        ks.is_error AS isError,
        ks.count
      FROM key_stats ks
      JOIN dictionaries d ON d.id = ks.dictionary_id
      ORDER BY d.slug ASC, ks.expected_key ASC, ks.actual_key ASC, ks.is_error ASC
    `)
    .all()
    .map((r) => ({
      dictionarySlug: r.dictionarySlug,
      expectedKey: r.expectedKey,
      actualKey: r.actualKey,
      isError: Boolean(r.isError),
      count: Number(r.count),
    }));

  const drillSessions = db
    .prepare('SELECT * FROM drill_sessions ORDER BY created_at ASC, id ASC')
    .all()
    .map((r) => {
      const parsed = parseDrillSessionRow(r);
      return {
        language: parsed.language,
        dictionarySlug: parsed.dictionarySlug,
        targetKeys: parsed.targetKeys,
        pacePreset: parsed.pacePreset,
        intervalLimitMs: parsed.intervalLimitMs,
        completedChunks: parsed.completedChunks,
        totalAttempts: parsed.totalAttempts,
        initialErrorRate: parsed.initialErrorRate,
        finalErrorRate: parsed.finalErrorRate,
        avgIkiMs: parsed.avgIkiMs,
        onTempoRate: parsed.onTempoRate,
        durationMs: parsed.durationMs,
        graduated: parsed.graduated,
        createdAt: parsed.createdAt,
      };
    });

  const customDrillChunks = db
    .prepare("SELECT language, text, created_at AS createdAt FROM drill_chunks WHERE origin = 'custom' AND enabled = 1 ORDER BY language ASC, text ASC")
    .all()
    .map((r) => ({
      language: r.language,
      text: r.text,
      createdAt: r.createdAt,
    }));

  const dailyKeyStats = db
    .prepare(`
      SELECT
        d.slug AS dictionarySlug,
        dks.stat_date AS statDate,
        dks.expected_key AS expectedKey,
        dks.actual_key AS actualKey,
        dks.is_error AS isError,
        dks.count,
        dks.sum_iki_ms AS sumIkiMs,
        dks.iki_count AS ikiCount
      FROM daily_key_stats dks
      JOIN dictionaries d ON d.id = dks.dictionary_id
      ORDER BY dks.stat_date ASC, d.slug ASC, dks.expected_key ASC, dks.actual_key ASC, dks.is_error ASC
    `)
    .all()
    .map((r) => ({
      dictionarySlug: r.dictionarySlug,
      statDate: r.statDate,
      expectedKey: r.expectedKey,
      actualKey: r.actualKey,
      isError: Boolean(r.isError),
      count: Number(r.count),
      sumIkiMs: Number(r.sumIkiMs),
      ikiCount: Number(r.ikiCount),
    }));

  const drillChunkEvents = db
    .prepare(`
      SELECT *
      FROM (
        SELECT
          language,
          chunk_text AS chunkText,
          source,
          target_keys AS targetKeys,
          had_error AS hadError,
          timed_out AS timedOut,
          error_keys AS errorKeys,
          total_keys AS totalKeys,
          avg_iki_ms AS avgIkiMs,
          max_iki_ms AS maxIkiMs,
          interval_limit_ms AS intervalLimitMs,
          passed,
          recorded_at AS recordedAt
        FROM drill_chunk_events
        ORDER BY recorded_at DESC, id DESC
        LIMIT 1000
      )
      ORDER BY recordedAt ASC
    `)
    .all()
    .map((r) => {
      let targetKeys = [];
      try {
        const parsed = JSON.parse(r.targetKeys || '[]');
        if (Array.isArray(parsed)) targetKeys = parsed;
      } catch {
        targetKeys = [];
      }
      return {
        language: r.language,
        chunkText: r.chunkText,
        source: r.source === 'corpus' ? 'corpus' : 'root',
        targetKeys,
        hadError: Boolean(r.hadError),
        timedOut: Boolean(r.timedOut),
        errorKeys: Number(r.errorKeys),
        totalKeys: Number(r.totalKeys),
        avgIkiMs: Number(r.avgIkiMs),
        maxIkiMs: Number(r.maxIkiMs),
        intervalLimitMs: Number(r.intervalLimitMs),
        passed: Boolean(r.passed),
        recordedAt: r.recordedAt,
      };
    });

  const wordProgress = db
    .prepare(`
      SELECT
        d.slug AS dictionarySlug,
        w.text AS wordText,
        wp.attempts,
        wp.clean_count AS cleanCount,
        wp.mistake_count AS mistakeCount,
        wp.streak,
        wp.avg_iki_ms AS avgIkiMs,
        wp.last_practiced_at AS lastPracticedAt,
        wp.next_review_at AS nextReviewAt
      FROM word_progress wp
      JOIN words w ON w.id = wp.word_id
      JOIN dictionaries d ON d.id = wp.dictionary_id
      ORDER BY d.slug ASC, w.text ASC
    `)
    .all()
    .map((r) => ({
      dictionarySlug: r.dictionarySlug,
      wordText: r.wordText,
      attempts: Number(r.attempts),
      cleanCount: Number(r.cleanCount),
      mistakeCount: Number(r.mistakeCount),
      streak: Number(r.streak),
      avgIkiMs: Number(r.avgIkiMs),
      lastPracticedAt: r.lastPracticedAt,
      nextReviewAt: r.nextReviewAt,
    }));

  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    preferences,
    sessions,
    mistakes: Array.from(mistakeMap.values()),
    keyStats,
    wordProgress,
    drillSessions,
    customDrillChunks,
    dailyKeyStats,
    drillChunkEvents,
  };
}

export function writeProfileSnapshot(customDb = null) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const snapshot = exportProfile(customDb);
    fs.writeFileSync(PROFILE_TMP_PATH, JSON.stringify(snapshot, null, 2), 'utf8');
    fs.renameSync(PROFILE_TMP_PATH, PROFILE_PATH);
    return true;
  } catch (err) {
    console.warn('[profile] 自动写入 profile.json 失败:', err.message);
    return false;
  }
}

export function importProfile(rawProfile, { mode = 'merge' } = {}) {
  let profile = rawProfile;
  if (typeof rawProfile === 'string') {
    try {
      profile = JSON.parse(rawProfile.replace(/^\uFEFF/, ''));
    } catch (err) {
      return { error: `JSON 解析失败: ${err.message}` };
    }
  }

  if (!profile || typeof profile !== 'object') {
    return { error: '档案内容必须是 JSON 对象' };
  }
  if (Number(profile.schemaVersion) !== PROFILE_SCHEMA_VERSION) {
    return {
      error: `不支持的档案版本 schemaVersion: ${String(profile.schemaVersion ?? '缺失')}（当前仅支持 ${PROFILE_SCHEMA_VERSION}）`,
    };
  }
  const sessions = Array.isArray(profile.sessions) ? profile.sessions : [];
  const mistakes = Array.isArray(profile.mistakes) ? profile.mistakes : [];
  const keyStats = Array.isArray(profile.keyStats) ? profile.keyStats : [];
  const wordProgress = Array.isArray(profile.wordProgress) ? profile.wordProgress : [];
  const drillSessions = Array.isArray(profile.drillSessions) ? profile.drillSessions : [];
  const customDrillChunks = Array.isArray(profile.customDrillChunks) ? profile.customDrillChunks : [];
  const dailyKeyStats = Array.isArray(profile.dailyKeyStats) ? profile.dailyKeyStats : [];
  const drillChunkEvents = Array.isArray(profile.drillChunkEvents) ? profile.drillChunkEvents : [];
  const preferences =
    profile.preferences && typeof profile.preferences === 'object' ? profile.preferences : {};

  if (mode !== 'merge' && mode !== 'replace') {
    return { error: `不支持的导入模式: ${mode}` };
  }

  const db = getDb();
  const missingDictionaries = new Set();

  const summary = runInTransaction(db, () => {
    if (mode === 'replace') {
      db.prepare('DELETE FROM preferences').run();
      db.prepare('DELETE FROM sessions').run();
      db.prepare('DELETE FROM mistakes').run();
      db.prepare('DELETE FROM pending_mistakes').run();
      db.prepare('DELETE FROM key_stats').run();
      db.prepare('DELETE FROM daily_key_stats').run();
      db.prepare('DELETE FROM word_progress').run();
      db.prepare('DELETE FROM drill_sessions').run();
      db.prepare('DELETE FROM drill_chunk_events').run();
      db.prepare("DELETE FROM drill_chunks WHERE origin = 'custom'").run();
    }

    const dictIdCache = new Map();
    const findDict = db.prepare('SELECT id FROM dictionaries WHERE slug = ?');
    const resolveDictId = (slug) => {
      if (typeof slug !== 'string' || !slug.trim()) return null;
      const clean = slug.trim();
      if (dictIdCache.has(clean)) return dictIdCache.get(clean);
      const row = findDict.get(clean);
      const id = row ? Number(row.id) : null;
      dictIdCache.set(clean, id);
      if (id === null) missingDictionaries.add(clean);
      return id;
    };

    // 1. Preferences
    let preferencesUpdated = 0;
    const upsertPref = db.prepare(`
      INSERT INTO preferences (key, value, updated_at)
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = CURRENT_TIMESTAMP
    `);
    for (const [key, rawVal] of Object.entries(preferences)) {
      if (!ALLOWED_PREF_KEYS.has(key)) continue;
      const clean = sanitizePreferenceValue(key, rawVal);
      if (clean === undefined) continue;
      upsertPref.run(key, JSON.stringify(clean));
      preferencesUpdated += 1;
    }

    // 2. Sessions (deduplicated)
    let sessionsInserted = 0;
    let sessionsSkipped = 0;
    const checkDupSession = db.prepare(`
      SELECT id FROM sessions
      WHERE dictionary_id = ?
        AND chapter_index = ?
        AND chapter_size = ?
        AND mode = ?
        AND created_at = ?
        AND wpm = ?
        AND total_chars = ?
      LIMIT 1
    `);
    const insertSession = db.prepare(`
      INSERT INTO sessions (dictionary_id, chapter_index, chapter_size, mode, wpm, accuracy, duration_ms, total_chars, error_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of sessions) {
      if (!s || typeof s !== 'object') {
        sessionsSkipped += 1;
        continue;
      }
      const dictId = resolveDictId(s.dictionarySlug);
      if (!dictId) {
        sessionsSkipped += 1;
        continue;
      }
      const chIdx = Number(s.chapterIndex) || 0;
      const chSize = Number(s.chapterSize) || 20;
      const sMode = VALID_SESSION_MODES.includes(s.mode) ? s.mode : 'smart';
      const wpm = Math.max(0, Number(s.wpm) || 0);
      const accuracy = Math.max(0, Math.min(100, Number(s.accuracy) || 0));
      const durationMs = Math.max(0, Math.round(Number(s.durationMs) || 0));
      const totalChars = Math.max(0, Math.round(Number(s.totalChars) || 0));
      const errorCount = Math.max(0, Math.round(Number(s.errorCount) || 0));
      const createdAt =
        typeof s.createdAt === 'string' && s.createdAt.trim()
          ? s.createdAt.trim()
          : new Date().toISOString().replace('T', ' ').slice(0, 19);

      const dup = checkDupSession.get(dictId, chIdx, chSize, sMode, createdAt, wpm, totalChars);
      if (dup) {
        sessionsSkipped += 1;
        continue;
      }
      insertSession.run(dictId, chIdx, chSize, sMode, wpm, accuracy, durationMs, totalChars, errorCount, createdAt);
      sessionsInserted += 1;
    }

    // 3. Mistakes (idempotent MAX merge, with pending fallback)
    let mistakesSynced = 0;
    let mistakesPending = 0;
    const findWord = db.prepare('SELECT id FROM words WHERE dictionary_id = ? AND text = ?');
    const upsertMistake = db.prepare(`
      INSERT INTO mistakes (word_id, dictionary_id, mistake_count, last_mistake_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(word_id) DO UPDATE SET
        mistake_count = MAX(mistake_count, excluded.mistake_count),
        last_mistake_at = MAX(last_mistake_at, excluded.last_mistake_at)
    `);
    const upsertPending = db.prepare(`
      INSERT INTO pending_mistakes (dictionary_slug, word_text, mistake_count, last_mistake_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(dictionary_slug, word_text) DO UPDATE SET
        mistake_count = MAX(mistake_count, excluded.mistake_count),
        last_mistake_at = MAX(last_mistake_at, excluded.last_mistake_at)
    `);
    for (const m of mistakes) {
      if (!m || typeof m !== 'object') continue;
      const slug = typeof m.dictionarySlug === 'string' ? m.dictionarySlug.trim() : '';
      const wordText = typeof m.wordText === 'string' ? m.wordText.trim() : '';
      if (!slug || !wordText) continue;
      const count = Math.max(1, Math.round(Number(m.mistakeCount) || 1));
      const lastAt =
        typeof m.lastMistakeAt === 'string' && m.lastMistakeAt.trim()
          ? m.lastMistakeAt.trim()
          : new Date().toISOString().replace('T', ' ').slice(0, 19);

      const dictId = resolveDictId(slug);
      const word = dictId ? findWord.get(dictId, wordText) : null;
      if (word) {
        upsertMistake.run(word.id, dictId, count, lastAt);
        mistakesSynced += 1;
      } else {
        upsertPending.run(slug, wordText, count, lastAt);
        mistakesPending += 1;
      }
    }

    // 4. Key stats (idempotent MAX merge)
    let keyStatsSynced = 0;
    const upsertKeyStat = db.prepare(`
      INSERT INTO key_stats (dictionary_id, expected_key, actual_key, is_error, count)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(dictionary_id, expected_key, actual_key, is_error) DO UPDATE SET
        count = MAX(count, excluded.count)
    `);
    for (const ks of keyStats) {
      if (!ks || typeof ks !== 'object') continue;
      const dictId = resolveDictId(ks.dictionarySlug);
      if (!dictId) continue;
      const expected = String(ks.expectedKey ?? '').toLowerCase();
      const actual = String(ks.actualKey ?? '').toLowerCase();
      if (!expected || expected.length > 8 || actual.length > 8) continue;
      const isError = ks.isError ? 1 : 0;
      const count = Math.max(1, Math.round(Number(ks.count) || 1));
      upsertKeyStat.run(dictId, expected, actual, isError, count);
      keyStatsSynced += 1;
    }

    // 4b. Word progress (idempotent merge by newer last_practiced_at / higher attempts)
    let wordProgressSynced = 0;
    const getExistingWp = db.prepare(
      'SELECT attempts, last_practiced_at FROM word_progress WHERE word_id = ?'
    );
    const upsertWp = db.prepare(`
      INSERT INTO word_progress (
        word_id, dictionary_id, attempts, clean_count, mistake_count,
        streak, avg_iki_ms, last_practiced_at, next_review_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(word_id) DO UPDATE SET
        attempts = excluded.attempts,
        clean_count = excluded.clean_count,
        mistake_count = excluded.mistake_count,
        streak = excluded.streak,
        avg_iki_ms = excluded.avg_iki_ms,
        last_practiced_at = excluded.last_practiced_at,
        next_review_at = excluded.next_review_at
    `);
    for (const wp of wordProgress) {
      if (!wp || typeof wp !== 'object') continue;
      const slug = typeof wp.dictionarySlug === 'string' ? wp.dictionarySlug.trim() : '';
      const wordText = typeof wp.wordText === 'string' ? wp.wordText.trim() : '';
      if (!slug || !wordText) continue;
      const dictId = resolveDictId(slug);
      const word = dictId ? findWord.get(dictId, wordText) : null;
      if (!word) continue;

      const attempts = Math.max(0, Math.round(Number(wp.attempts) || 0));
      const cleanCount = Math.max(0, Math.round(Number(wp.cleanCount) || 0));
      const mistakeCount = Math.max(0, Math.round(Number(wp.mistakeCount) || 0));
      const streak = Math.max(0, Math.round(Number(wp.streak) || 0));
      const avgIkiMs = Math.max(0, Math.round(Number(wp.avgIkiMs) || 0));
      const lastPracticedAt =
        typeof wp.lastPracticedAt === 'string' && wp.lastPracticedAt.trim()
          ? wp.lastPracticedAt.trim()
          : new Date().toISOString();
      const nextReviewAt =
        typeof wp.nextReviewAt === 'string' && wp.nextReviewAt.trim()
          ? wp.nextReviewAt.trim()
          : lastPracticedAt;

      const prev = getExistingWp.get(word.id);
      if (
        prev &&
        Number(prev.attempts) >= attempts &&
        String(prev.last_practiced_at || '') >= lastPracticedAt
      ) {
        continue;
      }

      upsertWp.run(
        word.id,
        dictId,
        attempts,
        cleanCount,
        mistakeCount,
        streak,
        avgIkiMs,
        lastPracticedAt,
        nextReviewAt
      );
      wordProgressSynced += 1;
    }

    // 5. Drill sessions (deduplicated)
    let drillSessionsInserted = 0;
    let drillSessionsSkipped = 0;
    const checkDupDrill = db.prepare(`
      SELECT id FROM drill_sessions
      WHERE language = ?
        AND target_keys = ?
        AND created_at = ?
        AND completed_chunks = ?
        AND duration_ms = ?
      LIMIT 1
    `);
    const insertDrill = db.prepare(`
      INSERT INTO drill_sessions (
        language, dictionary_slug, target_keys, pace_preset, interval_limit_ms,
        completed_chunks, total_attempts, initial_error_rate, final_error_rate,
        avg_iki_ms, on_tempo_rate, duration_ms, graduated, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const ds of drillSessions) {
      if (!ds || typeof ds !== 'object') {
        drillSessionsSkipped += 1;
        continue;
      }
      const dLang = ['en', 'pinyin', 'romaji'].includes(String(ds.language || '').toLowerCase())
        ? String(ds.language).toLowerCase()
        : 'en';
      const dSlug = typeof ds.dictionarySlug === 'string' ? ds.dictionarySlug.trim().slice(0, 64) : '';
      const dKeys = Array.isArray(ds.targetKeys)
        ? Array.from(
            new Set(
              ds.targetKeys
                .map((k) => String(k || '').toLowerCase().trim())
                .filter((k) => /^[a-z]$/.test(k))
            )
          )
        : [];
      const dKeysJson = JSON.stringify(dKeys);
      const dPreset = ['relaxed', 'recommended', 'advanced', 'sprint'].includes(ds.pacePreset)
        ? ds.pacePreset
        : 'recommended';
      const dLimit = Math.max(80, Math.min(2000, Math.round(Number(ds.intervalLimitMs) || 350)));
      const dCompleted = Math.max(0, Math.round(Number(ds.completedChunks) || 0));
      const dAttempts = Math.max(0, Math.round(Number(ds.totalAttempts) || 0));
      const dInitErr = Math.max(0, Math.min(100, Number(ds.initialErrorRate) || 0));
      const dFinalErr = Math.max(0, Math.min(100, Number(ds.finalErrorRate) || 0));
      const dAvgIki = Math.max(0, Math.round(Number(ds.avgIkiMs) || 0));
      const dOnTempo = Math.max(0, Math.min(100, Number(ds.onTempoRate) || 0));
      const dDuration = Math.max(0, Math.round(Number(ds.durationMs) || 0));
      const dGraduated = ds.graduated ? 1 : 0;
      const dCreatedAt =
        typeof ds.createdAt === 'string' && ds.createdAt.trim()
          ? ds.createdAt.trim()
          : new Date().toISOString().replace('T', ' ').slice(0, 19);

      const dup = checkDupDrill.get(dLang, dKeysJson, dCreatedAt, dCompleted, dDuration);
      if (dup) {
        drillSessionsSkipped += 1;
        continue;
      }
      insertDrill.run(
        dLang, dSlug, dKeysJson, dPreset, dLimit,
        dCompleted, dAttempts, dInitErr, dFinalErr,
        dAvgIki, dOnTempo, dDuration, dGraduated, dCreatedAt
      );
      drillSessionsInserted += 1;
    }

    // 6. Custom drill chunks (idempotent)
    const insertCustomChunk = db.prepare(`
      INSERT OR IGNORE INTO drill_chunks (language, text, origin, enabled, created_at)
      VALUES (?, ?, 'custom', 1, ?)
    `);
    for (const cc of customDrillChunks) {
      if (!cc || typeof cc !== 'object') continue;
      const cLang = String(cc.language || '').trim().toLowerCase();
      const cText = String(cc.text || '').trim().toLowerCase();
      if (!['en', 'pinyin', 'romaji'].includes(cLang)) continue;
      if (!/^[a-z]{3,5}$/.test(cText)) continue;
      const cCreatedAt =
        typeof cc.createdAt === 'string' && cc.createdAt.trim()
          ? cc.createdAt.trim()
          : new Date().toISOString().replace('T', ' ').slice(0, 19);
      insertCustomChunk.run(cLang, cText, cCreatedAt);
    }

    // 7. Daily key stats (idempotent MAX merge)
    const upsertDaily = db.prepare(`
      INSERT INTO daily_key_stats (stat_date, dictionary_id, expected_key, actual_key, is_error, count, sum_iki_ms, iki_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(stat_date, dictionary_id, expected_key, actual_key, is_error) DO UPDATE SET
        count = MAX(count, excluded.count),
        sum_iki_ms = MAX(sum_iki_ms, excluded.sum_iki_ms),
        iki_count = MAX(iki_count, excluded.iki_count)
    `);
    for (const dks of dailyKeyStats) {
      if (!dks || typeof dks !== 'object') continue;
      const dictId = resolveDictId(dks.dictionarySlug);
      if (!dictId) continue;
      const sDate = typeof dks.statDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dks.statDate) ? dks.statDate : '';
      const expected = String(dks.expectedKey ?? '').toLowerCase();
      const actual = String(dks.actualKey ?? '').toLowerCase();
      if (!sDate || !expected || expected.length > 8 || actual.length > 8) continue;
      upsertDaily.run(
        sDate,
        dictId,
        expected,
        actual,
        dks.isError ? 1 : 0,
        Math.max(1, Math.round(Number(dks.count) || 1)),
        Math.max(0, Math.round(Number(dks.sumIkiMs) || 0)),
        Math.max(0, Math.round(Number(dks.ikiCount) || 0))
      );
    }

    // 8. Drill chunk events (deduplicated)
    const checkDupEvent = db.prepare(`
      SELECT id FROM drill_chunk_events
      WHERE language = ? AND chunk_text = ? AND recorded_at = ? AND total_keys = ? AND avg_iki_ms = ?
      LIMIT 1
    `);
    const insertEvent = db.prepare(`
      INSERT INTO drill_chunk_events (
        drill_session_id, language, chunk_text, source, target_keys,
        had_error, timed_out, error_keys, total_keys,
        avg_iki_ms, max_iki_ms, interval_limit_ms, passed, recorded_at
      ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const ev of drillChunkEvents) {
      if (!ev || typeof ev !== 'object') continue;
      const eLang = ['en', 'pinyin', 'romaji'].includes(String(ev.language || '').toLowerCase())
        ? String(ev.language).toLowerCase()
        : 'en';
      const cText = String(ev.chunkText || '').trim().toLowerCase();
      const recAt = typeof ev.recordedAt === 'string' && ev.recordedAt.trim() ? ev.recordedAt.trim() : '';
      if (!/^[a-z]{3,8}$/.test(cText) || !recAt) continue;
      const tKeys = Math.max(0, Math.round(Number(ev.totalKeys) || 0));
      const aIki = Math.max(0, Math.round(Number(ev.avgIkiMs) || 0));
      if (checkDupEvent.get(eLang, cText, recAt, tKeys, aIki)) continue;
      insertEvent.run(
        eLang,
        cText,
        ev.source === 'corpus' ? 'corpus' : 'root',
        JSON.stringify(Array.isArray(ev.targetKeys) ? ev.targetKeys : []),
        ev.hadError ? 1 : 0,
        ev.timedOut ? 1 : 0,
        Math.max(0, Math.round(Number(ev.errorKeys) || 0)),
        tKeys,
        aIki,
        Math.max(0, Math.round(Number(ev.maxIkiMs) || 0)),
        Math.max(80, Math.min(2000, Math.round(Number(ev.intervalLimitMs) || 350))),
        ev.passed ? 1 : 0,
        recAt
      );
    }

    return {
      mode,
      preferencesUpdated,
      sessionsInserted,
      sessionsSkipped,
      mistakesSynced,
      mistakesPending,
      keyStatsSynced,
      wordProgressSynced,
      drillSessionsInserted,
      drillSessionsSkipped,
      missingDictionaries: Array.from(missingDictionaries),
    };
  });

  writeProfileSnapshot(db);
  return { summary, preferences: getPreferences(db) };
}

export { DB_PATH, PROFILE_PATH };
