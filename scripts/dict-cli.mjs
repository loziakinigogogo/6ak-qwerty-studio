import fs from 'node:fs';
import path from 'node:path';
import { parseAndValidateImport } from '../server/validator.mjs';
import { exportDictionary, importDictionary, listDictionaries } from '../server/db.mjs';

function detectFormat(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.json') return 'json';
  if (ext === '.csv') return 'csv';
  if (ext === '.txt' || ext === '.text') return 'text';
  return 'json';
}

function usage() {
  console.log(`用法:
  node scripts/dict-cli.mjs list
  node scripts/dict-cli.mjs validate <file>
  node scripts/dict-cli.mjs import <file> [--replace] [--slug=xxx] [--name=xxx] [--lang=en]
  node scripts/dict-cli.mjs export <slug> [outFile]`);
}

function parseFlags(args) {
  const positional = [];
  const flags = {};
  for (const arg of args) {
    if (arg.startsWith('--')) {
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

const [, , command, ...rest] = process.argv;
const { positional, flags } = parseFlags(rest);

if (command === 'list') {
  const dicts = listDictionaries();
  if (dicts.length === 0) {
    console.log('暂无词库。');
  } else {
    console.log(`共 ${dicts.length} 套词库：\n`);
    for (const d of dicts) {
      console.log(
        `  - ${d.slug} (${d.language}) | ${d.name} | ${d.wordCount} 词 | 默认每章 ${d.defaultChapterSize} 词 | 错词 ${d.mistakeCount}`
      );
    }
  }
} else if (command === 'validate') {
  const filePath = positional[0];
  if (!filePath) {
    usage();
    process.exit(1);
  }
  if (!fs.existsSync(filePath)) {
    console.error(`错误：找不到文件 ${filePath}`);
    process.exit(1);
  }
  const content = fs.readFileSync(filePath, 'utf8');
  const format = flags.format || detectFormat(filePath);
  const override =
    flags.slug || flags.name || flags.lang
      ? {
          ...(flags.slug ? { slug: flags.slug } : {}),
          ...(flags.name ? { name: flags.name } : {}),
          ...(flags.lang ? { language: flags.lang } : {}),
        }
      : undefined;
  const result = parseAndValidateImport({ format, content, dictionary: override });

  if (result.warnings.length > 0) {
    console.warn(`警告 (${result.warnings.length}):`);
    for (const w of result.warnings) {
      console.warn(`  [WARN] ${w.row || ''}: ${w.message}`);
    }
  }

  if (!result.valid) {
    console.error(`校验失败 (${result.errors.length} 个错误):`);
    for (const err of result.errors) {
      console.error(`  [ERROR] ${err.row || err.scope || ''} ${err.field ? `(${err.field})` : ''}: ${err.message}`);
    }
    process.exit(1);
  }

  console.log(
    `校验通过: ${result.dictionary.slug} (${result.dictionary.name}, ${result.dictionary.language})，共 ${result.words.length} 条有效词目。`
  );
} else if (command === 'import') {
  const filePath = positional[0];
  if (!filePath) {
    usage();
    process.exit(1);
  }
  if (!fs.existsSync(filePath)) {
    console.error(`错误：找不到文件 ${filePath}`);
    process.exit(1);
  }
  const content = fs.readFileSync(filePath, 'utf8');
  const format = flags.format || detectFormat(filePath);
  const override =
    flags.slug || flags.name || flags.lang
      ? {
          ...(flags.slug ? { slug: flags.slug } : {}),
          ...(flags.name ? { name: flags.name } : {}),
          ...(flags.lang ? { language: flags.lang } : {}),
        }
      : undefined;
  const result = parseAndValidateImport({ format, content, dictionary: override });

  if (result.warnings.length > 0) {
    for (const w of result.warnings) {
      console.warn(`  [WARN] ${w.row || ''}: ${w.message}`);
    }
  }

  if (!result.valid) {
    console.error(`导入已中止，校验发现 ${result.errors.length} 个错误:`);
    for (const err of result.errors) {
      console.error(`  [ERROR] ${err.row || err.scope || ''} ${err.field ? `(${err.field})` : ''}: ${err.message}`);
    }
    process.exit(1);
  }

  const summary = importDictionary(result.dictionary, result.words, {
    replace: Boolean(flags.replace),
  });
  console.log(
    `导入成功: ${summary.slug} | 新增 ${summary.inserted} 条 | 更新 ${summary.updated} 条 | 当前总词数 ${summary.totalWords}${summary.replaced ? ' (已整库替换)' : ''}`
  );
} else if (command === 'export') {
  const slug = positional[0];
  const outFile = positional[1];
  if (!slug) {
    usage();
    process.exit(1);
  }
  const data = exportDictionary(slug);
  if (!data) {
    console.error(`错误：找不到词库 "${slug}"`);
    process.exit(1);
  }
  const json = JSON.stringify(data, null, 2);
  if (outFile) {
    fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
    fs.writeFileSync(outFile, json, 'utf8');
    console.log(`已导出 ${data.words.length} 条词目到 ${outFile}`);
  } else {
    console.log(json);
  }
} else {
  usage();
  process.exit(command ? 1 : 0);
}
