---
name: whk-dag-tutor
description: "通过「知识点/做题方法 DAG + 重要定义与公式导学 + 拓扑序闭环做题诊断」帮助学生拟合与校准文化课（whk）掌握水平。支持预处理 PDF（主）、PPT/PPTX（次）及 DOCX/MD/TXT/图片等学习材料，自动构建无环依赖图并生成交互式 HTML 可视化，接着按拓扑序精讲关键定义与核心公式，确认理解后再进入出题、解析、接收做题结果与心得反馈、更新掌握度并回溯薄弱前置的闭环，直至整个 DAG 全绿。当学生上传课件/讲义/教材/错题本要求梳理知识图谱、诊断薄弱项、刷题补漏或系统复习某一学科专题时使用。"
---

# whk-dag-tutor：文化课知识点/方法 DAG 诊断与闭环辅导

本技能按三个核心环节推进文化课复习：先从学习材料抽取**知识点与做题方法 DAG** 并生成可视化图谱，接着按拓扑序精讲其中的**重要定义与核心公式**，等学生理清概念和公式骨架后，再进入**出题 → 反馈诊断 → 校准掌握度**的循环，定位前置缺口并逐一攻克，直到整个 DAG 全部变绿。

## 目录与配套资源

- 预处理脚本：`scripts/extract_materials.py`（Python 3.10+，提取 PDF/PPTX/DOCX/MD/TXT/图片结构化切片）
- 核心引擎 CLI：`scripts/whk_cli.mjs`（薄封装，透传至 `core/src/cli.ts` 或 `WHK_CORE_CLI` 环境变量）
- 参考规范：
  - `references/dag-modeling-guide.md`（DAG 节点/边建模与防环规范）
  - `references/exercise-generation-rubric.md`（按掌握状态出题与解析规范）
  - `references/diagnosis-rubric.md`（做题结果与心得诊断映射规范）
- 数据契约：仓库根目录 `schema/dag.schema.json` 与 `schema/session.schema.json`

## 掌握度四态与终止条件

全流程统一采用四态枚举：

- `untested`（灰）：尚未做题检验
- `red`（红）：未掌握 / 存在明显概念或方法缺口（`score < 0.55`）
- `yellow`（黄）：部分掌握 / 仍不稳定或依赖提示（`0.55 <= score < 0.85`）
- `green`（绿）：已掌握（`score >= 0.85` 且最近一次有效检验无致命前置失误）

**终止条件**：当且仅当 DAG 中所有节点状态均为 `green`（`allGreen: true`）时，闭环结束。

---

## 阶段 0：项目初始化与材料预处理

1. **确认学习范围与工作目录**
   - 明确学科（`subject`）、专题名称（`title`）与项目标识（`projectId`，如 `math-deriv-01`）。
   - 为该项目创建独立工作目录（例如 `./whk-workspace/<projectId>/`），用于保存 `materials_extracted.json`、`dag.json`、`dag.html` 及 `rounds/` 目录下的每轮记录。

2. **运行多格式材料预处理（PDF 为主、PPT/PPTX 次之，兼容其他格式）**
   ```bash
   python scripts/extract_materials.py <文件或目录1> [文件或目录2 ...] --out <projectDir>/materials_extracted.json
   ```
   - **PDF（主）**：自动按 `fitz`（PyMuPDF）→ `pypdf` → `pdfplumber` → 本地 `mineru` CLI 顺序提取逐页文本；若均不可用则降级输出页数估计与提示，不中断流程。
   - **PPTX（次）**：零第三方依赖直接解析每页标题、正文、表格与讲稿备注（`notesSlides`）；若遇到旧版 `.ppt`，按脚本提示请用户先另存为 `.pptx` 或 `.pdf`。
   - **其他格式**：`.docx` 零依赖解析正文与表格；`.md`/`.txt` 按标题或段落分节；图片（`.png`/`.jpg`/`.jpeg`/`.webp` 等）记录尺寸与路径清单。

3. **处理降级与多模态补读**
   - 检查 `materials_extracted.json` 中的 `warnings` 与 `items[].metadata`：
     - 若 PDF 提示扫描版、公式密集或缺少本地解析库，优先调用环境中的 **MinerU** 技能/工具，或用多模态读图能力逐页查看关键页。
     - 若存在图片材料（板书、错题截图、几何图），必须先看图确认题干、公式与图形条件。
   - 严禁凭空编造未实际读取到的材料内容。

---

## 阶段 1：构建知识点 / 做题方法 DAG 与可视化

