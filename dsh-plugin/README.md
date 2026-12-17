# dsh-plugin-whk-dag

面向 DeepSeek Harness（DSH / Cordis 架构）的文化课知识点与做题方法 DAG 诊断插件。该插件把 `core/` 拓扑诊断引擎与 `skill/whk-dag-tutor/` 辅导规范接入 DSH，并在 Web 端挂载独立入口与专属刷题诊断工作台，不与日常对话流混杂。

## 目录结构

- `package.json`：插件清单与 DSH bundle/entry 元数据
- `cordis.patch.yml`：本地 overlay 挂载配置（支持 `web`、`headless`、`cli` profile）
- `src/index.ts`：Cordis 主入口（`name = 'whk-dag'`，`inject = ['tools']`，按需优雅挂载 `skills`、`webServer`、`slots`、`sidebarRightTabs`）
- `src/tools.ts`：向 `ctx.tools` 注册 6 个 Agent 工具
- `src/skill-provider.ts`：向 `ctx.skills` 暴露 `whk-dag-tutor` 技能与参考规范
- `src/server.ts`：向 `ctx.webServer` 挂载 4 个项目与图谱 HTTP API
- `src/client/index.ts` 与 `src/client/WhkDagPanel.ts`：左侧边栏独立入口「WHK 刷题诊断」与右侧独立工作台面板 `whk-dag-studio`
- `src/store.ts`：多科目/多项目本地文件持久化（带路径防穿越校验）
- `test/plugin.test.mjs`：基于 Node 内置 `node:test` 的模拟 Cordis 全链路自动化测试

## 本地挂载与启动

在仓库根目录通过 `--patch` 挂载运行：

```bash
# Web 模式（含独立侧边栏入口与右侧刷题诊断工作台）
dsh web --patch ./dsh-plugin/cordis.patch.yml

# 无头 / CLI 模式（仅加载 Agent 工具与技能提供者，跳过客户端 UI）
dsh headless --patch ./dsh-plugin/cordis.patch.yml
```

可在 `cordis.patch.yml` 中按需调整配置项：

- `dataDir`：项目数据存储根目录（默认 `./.whk-dag-data`），每个项目独立存于 `<dataDir>/<projectId>/`
- `defaultMaxNodes`：每轮拓扑前沿默认选点数（默认 `3`）
- `pythonBin`：运行材料预处理脚本的 Python 可执行文件（默认 `python`）
- `apiPrefix`：HTTP API 路由前缀（默认 `/api/plugins/whk-dag`）

## 核心工作流

插件与 `skill/whk-dag-tutor/SKILL.md` 保持同一套教学与诊断流程：

1. **材料预处理与 DAG 构建**：通过 `whk_preprocess_materials` 提取 PDF（主）、PPTX（次）及其他格式材料，再调用 `whk_save_dag` 校验无环并生成离线 `dag.html`。
2. **循环前导学（重要定义与核心公式精讲）**：在第一轮出题前，Agent 依据 `ctx.skills` 挂载的 `whk-dag-tutor` 规范，筛选 DAG 中支撑后续题型与方法的关键 `concept` 和 `theorem` 节点，按拓扑序精讲定义与适用条件、核心公式及符号边界、直观理解与高频混淆点；确认学生理解或完成追问后再开练。
3. **拓扑序出题—反馈诊断闭环（直至全绿）**：调用 `whk_topo_next` 按拓扑序选取前沿节点并出题（默认约 10 题，参考学科网排版，提供《试题卷》与《解析卷》双 PDF），学生在工作台或对话中提交作答结果与可选心得，由 `whk_submit_round` 更新四态掌握度并重绘图谱，循环推进直至整个 DAG 全部变绿。

## 独立入口与交互闭环

1. 在 DSH 左侧边栏点击固定入口 **「WHK 刷题诊断」**（slot: `sidebar.left.entries`），即可在右侧打开独立工作台 **「WHK 知识图谱与刷题诊断台」**（tabId: `whk-dag-studio`）。
2. 工作台内置四个区域：
   - 顶部项目切换栏与全绿状态徽章；
   - 四态（灰/红/黄/绿）交互式 DAG 可视化图谱；
   - 当前拓扑前沿节点推荐与本轮习题/可折叠解析区；
   - 做题结果勾选、可选心得与自评薄弱项表单，以及「回传 Agent 进入下一轮」快捷按钮。

## Agent 工具清单（`ctx.tools`）

| 工具名 | 作用 |
| --- | --- |
| `whk_preprocess_materials` | 调用 `extract_materials.py` 解析 PDF/PPTX/DOCX/MD/TXT/图片并返回结构化切片 |
| `whk_save_dag` | 校验无环与字段完整性，保存 `dag.json` 并生成离线 `dag.html` |
| `whk_get_dag_status` | 返回整体掌握度统计、全绿判定与分层进度 |
| `whk_topo_next` | 按拓扑序返回下一轮前沿节点、入选理由与建议题量/难度 |
| `whk_submit_round` | 提交习题结果与可选心得，拟合更新掌握度、落盘并重绘 `dag.html` |
| `whk_render_dag` | 重新渲染最新离线交互式 `dag.html` 并返回本地路径与预览 URL |

## HTTP API 清单（`ctx.webServer`）

- `GET /api/plugins/whk-dag/projects`：列出所有科目 DAG 项目及绿度进度
- `GET /api/plugins/whk-dag/projects/:id/dag`：返回指定项目 DAG、分层进度、拓扑前沿与轮次记录
- `GET /api/plugins/whk-dag/projects/:id/view`：直接返回 `renderDagHtml` 渲染的交互式 HTML
- `POST /api/plugins/whk-dag/projects/:id/submit`：接收网页端提交的做题结果与可选心得，实时更新掌握度并返回最新状态

## 运行测试

在仓库根目录执行（要求 Node 24+，无需安装外部依赖）：

```bash
node --test dsh-plugin/test/plugin.test.mjs
```
