# whk-dag-tutor

基于知识点/做题方法 DAG 的文化课伴学与刷题诊断系统。

`whk-dag-tutor` 把讲义、课本和课件拆解为「知识点 / 做题方法有向无环图（DAG）」。学生先按前置顺序学清重要定义与核心公式，再通过「拓扑序出题—交卷诊断—掌握度拟合」的闭环定位前置缺口，逐个补齐，直至整张知识地图全部变绿。

## 两套产物

本仓库共用同一套无外部运行时依赖的核心引擎（`core/`）与 JSON Schema 数据契约（`schema/`），向外交付两种使用形态：

- **通用 Agent Skill（`skill/whk-dag-tutor/`）**：符合标准 `SKILL.md` 规范的技能包，内置建模、出题、诊断参考文档，以及材料提取、双 PDF 排版与 CLI 脚本。你可以直接把它挂载到支持 `SKILL.md` 的任意 Agent 客户端，不依赖特定宿主。
- **DeepSeek Harness 独立插件（`dsh-plugin/`）**：面向 DeepSeek Harness（Cordis 架构）的插件包 `dsh-plugin-whk-dag`，通过 `cordis.patch.yml` 挂载后自动注册 7 个 Agent 工具、技能文档提供者、HTTP API 以及独立的 Web 工作台入口。

## 仓库结构

| 目录 / 文件 | 职责说明 |
| --- | --- |
| `schema/` | 数据契约真源：[dag.schema.json](schema/dag.schema.json) 与 [session.schema.json](schema/session.schema.json) |
| `core/` | Node 24 原生 ESM TypeScript 引擎，负责 DAG 环检测、拓扑分层与前沿选点、四态掌握度拟合、离线交互式 HTML 渲染与统一 CLI |
| `skill/whk-dag-tutor/` | 通用 `SKILL.md` 技能包，包含 `extract_materials.py` 多格式解析脚本、`render_exam_pdfs.py` 学科网风格双 PDF 生成脚本与 `whk_cli.mjs` |
| `dsh-plugin/` | DeepSeek Harness 独立插件包，包含 `cordis.patch.yml`、服务端工具与路由、多专题存储以及极简学生工作台前端 |
| `AGENTS.md` | 仓库工程规范、四态掌握度阈值与验证要求 |

## 四阶段核心流程

1. **多格式材料预处理**
   使用 `extract_materials.py`（或在 DSH 中调用 `whk_preprocess_materials`）解析本地学习资料。脚本以 PDF 为主、PPT/PPTX 为辅，同时兼容 DOCX、Markdown、TXT 与图片清单，会按页或按节输出文本、讲稿备注及图片元数据。
2. **知识地图建模与可视化**
   将提取出的内容整理为 `concept`、`theorem`、`method`、`pattern` 四类节点，并用 `prerequisite`、`applies_to`、`extends` 三类有向边连接前置关系。核心引擎通过 Kahn 算法校验无环后，会自动生成离线可交互的 `dag.html` 知识地图，并用灰（未测）、红（未掌握）、黄（部分掌握）、绿（已掌握）四种颜色标记每个节点的掌握状态。
3. **循环前导学：重要定义与核心公式精讲**
   在进入第一轮刷题之前，Agent 会从 DAG 中挑出支撑后续题型与方法的关键概念和定理节点，按拓扑序逐一精讲定义陈述、适用条件、核心公式的符号含义、直观理解与常见易错点。确认学生理解并答完追问之后，再正式开启做题闭环。
4. **约 10 题学科网风格双 PDF 出题与闭环诊断（直至全绿）**
   - **按拓扑序出题并一次交付双 PDF**：调用 `topo-next` 选取当前最靠前的非绿前沿节点，每轮默认出约 10 题（参考范围 8–12 题）。`render_exam_pdfs.py` 会参照学科网（`zxxk.com`）试卷格式，把《试题卷 PDF》（含大题栏、规范题号与分值、作答留白）和《解析卷 PDF》（含答案速查表与逐题思路、解析、做题技巧）分开生成并一次性交给学生。
   - **提交结果、拟合掌握度并继续推进**：学生做完试题卷并核对解析后，勾选每题对错、错因标签，并可补充学习心得或自评薄弱项。系统调用 `update-mastery` 综合正确率、提示依赖、学生心得与前置节点关联更新各节点状态，随后重绘知识地图并生成下一轮针对性试卷，循环推进直到所有节点达到 `green`。

