import fs from 'node:fs';
import path from 'node:path';
import { parseAndValidateImport } from '../server/validator.mjs';
import { exportDictionary, importDictionary, listDictionaries } from '../server/db.mjs';

const SUPPORTED_EXTS = new Set(['.md', '.mdx', '.txt', '.rst']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next']);

const STOP_WORDS = new Set([
  'about', 'above', 'across', 'after', 'again', 'against', 'all', 'almost', 'alone', 'along',
  'already', 'also', 'although', 'always', 'among', 'and', 'another', 'any', 'anyone', 'anything',
  'are', 'area', 'around', 'away', 'back', 'bad', 'based', 'basic', 'became', 'because',
  'become', 'been', 'before', 'begin', 'behind', 'being', 'below', 'best', 'better', 'between',
  'beyond', 'both', 'bring', 'but', 'call', 'called', 'came', 'can', 'cannot', 'case',
  'cases', 'change', 'changes', 'check', 'clear', 'come', 'comes', 'common', 'content', 'copy',
  'could', 'create', 'current', 'data', 'days', 'default', 'different', 'does', 'doing', 'done',
  'down', 'during', 'each', 'early', 'easily', 'easy', 'either', 'else', 'empty', 'enable',
  'end', 'enough', 'ensure', 'enter', 'even', 'ever', 'every', 'everyone', 'everything', 'example',
  'examples', 'except', 'exist', 'exists', 'fact', 'fail', 'false', 'fast', 'few', 'file',
  'files', 'find', 'first', 'follow', 'following', 'for', 'form', 'found', 'free', 'from',
  'full', 'fully', 'further', 'gave', 'general', 'get', 'gets', 'getting', 'give', 'given',
  'gives', 'going', 'good', 'got', 'great', 'group', 'had', 'hand', 'has', 'have',
  'having', 'head', 'help', 'her', 'here', 'high', 'him', 'his', 'home', 'how',
  'however', 'idea', 'important', 'include', 'included', 'includes', 'including', 'info', 'information', 'input',
  'inside', 'instead', 'into', 'item', 'items', 'its', 'itself', 'just', 'keep', 'key',
  'keys', 'kind', 'know', 'known', 'large', 'last', 'late', 'later', 'least', 'leave',
  'left', 'less', 'let', 'life', 'like', 'likely', 'line', 'lines', 'link', 'list',
  'little', 'live', 'local', 'long', 'look', 'looking', 'made', 'main', 'make', 'makes',
  'making', 'many', 'may', 'maybe', 'mean', 'means', 'might', 'mind', 'mode', 'more',
  'most', 'mostly', 'move', 'much', 'must', 'name', 'named', 'names', 'near', 'need',
  'needed', 'needs', 'never', 'new', 'next', 'nice', 'none', 'nor', 'not', 'note',
  'notes', 'nothing', 'now', 'number', 'off', 'often', 'old', 'once', 'one', 'ones',
  'only', 'open', 'option', 'options', 'order', 'other', 'others', 'our', 'out', 'output',
  'outside', 'over', 'own', 'page', 'part', 'parts', 'pass', 'past', 'path', 'per',
  'place', 'plan', 'play', 'please', 'plus', 'point', 'points', 'possible', 'post', 'power',
  'present', 'pretty', 'put', 'quick', 'quickly', 'quite', 'rather', 'read', 'ready', 'real',
  'really', 'reason', 'refer', 'related', 'remove', 'replace', 'require', 'required', 'rest', 'result',
  'results', 'return', 'returns', 'right', 'rule', 'rules', 'run', 'running', 'runs', 'same',
  'save', 'saw', 'say', 'says', 'section', 'see', 'seem', 'seems', 'seen', 'select',
  'self', 'send', 'sent', 'set', 'sets', 'several', 'shall', 'she', 'should', 'show',
  'shown', 'shows', 'side', 'simple', 'simply', 'since', 'single', 'site', 'size', 'small',
  'some', 'someone', 'something', 'sometimes', 'soon', 'sort', 'specific', 'start', 'started', 'state',
  'step', 'steps', 'still', 'stop', 'string', 'style', 'such', 'support', 'supported', 'sure',
  'take', 'taken', 'takes', 'tell', 'term', 'terms', 'test', 'text', 'than', 'thank',
  'that', 'the', 'their', 'them', 'then', 'there', 'therefore', 'these', 'they', 'thing',
  'things', 'think', 'this', 'those', 'though', 'thought', 'three', 'through', 'thus', 'time',
  'times', 'today', 'together', 'too', 'took', 'top', 'total', 'true', 'try', 'turn',
  'two', 'type', 'types', 'under', 'unit', 'until', 'update', 'upon', 'usage', 'use',
  'used', 'user', 'users', 'uses', 'using', 'usually', 'valid', 'value', 'values', 'various',
  'very', 'via', 'view', 'want', 'was', 'way', 'ways', 'well', 'went', 'were',
  'what', 'when', 'where', 'whether', 'which', 'while', 'who', 'whole', 'whose', 'why',
  'will', 'with', 'within', 'without', 'word', 'words', 'work', 'working', 'works', 'world',
  'would', 'write', 'writing', 'written', 'wrong', 'wrote', 'year', 'years', 'yes', 'yet',
  'you', 'your', 'yours', 'zero', 'http', 'https', 'www', 'com', 'org', 'json',
  'csv', 'txt', 'md', 'html', 'css', 'xml', 'yaml', 'yml', 'utf', 'null',
  'undefined', 'void', 'const', 'var', 'function', 'class', 'export', 'import', 'from', 'async',
  'await', 'try', 'catch', 'throw', 'else', 'case', 'switch', 'break', 'continue', 'while',
  'true', 'false', 'none', 'todo', 'done', 'warn', 'error', 'errors', 'info', 'debug',
]);

function usage() {
  console.log(`用法:
  node scripts/extract-vocab.mjs <file-or-dir...> [选项]

选项:
  --slug=<slug>         输出词库标识（默认由首个输入路径自动生成）
  --name=<name>         输出词库名称
  --lang=<lang>         语言标记（默认 en）
  --out=<path.json>     写入标准 JSON 文件（符合 DICT_SCHEMA.md）
  --min-len=<n>         最小单词长度（默认 4）
  --min-freq=<n>        最小出现频次（默认 1）
  --limit=<n>           最大提取词数（默认 100）
  --exclude-existing    过滤掉已存在于现有英文词库中的词条
  --include-common      保留常见英文停用词
  --import              校验通过后直接导入本地 SQLite 数据库
  --replace             配合 --import 使用，整库替换同 slug 词库`);
}

function parseFlags(args) {
  const positional = [];
  const flags = {};
  for (const arg of args) {
    if (arg === '--help' || arg === '-h') {
      flags.help = true;
    } else if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq === -1) {
        flags[arg.slice(2)] = true;
      } else {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function collectFiles(inputs) {
  const files = [];
  const seen = new Set();

  function walk(target) {
    const resolved = path.resolve(target);
    if (!fs.existsSync(resolved)) {
      console.error(`错误：找不到路径 ${target}`);
      process.exit(1);
    }
    const stat = fs.statSync(resolved);
    if (stat.isFile()) {
      if (!seen.has(resolved)) {
        seen.add(resolved);
        files.push(resolved);
      }
      return;
    }
    if (stat.isDirectory()) {
      const entries = fs.readdirSync(resolved, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(entry.name)) continue;
          walk(path.join(resolved, entry.name));
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (SUPPORTED_EXTS.has(ext)) {
            const full = path.join(resolved, entry.name);
            if (!seen.has(full)) {
              seen.add(full);
              files.push(full);
            }
          }
        }
      }
    }
  }

  for (const input of inputs) {
    walk(input);
  }
  return files;
}

function cleanMarkdown(raw) {
  let text = raw.replace(/^\uFEFF/, '');
  // Strip opening fenced code block language tags (e.g. ```typescript -> ```)
  text = text.replace(/^[ \t]*(`{3,}|~{3,})[a-zA-Z0-9_+#.-]+[ \t]*$/gm, '$1');
  // Replace Markdown links [label](url) with label
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  // Strip raw URLs
  text = text.replace(/https?:\/\/\S+/gi, ' ');
  // Strip inline HTML tags
  text = text.replace(/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^>]*)?>/g, ' ');
  // Strip hex literals like 0xdeadbeef or #ff00aa
  text = text.replace(/\b0x[0-9a-fA-F]+\b/g, ' ');
  text = text.replace(/#[0-9a-fA-F]{3,8}\b/g, ' ');
  return text;
}

function tokenizeWords(cleanedText, { minLen, includeCommon }) {
  const tokens = [];
  // Match raw ASCII word-like chunks including snake_case / kebab-case / camelCase
  const chunks = cleanedText.match(/[a-zA-Z][a-zA-Z0-9_-]*/g) || [];
  for (const chunk of chunks) {
    // Split on '_' and '-' first
    const parts = chunk.split(/[_-]+/);
    for (const part of parts) {
      if (!part) continue;
      // Split camelCase / PascalCase / acronyms like HTTPServer -> HTTP, Server
      const subParts = part
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
        .split(/\s+/);
      for (const sub of subParts) {
        if (!/^[a-zA-Z]+$/.test(sub)) continue;
        const word = sub.toLowerCase();
        if (word.length < minLen || word.length > 32) continue;
        if (!includeCommon && STOP_WORDS.has(word)) continue;
        tokens.push(word);
      }
    }
  }
  return tokens;
}

function sanitizeSlug(raw) {
  const base = path.basename(raw, path.extname(raw));
  const slug = base
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 64);
  if (slug.length < 2 || !/^[a-z0-9]/.test(slug)) {
    return 'extracted-vocab';
  }
  return slug;
}

function buildExistingWordLookup() {
  const lookup = new Map();
  const dicts = listDictionaries();
  for (const d of dicts) {
    if (d.language !== 'en') continue;
    const exported = exportDictionary(d.slug);
    if (!exported) continue;
    for (const w of exported.words) {
      const key = w.text.toLowerCase();
      if (!lookup.has(key)) {
        lookup.set(key, {
          phonetic: w.phonetic || '',
          translation: w.translation || '',
          tags: Array.isArray(w.tags) ? w.tags : [],
          sourceSlug: d.slug,
        });
      }
    }
  }
  return lookup;
}

function parsePositiveInt(val, fallback, flagName) {
  if (val === undefined) return fallback;
  const n = Number(val);
  if (!Number.isInteger(n) || n < 1) {
    console.error(`错误：--${flagName} 必须是正整数`);
    process.exit(1);
  }
  return n;
}

const { positional, flags } = parseFlags(process.argv.slice(2));
if (flags.help || positional.length === 0) {
  usage();
  process.exit(flags.help ? 0 : 1);
}

const minLen = parsePositiveInt(flags['min-len'], 4, 'min-len');
const minFreq = parsePositiveInt(flags['min-freq'], 1, 'min-freq');
const limit = parsePositiveInt(flags.limit, 100, 'limit');
const excludeExisting = Boolean(flags['exclude-existing']);
const includeCommon = Boolean(flags['include-common']);
const lang = typeof flags.lang === 'string' && flags.lang.trim() ? flags.lang.trim().toLowerCase() : 'en';

const files = collectFiles(positional);
if (files.length === 0) {
  console.error('未找到可扫描的文本/Markdown 文件（支持 .md, .mdx, .txt, .rst）。');
  process.exit(1);
}

const freqMap = new Map();
for (const file of files) {
  const raw = fs.readFileSync(file, 'utf8');
  const cleaned = cleanMarkdown(raw);
  const tokens = tokenizeWords(cleaned, { minLen, includeCommon });
  for (const token of tokens) {
    freqMap.set(token, (freqMap.get(token) || 0) + 1);
  }
}

const existingLookup = buildExistingWordLookup();

const ranked = Array.from(freqMap.entries())
  .filter(([word, count]) => {
    if (count < minFreq) return false;
    if (excludeExisting && existingLookup.has(word)) return false;
    return true;
  })
  .sort((a, b) => {
    // Sort by frequency desc, then word length desc (technical words tend to be longer), then alpha
    if (b[1] !== a[1]) return b[1] - a[1];
    if (b[0].length !== a[0].length) return b[0].length - a[0].length;
    return a[0].localeCompare(b[0]);
  })
  .slice(0, limit);

if (ranked.length === 0) {
  console.log('未提取到符合条件的新词条。可尝试调低 --min-len / --min-freq 或移除 --exclude-existing。');
  process.exit(0);
}

const autoSlugSource = positional[0] === '.' ? path.basename(process.cwd()) : positional[0];
const slug =
  typeof flags.slug === 'string' && flags.slug.trim()
    ? sanitizeSlug(flags.slug.trim())
    : sanitizeSlug(autoSlugSource);
const name =
  typeof flags.name === 'string' && flags.name.trim()
    ? flags.name.trim().slice(0, 80)
    : `文档提取词库：${slug}`.slice(0, 80);

const words = ranked.map(([word, count]) => {
  const known = existingLookup.get(word);
  if (known) {
    return {
      text: word,
      phonetic: known.phonetic,
      translation: known.translation,
      tags: Array.from(new Set([...known.tags, 'extracted'])).slice(0, 10),
    };
  }
  return {
    text: word,
    phonetic: '',
    translation: `待补充释义（文档出现 ${count} 次）`,
    tags: ['extracted'],
  };
});

const payload = {
  dictionary: {
    slug,
    name,
    language: lang,
    description: `从 ${files.length} 个文档提取的 ${words.length} 个高频英文词条（minLen=${minLen}, minFreq=${minFreq}）`,
    defaultChapterSize: 20,
  },
  words,
};

const validated = parseAndValidateImport({
  format: 'json',
  content: JSON.stringify(payload),
});

if (!validated.valid) {
  console.error(`生成词库校验失败 (${validated.errors.length} 个错误):`);
  for (const err of validated.errors) {
    console.error(`  [ERROR] ${err.row || err.scope || ''} ${err.field ? `(${err.field})` : ''}: ${err.message}`);
  }
  process.exit(1);
}

const outPath = typeof flags.out === 'string' && flags.out.trim() ? flags.out.trim() : null;
const shouldImport = Boolean(flags.import);

if (outPath) {
  const resolvedOut = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  fs.writeFileSync(resolvedOut, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`已扫描 ${files.length} 个文件，写入 ${words.length} 条词目到 ${outPath}`);
}

if (shouldImport) {
  const summary = importDictionary(validated.dictionary, validated.words, {
    replace: Boolean(flags.replace),
  });
  console.log(
    `导入成功: ${summary.slug} | 新增 ${summary.inserted} 条 | 更新 ${summary.updated} 条 | 当前总词数 ${summary.totalWords}${summary.replaced ? ' (已整库替换)' : ''}`
  );
}

if (!outPath && !shouldImport) {
  const knownCount = ranked.filter(([w]) => existingLookup.has(w)).length;
  console.log(
    `扫描完成：${files.length} 个文件，共提取 ${ranked.length} 个词（其中 ${knownCount} 个已匹配现有词库释义，${ranked.length - knownCount} 个新词）。`
  );
  console.log(`建议 slug: ${slug}\n`);
  console.log('高频词预览（前 30 条）：');
  console.log('  词条'.padEnd(26) + '频次'.padEnd(8) + '状态 / 释义');
  console.log('  ' + '-'.repeat(66));
  for (const [word, count] of ranked.slice(0, 30)) {
    const known = existingLookup.get(word);
    const info = known ? `[已收录:${known.sourceSlug}] ${known.translation}` : '[新词] 待补充释义';
    console.log(`  ${word.padEnd(24)}${String(count).padEnd(8)}${info}`);
  }
  console.log('\n导出 JSON: npm run dict:extract -- <file-or-dir> --slug=' + slug + ' --out=seeds/' + slug + '.json');
  console.log('直接入库: npm run dict:extract -- <file-or-dir> --slug=' + slug + ' --import');
}
