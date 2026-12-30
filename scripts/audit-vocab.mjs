import { exportDictionary, getHeatmapStats, listDictionaries } from '../server/db.mjs';
import { getAlphabetForLanguage } from '../server/drillEngine.mjs';

function parseFlags(args) {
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
    }
  }
  return flags;
}

function usage() {
  console.log(`用法:
  node scripts/audit-vocab.mjs [选项]

选项:
  --lang=<en|pinyin|romaji>  仅体检指定语言
  --dict=<slug>              仅体检指定词库
  --min-letter=<n>           冷键判定阈值（默认 15）
  --cross-heatmap            交叉对比当前热区盲区键（区分 CORPUS_GAP 与 USER_UNPRACTICED）
  --json                     输出纯 JSON 结果（供 Agent/脚本读取）`);
}

const flags = parseFlags(process.argv.slice(2));
if (flags.help) {
  usage();
  process.exit(0);
}

const minLetter = flags['min-letter'] ? Math.max(1, Number(flags['min-letter']) || 15) : 15;
const filterLang = typeof flags.lang === 'string' && flags.lang.trim() ? flags.lang.trim().toLowerCase() : null;
const filterDict = typeof flags.dict === 'string' && flags.dict.trim() ? flags.dict.trim().toLowerCase() : null;
const crossHeatmap = Boolean(flags['cross-heatmap']);
const jsonOut = Boolean(flags.json);

const allDicts = listDictionaries().filter((d) => {
  if (filterDict && d.slug.toLowerCase() !== filterDict) return false;
  if (filterLang && d.language.toLowerCase() !== filterLang) return false;
  return true;
});

if (allDicts.length === 0) {
  if (jsonOut) {
    console.log(JSON.stringify({ minLetter, languages: [] }, null, 2));
  } else {
    console.log('未找到符合筛选条件的词库。');
  }
  process.exit(0);
}

const byLang = new Map();
for (const d of allDicts) {
  const exported = exportDictionary(d.slug);
  if (!exported) continue;
  const lang = d.language.toLowerCase();
  if (!byLang.has(lang)) {
    byLang.set(lang, { language: lang, dicts: [], words: [] });
  }
  const group = byLang.get(lang);
  group.dicts.push({ slug: d.slug, name: d.name, wordCount: exported.words.length });
  for (const w of exported.words) {
    group.words.push(w.text);
  }
}

const report = [];

for (const [lang, group] of byLang.entries()) {
  const alphabet = Array.from(getAlphabetForLanguage(lang)).sort();
  const letterCounts = {};
  const ngramSetsByLetter = {};
  for (const ch of alphabet) {
    letterCounts[ch] = 0;
    ngramSetsByLetter[ch] = new Set();
  }

  for (const raw of group.words) {
    const text = String(raw || '').toLowerCase();
    for (const ch of text) {
      if (ch in letterCounts) {
        letterCounts[ch] += 1;
      }
    }
    const tokens = text.match(/[a-z]+/g) || [];
    for (const tok of tokens) {
      for (const len of [3, 4]) {
        if (tok.length < len) continue;
        for (let i = 0; i <= tok.length - len; i += 1) {
          const sub = tok.slice(i, i + len);
          const uniq = new Set(sub.split(''));
          for (const ch of uniq) {
            if (ch in ngramSetsByLetter) {
              ngramSetsByLetter[ch].add(sub);
            }
          }
        }
      }
    }
  }

  const missingLetters = alphabet.filter((ch) => letterCounts[ch] === 0);
  const coldLetters = alphabet
    .filter((ch) => letterCounts[ch] > 0 && letterCounts[ch] < minLetter)
    .map((ch) => ({ letter: ch, count: letterCounts[ch], distinctNgrams: ngramSetsByLetter[ch].size }));

  const distribution = alphabet
    .map((ch) => ({
      letter: ch,
      count: letterCounts[ch],
      distinctNgrams: ngramSetsByLetter[ch].size,
    }))
    .sort((a, b) => a.count - b.count || a.letter.localeCompare(b.letter));

  const lowNgramLetters = alphabet
    .filter((ch) => ngramSetsByLetter[ch].size < 8)
    .map((ch) => ({ letter: ch, distinctNgrams: ngramSetsByLetter[ch].size }));

  const item = {
    language: lang,
    dictCount: group.dicts.length,
    totalWords: group.words.length,
    validAlphabetSize: alphabet.length,
    dicts: group.dicts,
    missingLetters,
    coldLetters,
    lowNgramLetters,
    distribution,
  };

  if (crossHeatmap) {
    const hm = getHeatmapStats(filterDict ? { dictionarySlug: filterDict } : { language: lang });
    const blindKeys = hm.buckets.blindSpot.map((s) => {
      const corpusCount = letterCounts[s.key] || 0;
      return {
        key: s.key,
        userHits: s.total,
        corpusCount,
        diagnosis: corpusCount < minLetter ? 'CORPUS_GAP' : 'USER_UNPRACTICED',
      };
    });
    item.heatmapBlindSpots = blindKeys;
  }

  report.push(item);
}

if (jsonOut) {
  console.log(JSON.stringify({ minLetter, languages: report }, null, 2));
  process.exit(0);
}

console.log(`词库覆盖度与词根体检（冷键阈值 < ${minLetter} 次）\n`);
for (const r of report) {
  console.log(`=== 语言: ${r.language} | ${r.dictCount} 套词库 | 共 ${r.totalWords} 词 | 有效字母 ${r.validAlphabetSize} 个 ===`);
  console.log(`  词库: ${r.dicts.map((d) => `${d.slug}(${d.wordCount})`).join(', ')}`);
  console.log(`  缺失字母 (0次): ${r.missingLetters.length ? r.missingLetters.join(', ') : '无 ✓'}`);
  console.log(
    `  冷门字母 (<${minLetter}次): ${
      r.coldLetters.length
        ? r.coldLetters.map((c) => `${c.letter}:${c.count}`).join(', ')
        : '无 ✓'
    }`
  );
  console.log(
    `  词根多样性偏少 (<8个3-4字母块): ${
      r.lowNgramLetters.length
        ? r.lowNgramLetters.map((c) => `${c.letter}:${c.distinctNgrams}`).join(', ')
        : '无 ✓'
    }`
  );
  console.log('  最稀缺前 10 键:');
  console.log(
    '    ' +
      r.distribution
        .slice(0, 10)
        .map((d) => `${d.letter}:${d.count}(${d.distinctNgrams}块)`)
        .join('  ')
  );
  if (crossHeatmap && r.heatmapBlindSpots) {
    const gaps = r.heatmapBlindSpots.filter((b) => b.diagnosis === 'CORPUS_GAP');
    const unpracticed = r.heatmapBlindSpots.filter((b) => b.diagnosis === 'USER_UNPRACTICED');
    console.log(
      `  热区盲区交叉分析: 语料缺口 ${gaps.length} 个 [${gaps.map((g) => g.key).join(',') || '无'}] | 语料充足但未练 ${unpracticed.length} 个 [${unpracticed.map((g) => g.key).join(',') || '无'}]`
    );
  }
  console.log('');
}
