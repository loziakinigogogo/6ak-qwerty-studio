# Qwerty Studio

本地优先的打字习惯训练应用（Local-first gentle typing practice app），集多语言打字练习、直觉连击特训、按键热区分析、错词本与词库管理于一体。后端基于 Node.js 内置 `node:sqlite` 运行，无需额外安装数据库服务。

## 核心功能

- **沉浸式打字练习**：支持英语、中文拼音、日语罗马字；提供智能混合（`smart`）、新词优先（`new`）、复习巩固（`review`）及错词专练模式；支持自定义每章词数、音标/释义开关、回车确认、明/暗主题，以及基于 Web Audio API 合成的 5 种按键音效（`thocky` / `clicky` / `tactile` / `soft` / `off`）与音量调节。
- **直觉连击特训（Drill Hub）**：针对薄弱键位与高频 3–5 字母词根/音节进行节奏特训；内置 4 档节奏预设（`relaxed` / `recommended` / `advanced` / `sprint`），支持语言边界感知切片（英文词素、拼音声韵母、罗马字 morae）以及自定义词根库热管理。
- **按键热区分析（Analytics）**：记录全键敲击次数、错误分布与每日变化趋势，支持按语言/词库筛选，并可从薄弱键一键启动针对性连击特训。
- **错词本与间隔复习（Mistakes & SRS）**：自动归集错词，支持按词库筛选与专项重练，并结合词级复习间隔（0 / 1 / 3 / 7 / 15 / 30 天）安排巩固节奏。
- **词库管理与 AI Agent 协作**：内置 JSON / CSV / 纯文本导入（带校验预览与增量/替换模式）、导出与单条增删改；项目内附标准词库规范 [DICT_SCHEMA.md](./DICT_SCHEMA.md) 与词库策展 Skill [.agents/skills/vocab-curator/SKILL.md](./.agents/skills/vocab-curator/SKILL.md)。
- **个人档案同步**：偏好设置、练习记录、错词本与热区统计自动同步至本地 `data/profile.json`，支持一键复制、下载与智能合并导入，方便跨设备迁移。

## 内置种子词库

首次启动时会自动导入以下 7 套词库（共 1,140 词）：

| Slug | 语言 | 名称 | 词数 |
| --- | --- | --- | --- |
| `en-core` | `en` | 高频英语核心词 | 60 |
| `en-daily` | `en` | 日常高频英语核心词 | 200 |
| `en-roots` | `en` | 高频英语词根与全键均衡词 | 120 |
| `en-cs-pro` | `en` | 计算机与系统工程专业词 | 200 |
| `zh-pinyin` | `pinyin` | 中文拼音热区示例 | 240 |
| `ja-romaji` | `romaji` | 日语罗马字热区示例 | 120 |
| `ja-daily` | `romaji` | 日语日常高频词 | 200 |

## 快速开始

### 环境要求

- `Node.js >= 22.5`（使用内置 `node:sqlite` 模块）

### 安装与运行

```bash
git clone https://github.com/loziakinigogogo/6ak-qwerty-studio.git
cd 6ak-qwerty-studio
npm install

# 开发模式（前端 http://localhost:5173，后端 API http://localhost:3001）
npm run dev

# 生产构建与运行（默认访问 http://localhost:3001，可通过环境变量 PORT 指定端口）
npm run build
npm start
```

## 词库 CLI 工具

```bash
# 查看已导入词库
npm run dict:list

# 严格校验词库文件（不写库，失败返回非零退出码）
npm run dict:validate -- seeds/en-core.json

# 增量导入词库到 SQLite（加 --replace 可整库替换）
npm run dict:import -- path/to/dict.json

# 导出词库为标准 JSON
npm run dict:export -- en-core
npm run dict:export -- en-core exports/en-core.json

# 从 Markdown / 文档目录自动抽取英文专业词
npm run dict:extract -- <file-or-dir>

# 体检 26 键字母覆盖度并与热区盲区交叉分析
npm run dict:audit -- --cross-heatmap
```

详细的字段约束、CSV / 纯文本格式说明及 HTTP 导入接口请参考 [DICT_SCHEMA.md](./DICT_SCHEMA.md)。

## 技术栈与目录结构

- **前端**：React 19、TypeScript、Vite 6、Lucide React、Web Audio API
- **后端**：Express 5、Node.js 内置 `node:sqlite`（WAL 模式）

```text
.
├── src/                        # React 前端源码（组件、API 封装、Web Audio 音效引擎）
├── server/                     # Express 服务、SQLite 存储、连击特训与复习引擎、导入校验
├── scripts/                    # 词库校验/导入/导出、抽词与覆盖度体检 CLI 脚本
├── seeds/                      # 内置多语言种子词库（JSON）
├── .agents/skills/vocab-curator/ # AI Agent 词库与词根策展 Skill
└── DICT_SCHEMA.md              # 词库格式规范与 HTTP API 文档
```

## 本地数据与隐私

应用产生的 SQLite 数据库（`data/qwerty.db*`）与个人档案快照（`data/profile.json`）仅保存在本地，均已列入 `.gitignore`。首次启动服务端时会自动创建 `data/` 目录与初始数据，不会随代码提交泄露任何个人练习记录。
