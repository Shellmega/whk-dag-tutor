# 项目状态（PROJECT_STATUS）

- **项目标识**：`WHK-DAG`
- **工作区**：仓库根目录（`./`）
- **当前阶段**：全部交付与独立审查复核完成
- **最后更新**：2026-12-17

## 1. 生效约束与验收项

| 编号 | 约束内容 | 对应验收项 | 当前状态 |
|---|---|---|---|
| C1 | 交付通用 `SKILL.md` + 面向 DeepSeek Harness（DSH）的独立插件（带独立入口） | A1（通用 Skill 可用）、A2（DSH 插件与独立入口通过测试） | 已验收 |
| C2 | 协助学生通过闭环做题拟合/校准 whk 掌握水平，定位前置薄弱项并逐项攻克 | A3（掌握度拟合与诊断逻辑通过单元测试与端到端样例） | 已验收 |
| C3 | 预处理以 PDF 为主、PPT 次之并兼容其他格式，生成「知识点/做题方法 DAG」及可视化 | A4（多格式预处理脚本与交互式 DAG 可视化可用） | 已验收 |
| C4 | 进入循环前先按拓扑序精讲重要定义与核心公式 → 再按拓扑序出题与解析 → 接收做题结果与可选心得 → 分析掌握度并点评 → 循环直至 DAG 全绿 | A5（循环前导学规范、拓扑序选点、全绿闭环状态机通过验证） | 已验收 |
| C5 | 每轮默认约 10 题，参考学科网（`zxxk.com`）试卷格式，试题卷与解析卷分开生成两份独立 PDF 一次交付 | A6（双 PDF 渲染脚本、核心 10 题预算与 DSH 双 PDF 下载端点通过验证） | 已验收 |

## 2. 工程全貌与目录结构

- `AGENTS.md`：仓库级工程规范与数据契约约束。
- `README.md`：项目总览、通用 Skill 与 DSH 插件使用指南。
- `schema/`：`dag.schema.json`、`session.schema.json`（全项目数据结构真源）。
- `core/`：共享 DAG 校验、拓扑调度、掌握度拟合、独立 HTML 可视化渲染与 CLI。
- `skill/whk-dag-tutor/`：标准 `SKILL.md` 技能包、建模/出题/诊断参考手册、材料提取与 CLI 脚本。
- `dsh-plugin/`：DeepSeek Harness（Cordis）独立插件（含 `cordis.patch.yml`、7 个 `ctx.tools` 工具、`ctx.skills` 自动挂载、HTTP API、左侧独立导航入口与右侧工作台面板）。

## 3. 实例登记表

| AG 编号 | 模型 / 角色 | 执行渠道 | 状态 |
|---|---|---|---|
| COORD | Gemini 4 Neon（主协调） | 当前主对话 | 运行中 |
| AG-001 | 内置子 agent（`self` · Core 引擎实现） | `invoke_subagent` | 已结束 |
| AG-002 | 内置子 agent（`self` · Skill 与预处理实现） | `invoke_subagent` | 已结束 |
| AG-003 | 内置子 agent（`self` · DSH 插件实现） | `invoke_subagent` | 已结束 |
| AG-004 | 内置子 agent（`self` · 独立审查） | `invoke_subagent` | 已结束 |

## 4. 任务追踪表

| 验收项 | 任务/修订 | 负责人与派发号 | 写入范围 | 实际状态 | 产物与证据 | 下一动作与启动条件 |
|---|---|---|---|---|---|---|
| A1-A5 | T01/r1 | COORD | `AGENTS.md`, `PROJECT_STATUS.md`, `schema/` | 已验收 | 规范与 JSON Schema 已落地 | 无 |
| A3, A4, A5 | T02/r1 | AG-001 · D0001 | `core/` | 已验收 | `core/test/core.test.mjs` 8/8 通过（含审查后枚举校验回归） | 无 |
| A1, A4 | T03/r1 | AG-002 · D0002 | `skill/whk-dag-tutor/` | 已验收 | `extract_materials.py` 多格式+降级实测通过，`whk_cli.mjs` 透传验证通过 | 无 |
| A2, A4 | T04/r2 | AG-003 · D0003 + COORD 缺陷修复 | `dsh-plugin/` | 已验收 | `dsh-plugin/test/plugin.test.mjs` 7/7 通过（已修复审查发现的 3 项 P1 与 3 项 P2） | 无 |
| A1-A5 | T05/r1 | AG-004 · D0004 | 只读审查 | 已验收 | 独立审查发现 3 项 P1（`whk_create_round` 补齐与重复提交防护、`WhkDagPanel` HTML/脚本转义、`cordis.patch.yml` 防重挂）与 3 项 P2，均已由主协调完成修复并复测通过 | 交付用户 |

## 5. 关键决策记录

- **D-01（共享引擎架构）**：`core/` 使用无外部运行时依赖的 Node 24 原生 ESM TypeScript，`skill/` 与 `dsh-plugin/` 共用同一套 DAG、拓扑选点、掌握度拟合与可视化渲染引擎，避免两套逻辑分叉。
- **D-02（DSH 独立入口设计）**：基于 DeepSeek Harness 的 Cordis 架构（`apply(ctx, config)` + `cordis.patch.yml`），插件注册 7 个 `ctx.tools` 工具、`ctx.skills` 技能提供者、`ctx.webServer` 5 个 HTTP 路由，以及客户端左侧独立导航入口与右侧独立工作台面板；`cordis.patch.yml` 显式拆分服务端与客户端挂载，防止重复注册。
- **D-03（预处理多格式策略）**：PDF 优先尝试 `pymupdf`/`pypdf`/`pdfplumber` 或 `mineru` CLI 并在无库时优雅降级；PPTX/DOCX 使用 Python 标准库 `zipfile` + XML 直接解析；Markdown/TXT 直接读取分段；图片生成尺寸与元数据清单供多模态模型审阅。
