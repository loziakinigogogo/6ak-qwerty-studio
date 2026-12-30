import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import {
  DB_PATH,
  PROFILE_PATH,
  addDrillChunk,
  addWordToDictionary,
  createDictionary,
  deleteDictionary,
  deleteDrillChunk,
  deleteMistakeByWordId,
  deleteWordById,
  exportDictionary,
  exportProfile,
  generateDrillPlan,
  getDb,
  getDictionaryWords,
  getDrillOverview,
  getHeatmapStats,
  getMistakes,
  getOverviewStats,
  getPracticeQueue,
  getPreferences,
  importDictionary,
  importProfile,
  listDictionaries,
  listDrillChunks,
  listDrillSessions,
  recordDrillSession,
  recordSession,
  updatePreferences,
  updateWordById,
} from './db.mjs';
import { parseAndValidateImport } from './validator.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PORT = Number(process.env.PORT) || 3001;

// Ensure DB schema and seed dictionaries are initialized on boot.
getDb();

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, dbPath: DB_PATH, profilePath: PROFILE_PATH, timestamp: new Date().toISOString() });
});

app.get('/api/dictionaries', (_req, res) => {
  res.json({ dictionaries: listDictionaries() });
});

app.post('/api/dictionaries', (req, res) => {
  const result = createDictionary(req.body || {});
  if (result.error) {
    return res.status(result.conflict ? 409 : 400).json({ errors: result.error });
  }
  return res.status(201).json({ dictionary: result.dictionary });
});

app.delete('/api/dictionaries/:slug', (req, res) => {
  const deleted = deleteDictionary(req.params.slug);
  if (!deleted) {
    return res.status(404).json({ error: '词库不存在' });
  }
  return res.json({ deleted: true });
});

app.get('/api/dictionaries/:slug/practice', (req, res) => {
  const rawExclude = typeof req.query.exclude === 'string' ? req.query.exclude : '';
  const excludeIds = rawExclude
    ? rawExclude
        .split(',')
        .map((v) => Number(v.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
    : [];
  const data = getPracticeQueue(req.params.slug, {
    size: req.query.size,
    mode: typeof req.query.mode === 'string' ? req.query.mode : undefined,
    excludeIds,
  });
  if (!data) {
    return res.status(404).json({ error: '词库不存在' });
  }
  return res.json(data);
});

app.get('/api/dictionaries/:slug/words', (req, res) => {
  const data = getDictionaryWords(req.params.slug, {
    chapter: req.query.chapter,
    chapterSize: req.query.chapterSize,
    search: req.query.search,
  });
  if (!data) {
    return res.status(404).json({ error: '词库不存在' });
  }
  return res.json(data);
});

app.post('/api/dictionaries/:slug/words', (req, res) => {
  const result = addWordToDictionary(req.params.slug, req.body || {});
  if (result.notFound) {
    return res.status(404).json({ error: '词库不存在' });
  }
  if (result.error) {
    return res.status(result.conflict ? 409 : 400).json({ errors: result.error });
  }
  return res.status(201).json({ word: result.word });
});

app.put('/api/words/:id', (req, res) => {
  const result = updateWordById(req.params.id, req.body || {});
  if (result.notFound) {
    return res.status(404).json({ error: '词条不存在' });
  }
  if (result.error) {
    return res.status(result.conflict ? 409 : 400).json({ errors: result.error });
  }
  return res.json({ word: result.word });
});

app.delete('/api/words/:id', (req, res) => {
  const deleted = deleteWordById(req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: '词条不存在' });
  }
  return res.json({ deleted: true });
});

app.post('/api/dictionaries/import', (req, res) => {
  const { format = 'json', content, dictionary, replace = false, dryRun = false } = req.body || {};
  const validated = parseAndValidateImport({ format, content, dictionary });

  if (!validated.valid) {
    return res.status(400).json({
      valid: false,
      dryRun: Boolean(dryRun),
      dictionary: validated.dictionary,
      totalParsed: validated.words.length,
      errors: validated.errors,
      warnings: validated.warnings,
      preview: validated.words.slice(0, 10),
    });
  }

  if (dryRun) {
    return res.json({
      valid: true,
      dryRun: true,
      dictionary: validated.dictionary,
      totalParsed: validated.words.length,
      errors: [],
      warnings: validated.warnings,
      preview: validated.words.slice(0, 15),
    });
  }

  const summary = importDictionary(validated.dictionary, validated.words, { replace });
  return res.json({
    valid: true,
    dryRun: false,
    dictionary: validated.dictionary,
    totalParsed: validated.words.length,
    errors: [],
    warnings: validated.warnings,
    summary,
  });
});