1. **按建模指南拆解节点与依赖**
   - 先阅读 `references/dag-modeling-guide.md`。
   - 区分四类节点 `kind`：
     - `concept`（核心概念与定义）
     - `theorem`（定理、公式、定律与性质）
     - `method`（通性通法与标准操作流程）
     - `pattern`（高频题型、母题套路与综合模型）
   - 建立三类有向无环边 `relation`：`prerequisite`（前置依赖）、`applies_to`（应用于）、`extends`（进阶拓展），方向统一为 `from`（前置）→ `to`（后续）。
   - 尽量补全每个节点的 `description`、`keyPoints`、`commonTraps`、`sourceRefs`（如 `mat_01:p.5-7`、`mat_02:slide-3`）和 `difficulty`（1–5），并将初始 `mastery` 统一设为 `untested`（`score: 0, confidence: 0, attempts: 0, lastTestedAt: null, lastDiagnosis: "", weakTags: []`）。
   - 直接复用 `materials_extracted.json` 中的 `materials` 数组，严格按照 `schema/dag.schema.json`（`version: "1.0.0"`）写出 `<projectDir>/dag.json`。

2. **校验 DAG 与生成交互式可视化**
   ```bash
   node scripts/whk_cli.mjs validate <projectDir>/dag.json
   node scripts/whk_cli.mjs render-html <projectDir>/dag.json --out <projectDir>/dag.html
   ```
   - 若 `validate` 报出有向环、重复 ID、悬空边或字段缺失，先修复 `dag.json` 并重新校验，直至返回通过。
   - 向学生汇报已构建的节点数、边数、模块层级，并附上 `<projectDir>/dag.html` 路径供其直观查看当前知识图谱。

---

## 阶段 2：循环前导学——重要定义与核心公式精讲

进入第一轮做题之前，先带学生沿拓扑序把整章最核心的定义与公式串讲一遍，让学生对知识主线有整体把握，再开始做题检验。

1. **挑出撑起整章的关键定义与公式**
   - 从 DAG 里选出关键的 `concept`（核心概念与定义）和 `theorem`（定理、公式、定律与性质）节点，优先保留拓扑层级靠前、后续依赖多、直接支撑多种解题方法的基础条目。
   - 边角推论、局部特例和纯算术细节留到后续具体题目的解析里展开，不要在开场一次塞给学生。

2. **像真人老师一样按拓扑序串讲，禁止套用固定四栏卡片**
   - 严禁对每个节点重复套用“1. 定义 / 2. 公式 / 3. 直观理解 / 4. 易错点”的固定四栏卡片格式。整篇导学要按拓扑顺序写成自然连贯的段落，让上一个概念顺势引出下一个公式，学生按正常语速顺着读一遍就能把整章骨架看明白。
   - 讲到每个关键定义或定理时，要把四项实质内容自然融进行文里：先交代清楚准确表述和成立前提（例如函数连续可导、匀变速直线运动等），因为做题时套错条件往往会直接算错整道题；再列出核心公式，并说明每个符号的含义、单位与取值边界；接着用代入简单数字、取极端情形或日常类比给出直观图像，让学生通过理解记住公式；最后结合 `commonTraps` 点出真实易错点，直接写出搞混后的具体后果，例如算错哪个符号、漏掉哪段区间。
   - 可以按知识模块分成几个自然小节，小节之间用承上启下的过渡句衔接，不要写成一条条孤立的词条清单。

3. **行文约束（去“机器人味”）**
   - **用完整功能词把逻辑接上**：解释机制和原因时，自然用上“因为……所以……”“如果……就……”“但”“会”等功能词，不要把干巴巴的命题式短句并排堆在一起。
   - **避开常见机器套话**：不写“A 如何，B 则如何”这类把两件事并排对照的对举句，也不写“是为了”“在于”“取决于”这类空泛的因果或关系表述；遇到结果随条件变化的情况，直接写出条件怎样时结论会怎样。
   - **删净防御句与口号收尾**：不要在正文里加“需要说明的是”“本节仅讨论……”“具体还需结合实际情况”这类没有依据的防御句或免责句，也不要用对仗格言或“这只是开了个头，后面还要……”式套话收尾。
   - **对学生隐藏系统内部信息**：给学生读的导学正文里严禁出现内部节点 ID（如 `c01_shm_kinematics`）或系统术语（如“DAG 节点”“第 0 层”“入度/出度”），统一用学科里本来就有的概念名称来讲。

4. **自然收尾与衔接开练**
   - 最后一个核心公式讲完就自然停住，简单问一句哪里还想展开讲，或者是否直接开始第一轮做题。
   - 有追问就先用同样的自然讲法逐条答疑并补例说明，等学生确认理解或直接要求开练后，就进入**阶段 3**的第 1 轮拓扑出题（约 10 题，按学科网格式一次性交付《试题卷》与《解析卷》两份 PDF）。

---

## 阶段 3：拓扑序出题—反馈诊断闭环（直至 DAG 全绿）