## 多任务并行与极简学生工作台

在 DeepSeek Harness Web 端加载 `dsh-plugin/` 后，左侧边栏会出现独立入口，点击即可打开面向学生的专属工作台：

- **多专题并行管理**：学生可以按科目或章节同时维护多个学习专题（例如「高二物理·电磁感应」「高中数学·导数综合」），每个专题独立保存知识地图、历史轮次与双 PDF 试卷，互不干扰。
- **极简做题与自评界面**：工作台隐藏了底层参数与调试信息，只保留专题看板、四态知识地图、当前试卷预览/双 PDF 下载，以及一键点选对错、展开错因、提交成绩并触发 Agent 讲评的闭环交互。

## 快速开始

### 环境要求

- **Node.js 24+**：仓库核心代码使用 Node 24 原生 ESM TypeScript 类型擦除直接运行，无需额外安装 npm 运行时依赖。
- **Python 3.10+**：PPTX、DOCX、Markdown、TXT 与图片清单均通过 Python 标准库解析。若需解析 PDF 或渲染双 PDF 试卷，请安装 `pymupdf`：

```bash
pip install pymupdf
```

### 使用通用 Agent Skill

将 `skill/whk-dag-tutor/` 目录添加到支持 `SKILL.md` 的 Agent 客户端即可直接触发辅导流程。你也可以在终端手动调用配套脚本：

```bash
# 1. 提取多格式学习材料
python skill/whk-dag-tutor/scripts/extract_materials.py ./notes.pdf ./slides.pptx --out materials.json

# 2. 校验 DAG、查看进度、选取下一轮拓扑前沿节点、更新掌握度并渲染离线 HTML
node skill/whk-dag-tutor/scripts/whk_cli.mjs validate dag.json
node skill/whk-dag-tutor/scripts/whk_cli.mjs status dag.json
node skill/whk-dag-tutor/scripts/whk_cli.mjs topo-next dag.json --max 4
node skill/whk-dag-tutor/scripts/whk_cli.mjs update-mastery dag.json round_001.json --out dag.json
node skill/whk-dag-tutor/scripts/whk_cli.mjs render-html dag.json --out dag.html

# 3. 按学科网格式生成《试题卷》与《解析卷》双 PDF
python skill/whk-dag-tutor/scripts/render_exam_pdfs.py round_001.json --out-dir ./papers
```

### 在 DeepSeek Harness（DSH）中挂载插件

在仓库根目录通过 `--patch` 加载 `dsh-plugin/cordis.patch.yml`：

```bash
# 启动 Web 模式（包含独立侧边栏入口与学生工作台）
dsh web --patch ./dsh-plugin/cordis.patch.yml

# 启动无头模式（仅挂载 Agent 工具与技能文档）
dsh headless --patch ./dsh-plugin/cordis.patch.yml
```

插件默认把各专题数据保存在 `~/.whk-dag-data`（支持在 Windows、macOS 与 Linux 上自动展开用户主目录），你也可以在 `dsh-plugin/cordis.patch.yml` 中修改 `dataDir`、`defaultMaxNodes` 或 `pythonBin`。更多工具与接口说明见 [dsh-plugin/README.md](dsh-plugin/README.md)。

## 运行测试

在仓库根目录执行以下命令，可依次检查前端脚本语法并运行全部核心引擎与 DSH 插件测试：

```bash
node --check dsh-plugin/lib/client.js
node --test core/test/core.test.mjs dsh-plugin/test/plugin.test.mjs
```

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
