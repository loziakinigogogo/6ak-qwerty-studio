---
name: vocab-curator
description: >-
  Audits Qwerty Studio dictionary coverage, identifies missing or cold keyboard
  letters and sparse n-gram roots, expands or creates DICT_SCHEMA-compliant JSON
  dictionaries, and curates intuition drill chunks. Use when expanding typing
  dictionaries, balancing keystroke heatmap coverage, extracting domain vocab,
  or adding new roots/syllables for drill mode.
---

# Qwerty Studio 词库与词根策展流程 (`vocab-curator`)

在项目根目录中维护词库、补齐冷键覆盖、或扩展直觉连击词根时，严格按以下步骤执行。

## 1. 先体检：诊断字母覆盖与热区盲区

运行覆盖度体检脚本（默认冷键阈值 `< 15` 次）：

```bash
npm run dict:audit -- --cross-heatmap
# 按语言筛选或输出 JSON 供自动化分析
npm run dict:audit -- --lang=pinyin --min-letter=15 --json
npm run dict:audit -- --lang=en --cross-heatmap
npm run dict:audit -- --lang=romaji --cross-heatmap
```

重点关注：
- **缺失字母 (`missingLetters`)**：出现次数为 `0` 的有效字母（`en`: 26 键；`pinyin`: 排除 `v` 共 25 键；`romaji`: 排除 `l/q/v/x` 共 22 键）。
- **冷门字母 (`coldLetters`)**：出现次数 `< 15` 的有效字母。
- **词根多样性 (`lowNgramLetters`)**：包含该字母的不同 3–4 字母子串 `< 8` 个的键。
- **交叉诊断**：区分 `CORPUS_GAP`（词库本身缺词，需要补词库）与 `USER_UNPRACTICED`（词库充足，建议热身）。

## 2. 编写或扩充标准 JSON 词库

严格遵循 [DICT_SCHEMA.md](../../../DICT_SCHEMA.md)：
- **`text`**：仅允许半角 ASCII 字符（`^[a-zA-Z0-9 '\-.,?!:;()/_]+$`）。拼音去声调（如 `zhongguo`），罗马字统一 Hepburn 拼法（如 `shinkansen`）。
- **`display`**：中文词填汉字，日语词填汉字/假名；英文词可省略或留空。
- **`phonetic`**：英文填 IPA 音标，拼音填带声调拼音，罗马字填假名读音。
- **`translation`**：简洁准确的中文释义。
- **`tags`**：1–3 个简短英文标签（如 `["daily"]`、`["tech"]`、`["roots"]`）。
- **禁止重复 `text`**：同一词库内先去重再写入。

若从外部文档或 Skill 目录提取专业英文词，可先使用：

```bash
npm run dict:extract -- <file-or-dir> --slug=<slug> --name="<名称>" --exclude-existing --out=seeds/<slug>.json
```

然后人工/Agent 补齐 `phonetic` 和中文 `translation`。

## 3. 安全校验与增量入库

> **安全红线**：对已存在且包含用户练习记录或错词的词库（如 `en-core`、`ja-romaji`、`zh-pinyin`），**绝对不要使用 `--replace`**，否则会级联清空关联的错词记录。始终使用增量导入，并保留原有词条。

```bash
npm run dict:validate -- seeds/<file>.json
npm run dict:import -- seeds/<file>.json
```

## 4. 可选：热管理直觉连击特训词根库

精选与自定义连击词根已持久化在 SQLite 的 `drill_chunks` 表中（默认由 [drillEngine.mjs](../../../server/drillEngine.mjs) 中的 `DEFAULT_CURATED_CHUNKS` 首次自动播种），**无需改代码或重启服务即可热更新**：
- **推荐方式（热更新，立即生效）**：在应用「连击特训 → 词根库热管理」中添加/停用，或直接调用 API：
  ```bash
  # 查看词根库
  curl "http://localhost:3001/api/drills/chunks?language=en"
  # 新增自定义词根（3-5 位纯小写 ASCII）
  curl -X POST http://localhost:3001/api/drills/chunks -H "Content-Type: application/json" -d '{"language":"en","text":"morph"}'
  ```
- **更新默认种子库**（仅影响空库首次初始化）：编辑 [drillEngine.mjs](../../../server/drillEngine.mjs) 中的 `DEFAULT_CURATED_CHUNKS`，每项必须是 3–5 位纯小写 ASCII 字母（`/^[a-z]{3,5}$/`），且确保该语言有效字母表的每个字母至少出现在 6 个以上词根块中。

此外，语料动态切片已支持**语言边界感知**（拼音按合法声韵母表 DP 切分、罗马字按 morae 切分、英文优先短词/词素/可读词干），并按目标键分配配额防止冷键饥饿。

## 5. 验证清单

完成后必须逐项验证：
1. `npm run dict:validate -- seeds/<file>.json` 退出码为 `0`（无错误、尽量无重复警告）；
2. `npm run dict:list` 确认词库数量与总词数更新，原有错词数未丢失；
3. `npm run dict:audit -- --cross-heatmap` 确认目标语言缺失字母为 `0` 且冷键达标；
4. 若修改了 `server/drillEngine.mjs`，运行 `npm run build` 并验证 `generateDrillPlan` 能正常产出词根块。
