# 词库规范文档 (`DICT_SCHEMA.md`)

本文档面向人工维护者与外部 AI Agent，定义 **Qwerty Studio** 的标准词库格式、校验规则、CLI 工具以及 HTTP 导入接口。

---

## 1. JSON 标准格式（推荐）

```json
{
  "dictionary": {
    "slug": "en-core",
    "name": "高频英语核心词",
    "language": "en",
    "description": "日常与工程场景高频基础英文单词（示例词库）",
    "defaultChapterSize": 20
  },
  "words": [
    {
      "text": "focus",
      "display": "focus",
      "phonetic": "/ˈfəʊkəs/",
      "translation": "n. 焦点；v. 专注",
      "tags": ["core", "verb"]
    }
  ]
}
```

### 字段说明

#### `dictionary` 对象
| 字段 | 必填 | 约束 | 说明 |
| --- | --- | --- | --- |
| `slug` | 是 | `^[a-z0-9][a-z0-9-_]{1,63}$` | 词库唯一标识（小写字母、数字、`-`、`_`，2–64 字符） |
| `name` | 是 | 非空字符串，1–80 字符 | 词库展示名称 |
| `language` | 否 | 默认 `en`，建议 `en` / `pinyin` / `romaji` / `custom` | 语言分类，用于热区统计筛选 |
| `description` | 否 | 字符串，≤ 300 字符 | 词库简述 |
| `defaultChapterSize` | 否 | 整数 5–100，默认 `20` | 每章默认词数 |

#### `words` 数组（每条词目）
| 字段 | 必填 | 约束 | 说明 |
| --- | --- | --- | --- |
| `text` | 是 | `^[a-zA-Z0-9 '\-.,?!:;()/_]+$`，长度 1–80 | **实际要敲击的 ASCII 字符**（禁止全角标点、中文、假名、换行） |
| `display` | 否 | 字符串，≤ 120 字符 | 辅助展示文本（如汉字 `程序`、假名/汉字 `ありがとう`）；留空则不单独显示 |
| `phonetic` | 否 | 字符串，≤ 120 字符 | 音标 / 带声调拼音 / 假名读音 |
| `translation` | 否 | 字符串，≤ 200 字符 | 中文释义或简短说明 |
| `tags` | 否 | `string[]`（CSV 中可用 `;` 或 `\|` 分隔） | 可选标签 |

---

## 2. CSV 格式

首行建议为表头：`text,display,phonetic,translation,tags`。支持标准 RFC 4180 双引号转义。

```csv
text,display,phonetic,translation,tags
chengxu,程序,chéng xù,软件或任务步骤,tech;common
shijian,时间,shí jiān,时刻与持续区间,daily
```

---

## 3. 纯文本格式（`text`）

每行一条，支持两种写法：
- 仅词条：`keyboard`
- 竖线分隔：`text | translation | phonetic | display`（后三列可选）

以 `#` 开头的行将被视为注释忽略。

---

## 4. 校验与去重规则

1. **禁止非 ASCII 敲击字符**：`text` 必须严格匹配 `^[a-zA-Z0-9 '\-.,?!:;()/_]+$`，防止输入法全角符号导致打字卡死。
2. **长度限制**：`text` 去首尾空格后需在 `1..80` 字符之间。
3. **自动去重**：同一词库内按 `text` 精确去重（保留首次出现的条目，并在 `warnings` 中提示被跳过的重复项）。
4. **严格报错**：任一条目校验失败时，CLI 返回非零退出码（`1`），HTTP 接口返回 `400` 及逐行 `errors` 列表，方便 Agent 自动修正重试。
5. **覆盖策略**：
   - 默认模式（不加 `--replace`）：增量合并，更新已存在 `text` 的元数据，保留其他词条和错词记录。
   - 替换模式（`--replace`）：清空该词库原有词条后整库写入（会级联重置该词库关联的错词记录）。

---

## 5. CLI 工具

```bash
# 查看已导入词库列表
npm run dict:list

# 严格校验文件（不写库，失败返回 exit code 1）
npm run dict:validate -- seeds/en-core.json

# 导入词库到 SQLite（支持 .json / .csv / .txt）
npm run dict:import -- path/to/my-dict.json
npm run dict:import -- path/to/my-dict.json --replace

# 导出词库为标准 JSON
npm run dict:export -- en-core
npm run dict:export -- en-core exports/en-core.json
```

### 从 Markdown / Skill 目录自动抽词

可将任意技术文档或 Skill 目录（支持 `.md` / `.mdx` / `.txt` / `.rst`）自动清洗、按 `camelCase` / `snake_case` / `kebab-case` 拆分并提取高频英文专业词：

```bash
# 预览提取结果（前 30 条，不写文件也不写库）
npm run dict:extract -- path/to/skill-dir

# 仅保留现有英文词库中未收录的新词，并导出为标准 JSON
npm run dict:extract -- path/to/skill-dir --slug=my-skill-vocab --name="Skill 专业词" --exclude-existing --out=seeds/my-skill-vocab.json

# 校验后直接导入 SQLite（可配合 --replace 整库替换）
npm run dict:extract -- path/to/skill-dir --slug=my-skill-vocab --min-len=4 --min-freq=2 --limit=100 --import
```

常用参数：`--min-len=<n>`（默认 4）、`--min-freq=<n>`（默认 1）、`--limit=<n>`（默认 100）、`--exclude-existing`（过滤已收录英文词）、`--include-common`（保留常见停用词）。若词条已存在于现有英文词库中，会自动复用其音标与释义。

---

## 6. HTTP API 导入接口

本地服务默认运行在 `http://localhost:3001`。

`POST /api/dictionaries/import`

请求体：
```json
{
  "format": "json",
  "content": "{ ... JSON 字符串 ... }",
  "replace": false,
  "dryRun": true
}
```

- 导入 `csv` 或 `text` 格式时，需额外传入 `dictionary` 元数据对象（至少包含 `slug` 与 `name`）。
- 设置 `"dryRun": true` 可仅执行校验与预览，不写入 SQLite。
- 返回结构：
  ```json
  {
    "valid": true,
    "dryRun": true,
    "dictionary": { "slug": "...", "name": "...", "language": "..." },
    "totalParsed": 20,
    "errors": [],
    "warnings": [],
    "preview": []
  }
  ```

---

## 7. 语料覆盖度体检与项目 Skill

```bash
# 查看各语言 26 键频次缺口与 3-4 字母词根多样性
npm run dict:audit

# 与当前热区盲区交叉分析（区分语料缺口 CORPUS_GAP 与未练习 USER_UNPRACTICED）
npm run dict:audit -- --cross-heatmap

# 按语言筛选并输出 JSON
npm run dict:audit -- --lang=pinyin --min-letter=15 --json
```

项目内已内置词库与词根策展 Skill：`.agents/skills/vocab-curator/SKILL.md`，供 AI Agent 按规范完成缺口诊断、增量扩词与校验入库。

---

## 8. 给 AI Agent 的快速提示

在生成词库导入本应用前，请遵循：
1. 确保 `text` 仅使用半角 ASCII 字符（拼音去声调，如 `zhongguo`；罗马字使用 Hepburn/训令式统一拼法，如 `konnichiwa`）。
2. 把汉字/假名放在 `display`，把带声调拼音/假名读音/IPA 音标放在 `phonetic`。
3. 导入前先运行 `npm run dict:validate -- <file>`，确认返回退出码 `0` 再执行 `npm run dict:import -- <file>`。
