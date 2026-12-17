# whkSkill 仓库规范（AGENTS.md）

本文件由主协调维护，适用于本仓库根目录（`./`）全部文件。所有参与者（主协调与子 agent）在编辑代码、文档或测试前须阅读并遵守。

## 1. 项目定位与硬条件

- **C1**：同时交付两项产物——通用 Agent Skill（`skill/whk-dag-tutor/SKILL.md` 及其配套资源）与面向 DeepSeek Harness（DSH）的独立插件（`dsh-plugin/`，含独立入口）。
- **C2**：核心目标是帮助学生以「知识点 / 做题方法 DAG + 闭环做题诊断」的方式拟合与校准自身文化课（whk）掌握水平，定位前置缺口并逐一攻克。
- **C3**：预处理阶段以 PDF 为主、PPT/PPTX 次之，并兼容 Markdown、DOCX、TXT 与图片清单等其他材料，产出结构化 DAG 及可视化视图。
- **C4**：在进入练习闭环之前，先按拓扑序向学生精讲本次 DAG 中涉及的**重要定义与核心公式**（阐明适用条件、符号含义、直观理解与易错点），确认理解后再进入两步循环直至整个 DAG 全绿：第一步按拓扑序出题并附解析与做题技巧；第二步接收学生做题结果及可选心得/薄弱项自评，分析各节点掌握度并点评，再回到第一步。
- **C5**：每轮出题量默认约 10 题（参考范围 8–12 题），试卷排版参考学科网（`zxxk.com`）格式（含题型大题栏、规范题号与分值、答案速查表与逐题深度解析），将「试题卷」与「解析卷」分开生成两份独立 PDF 一次性交付给学生。

## 2. 模块边界与数据契约

- `schema/`：`dag.schema.json` 与 `session.schema.json` 是全仓库唯一的数据结构真源。任何模块不得擅自增删必填字段；若需变更，先更新 schema 与 `core/src/types.ts` 并同步说明。
- `core/`：无外部运行时依赖的 ESM TypeScript 引擎（Node 24 原生可执行），负责 DAG 校验（含环检测）、拓扑排序与前沿选点、掌握度拟合更新、独立 HTML 可视化渲染与统一 CLI。
- `skill/whk-dag-tutor/`：可独立分发的标准 `SKILL.md` 技能包。其脚本通过调用 `core/` CLI 与本地 Python 预处理脚本完成工作，不依赖 DSH 运行时。
- `dsh-plugin/`：遵循 DeepSeek Harness（Cordis）插件架构的独立插件包，包含服务端工具注册（`ctx.tools`）、技能注册（`ctx.skills`）、Web/RPC 接口与客户端独立入口（左侧边栏入口 + 右侧独立 DAG/练习面板），以及 `cordis.patch.yml` 本地挂载配置。

## 3. 代码与文档约定

- **运行时与语言**：TypeScript（ESM，使用 `.ts` 显式后缀导入或 Node 24 类型擦除兼容语法，不使用需要编译的 `enum` 或 `namespace`），确保 `node --test` 可直接运行，不强依赖联网安装 npm 包。Python 脚本兼容 Python 3.10+，标准库优先，可选依赖（`fitz`/`pypdf`/`pdfplumber`/`python-pptx`）缺失时优雅降级。
- **节点掌握度状态**：统一使用四态枚举字符串：
  - `untested`（灰）：尚未做题检验
  - `red`（红）：未掌握 / 存在明显概念或方法缺口（score < 0.55）
  - `yellow`（黄）：部分掌握 / 仍不稳定或依赖提示（0.55 <= score < 0.85）
  - `green`（绿）：已掌握（score >= 0.85 且最近一次有效检验无致命前置失误）
- **DAG 终止条件**：当且仅当所有节点状态均为 `green` 时，判定「整个 DAG 全绿」。
- **文档可读性**：面向用户的中文说明文档（`README.md`、指南、回复）遵守自然语言写作清晰度原则，不写空泛套话。

## 4. 验证要求

- `core/` 必须通过 `node --test core/test/*.test.mjs`，覆盖环检测、拓扑序选点、掌握度更新（含学生心得修正与前置薄弱回溯）、全绿判定与 HTML 可视化输出。
- `skill/whk-dag-tutor/scripts/extract_materials.py` 必须通过真实样例文件（含合成 PPTX、MD/TXT 及无第三方库降级路径）的命令行验证。
- `dsh-plugin/` 必须通过 `node --test dsh-plugin/test/*.test.mjs`，在模拟 Cordis `ctx` 下验证插件挂载、工具执行、技能提供者注册、HTTP/RPC 端点及独立 UI 入口注册与卸载清理。