完成阶段 2 的核心定义与公式导学后，本阶段由**第一步（出题与解析）**和**第二步（反馈诊断与更新）**交替循环，直到整个 DAG 全绿。

### 第一步：拓扑前沿选点 + 学科网格式出题与双 PDF 交付

1. **获取拓扑前沿目标节点**
   ```bash
   node scripts/whk_cli.mjs topo-next <projectDir>/dag.json --max 4
   ```
   - `topo-next` 默认按每轮约 **10 题** 的总题量预算将题数分配到各拓扑前沿节点；如需查看整体进度，可运行 `node scripts/whk_cli.mjs status <projectDir>/dag.json`。

2. **按学科网（zxxk.com）标准试卷格式出约 10 题**
   - 阅读 `references/exercise-generation-rubric.md`。
   - 每轮默认出 **约 10 题**（范围 8–12 题），按学科网试卷结构编排题型大题栏（例如：单选题 4–5 题 + 多选/填空题 2–3 题 + 解答/计算/证明题 2–3 题），并按前沿节点状态设定梯度：
     - `untested`：中等代表题摸底；
     - `red`：降维补基题，直击上次暴露的薄弱点或前置缺口；
     - `yellow`：针对 `commonTraps` 的变式或小综合题，检验无提示迁移能力。
   - 每道题必须填写 `questionType`、`score`、`prompt`、`options`（选择题必填）、`answer`、`approach`（思路切入）、`solution`（分步详解）、`techniques`（做题技巧）与 `pitfalls`（避坑提示）。
   - 按 `schema/session.schema.json` 将本轮题单（不含 `submission`）保存至 `<projectDir>/rounds/<roundId>.json`。

3. **生成「试题卷」与「解析卷」两份独立 PDF 并一次性交付给学生**
   ```bash
   python scripts/render_exam_pdfs.py <projectDir>/rounds/<roundId>.json --dag <projectDir>/dag.json --out-dir <projectDir>/rounds
   ```
   - 该命令会在 `<projectDir>/rounds/` 下同时生成：
     - `<roundId>_questions.pdf`（**试题卷**：严格隐藏答案与解析，含学科网风格试卷头、考生信息栏、题型大题栏、规范题号与作答空间）；
     - `<roundId>_solutions.pdf`（**解析卷**：含快速核对答案总表、逐题【答案】【考点/节点】【思路切入】【详解】【做题技巧】【避坑提示】）。
   - 一次性将两份 PDF 的路径交给学生，简要说明本轮覆盖的目标节点、题型分布与建议用时，提醒学生先做完《试题卷》再用《解析卷》对答案与复盘，随后回复每题作答情况（对/部分对/错/跳过、是否看提示、错因）以及可选心得或薄弱项自评。

### 第二步：接收结果与心得 → 拟合掌握度并点评

1. **结构化学生反馈**
   - 阅读 `references/diagnosis-rubric.md`。
   - 将学生的自然语言作答反馈整理为 `submission` 对象，写回 `<projectDir>/rounds/<roundId>.json`：
     - `results[]`：每题的 `exerciseId`、`outcome`（`correct`/`partial`/`incorrect`/`skipped`）、`usedHint`、`errorType`（`none`/`concept_gap`/`method_choice`/`calculation`/`careless`/`time_limit`）、`studentAnswer`、`note`。
     - `reflection`（可选）：提炼学生心得 `summary`、映射 `selfReportedWeakNodes` 到具体 `node.id`、估算 `selfConfidence`（0–1）。

2. **更新掌握度与可视化**
   ```bash
   node scripts/whk_cli.mjs update-mastery <projectDir>/dag.json <projectDir>/rounds/<roundId>.json --out <projectDir>/dag.json
   node scripts/whk_cli.mjs render-html <projectDir>/dag.json --out <projectDir>/dag.html
   ```

3. **输出针对性点评与前置追溯**
   - 按 `references/diagnosis-rubric.md` 的 4 段结构回复学生：
     1. 本轮节点颜色/掌握度变化与整体绿度进度；
     2. 逐题诊断（肯定稳固点 + 精准指明错误根因）；
     3. 若下游出错由前置缺口引起，明确点出需回补的上游节点，并直接回应学生的自评心得；
     4. 预告下一轮重点方向。

### 循环判定与结项

- 检查 `update-mastery` 输出中的 `allGreen` 字段：
  - **`allGreen: false`**：立即回到**第一步**开启下一轮拓扑出题。
  - **`allGreen: true`**：结束闭环，输出**结项学习报告**，总结整体过关路径、曾暴露并攻克的薄弱前置、高频易错点备忘清单、最终 `<projectDir>/dag.html` 路径以及后续间隔复习建议。