app.get('/api/dictionaries/:slug/export', (req, res) => {
  const data = exportDictionary(req.params.slug);
  if (!data) {
    return res.status(404).json({ error: '词库不存在' });
  }
  res.setHeader('Content-Disposition', `attachment; filename="${data.dictionary.slug}.json"`);
  return res.json(data);
});

app.post('/api/sessions', (req, res) => {
  const result = recordSession(req.body || {});
  if (result.notFound) {
    return res.status(404).json({ error: '词库不存在' });
  }
  return res.status(201).json(result);
});

app.get('/api/stats/overview', (_req, res) => {
  return res.json(getOverviewStats());
});

app.get('/api/stats/heatmap', (req, res) => {
  const dictionarySlug =
    typeof req.query.dictionarySlug === 'string' && req.query.dictionarySlug.trim()
      ? req.query.dictionarySlug.trim()
      : undefined;
  const language =
    typeof req.query.language === 'string' && req.query.language.trim()
      ? req.query.language.trim()
      : undefined;
  return res.json(getHeatmapStats({ dictionarySlug, language }));
});

app.get('/api/drills/overview', (req, res) => {
  const language =
    typeof req.query.language === 'string' && req.query.language.trim()
      ? req.query.language.trim()
      : 'en';
  const pacePreset =
    typeof req.query.pacePreset === 'string' && req.query.pacePreset.trim()
      ? req.query.pacePreset.trim()
      : 'recommended';
  return res.json(getDrillOverview({ language, pacePreset }));
});

app.get('/api/drills/chunks', (req, res) => {
  const language =
    typeof req.query.language === 'string' && req.query.language.trim()
      ? req.query.language.trim()
      : undefined;
  return res.json(listDrillChunks({ language }));
});

app.post('/api/drills/chunks', (req, res) => {
  const result = addDrillChunk(req.body || {});
  if (result.error) {
    return res.status(result.conflict ? 409 : 400).json({ error: result.error });
  }
  return res.status(201).json({ chunk: result.chunk });
});

app.delete('/api/drills/chunks/:id', (req, res) => {
  const deleted = deleteDrillChunk(req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: '词根块不存在' });
  }
  return res.json({ deleted: true });
});

app.post('/api/drills/generate', (req, res) => {
  return res.json(generateDrillPlan(req.body || {}));
});

app.post('/api/drills/sessions', (req, res) => {
  return res.status(201).json(recordDrillSession(req.body || {}));
});

app.get('/api/drills/sessions', (req, res) => {
  const limit = Number(req.query.limit) || 20;
  return res.json({ drillSessions: listDrillSessions(limit) });
});

app.get('/api/mistakes', (req, res) => {
  const dictionarySlug =
    typeof req.query.dictionarySlug === 'string' && req.query.dictionarySlug.trim()
      ? req.query.dictionarySlug.trim()
      : undefined;
  return res.json({ mistakes: getMistakes({ dictionarySlug }) });
});

app.delete('/api/mistakes/:wordId', (req, res) => {
  const deleted = deleteMistakeByWordId(req.params.wordId);
  if (!deleted) {
    return res.status(404).json({ error: '错词记录不存在' });
  }
  return res.json({ deleted: true });
});

app.get('/api/preferences', (_req, res) => {
  return res.json({ preferences: getPreferences() });
});

app.put('/api/preferences', (req, res) => {
  return res.json({ preferences: updatePreferences(req.body || {}) });
});

app.get('/api/profile/export', (req, res) => {
  const data = exportProfile();
  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', 'attachment; filename="qwerty-profile.json"');
  }
  return res.json(data);
});

app.post('/api/profile/import', (req, res) => {
  const { profile, mode = 'merge' } = req.body || {};
  const result = importProfile(profile, { mode });
  if (result.error) {
    return res.status(400).json({ error: result.error });
  }
  return res.json({ ok: true, summary: result.summary, preferences: result.preferences });
});

// Serve built frontend in production
if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(express.static(DIST_DIR));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error('[server error]', err);
  res.status(500).json({ error: err.message || '服务器内部错误' });
});

app.listen(PORT, () => {
  console.log(`Qwerty Studio server running at http://localhost:${PORT}`);
});
