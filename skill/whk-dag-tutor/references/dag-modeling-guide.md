# 知识点与做题方法 DAG 建模指南

本指南用于阶段 1：把预处理后的课本、讲义 PPT、错题笔记和习题集，拆解为可诊断、无环且符合 `schema/dag.schema.json` 的有向无环图（DAG）。

## 1. 四类节点的界定

`nodes[].kind` 严格取以下四个值，避免把“概念定义”和“解题套路”混在同一个节点里：

| `kind` | 含义 | 典型例子（数学 / 物理 / 化学） | 拆解判据 |
|---|---|---|---|
| `concept` | 核心概念、定义、物理量或基本分类 | 导数的几何意义、电场强度定义、氧化还原基本概念 | 回答“是什么、怎么定义、有哪些成立条件” |
| `theorem` | 定理、公式、定律、核心性质 | 拉格朗日中值定理、动能定理、盖斯定律 | 回答“满足什么前提就能推出什么结论” |
| `method` | 通性通法、标准计算或推导流程 | 洛必达法则求极限、正交分解列受力方程、离子方程式书写步骤 | 回答“按哪几步能稳定算出结果” |
| `pattern` | 高频题型、母题套路与综合模型 | 含参函数单调性分类讨论、传送带多过程动力学、滴定曲线离子浓度比较 | 回答“遇到哪类题设组合该怎么切入并串联多个方法” |

经验做法：先从教材/PPT 目录抽 `concept` 与 `theorem` 搭建底层骨架，再从例题、讲稿备注和题集中抽 `method` 与 `pattern` 挂到上层。

## 2. 粒度控制与节点规模

好的节点应当是**最小可独立诊断单元**：出一道题就能明确判断学生会不会这一块。

- **避免过粗**：不要把整章（如“导数全章”或“电磁感应”）建成一个节点，否则做错题无法定位是概念没懂、求导算错还是分类讨论漏界。
- **避免过细**：不要把单个代数移项或一条普通例题拆成节点，否则 DAG 臃肿、做题轮次失控。
- **推荐规模**：
  - 单个专题/单节讲义：6–12 个节点；
  - 完整一章或期中模块：12–25 个节点；
  - 整本教材复习：按章拆分子项目，避免单图超过 40 个节点。

## 3. 边类型与无环约束

`edges[]` 的方向固定为 **`from` → `to`**，表示掌握 `from` 是学好/做对 `to` 的前提或基础。

| `relation` | 语义 | 示例 |
|---|---|---|
| `prerequisite` | 强前置依赖：不懂 `from` 就几乎无法理解或完成 `to` | `deriv_def` → `deriv_monotonicity` |
| `applies_to` | 方法或定理应用到具体题型/场景 | `kinetic_energy_thm` → `conveyor_belt_pattern` |
| `extends` | 在已有概念/方法上的进阶推广或变式 | `basic_inequality` → `weighted_am_gm` |

`weight`（可选，0–1）用于表示依赖紧密程度，核心前置建议设 `0.8–1.0`，次要关联设 `0.4–0.6`。

### 防环策略

DAG 严禁出现任何有向环（例如 `A -> B -> A`）：

1. **互为印证的概念**：如“函数图像特征”与“代数单调性”，不要画双向边。拆成底层定义节点（`func_monotonicity_def`、`func_graph_read`）共同指向高层转化节点（`num_shape_combo`）。
2. **方法与题型**：边一律从 `concept` / `theorem` 指向 `method`，再从 `method` 指向 `pattern`，形成自底向上的层级流。
3. **写完必校验**：生成 `dag.json` 后必须运行 `node scripts/whk_cli.mjs validate <path>` 做拓扑环检测与悬空边检查。

## 4. 节点元数据与溯源规范

每个节点除必填字段外，建议补全以下字段以提升出题与诊断精度：

- `id`：仅含字母、数字、`_`、`-`（匹配 `^[A-Za-z0-9_-]+$`），语义清晰，如 `n01_deriv_def`、`m03_param_split`。
- `description`：1–2 句话说明该节点的考查边界。
- `keyPoints`：3–5 条核心判据、公式或操作步骤，越具体越好。
- `commonTraps`：2–4 条高频失分点（如“忽略定义域 `x > 0`”、“分类讨论漏掉 `a = 0` 退化情形”），后续出变式题和诊断会直接引用。
- `sourceRefs`：按 `<materialId>:<locator>` 标注来源，例如 `mat_01:p.12-14`、`mat_02:slide-5`、`mat_03:sec-2`，方便学生回查原讲义。
- `difficulty`：1–5 整数标尺：
  - `1`：概念辨析 / 直接套公式
  - `2`：单步标准计算或基础性质应用
  - `3`：常规中档题（2–3 步推理或简单分类）
  - `4`：综合方法 / 含参讨论 / 多过程模型
  - `5`：压轴题型 / 强构造技巧
- 初始 `mastery` 统一设为：

```json
{
  "status": "untested",
  "score": 0,
  "confidence": 0,
  "attempts": 0,
  "lastTestedAt": null,
  "lastDiagnosis": "",
  "weakTags": []
}
```

## 5. 最小合法 `dag.json` 片段示例

```json
{
  "version": "1.0.0",
  "projectId": "math-deriv-01",
  "title": "导数与函数单调性专题",
  "subject": "高中数学",
  "createdAt": "2026-12-17T10:00:00Z",
  "updatedAt": "2026-12-17T10:00:00Z",
  "materials": [
    {
      "id": "mat_01",
      "path": "materials/deriv_lecture.pdf",
      "format": "pdf",
      "title": "导数应用讲义",
      "pageCount": 18,
      "summary": "涵盖导数定义、求导法则、单调性判定与含参分类讨论。"
    }
  ],
  "nodes": [
    {
      "id": "c01_deriv_sign",
      "title": "导数符号与单调性关系",
      "kind": "theorem",
      "description": "利用 f'(x) 在区间上的正负判断 f(x) 的单调增减。",
      "keyPoints": [
        "先确定函数定义域",
        "区间内 f'(x) >= 0 且不恒为 0 则单调递增"
      ],
      "commonTraps": [
        "忘记先求定义域直接解不等式",
        "把 f'(x) > 0 误当成单调递增的必要条件"
      ],
      "sourceRefs": ["mat_01:p.3-5"],
      "difficulty": 2,
      "mastery": {
        "status": "untested",
        "score": 0,
        "confidence": 0,
        "attempts": 0,
        "lastTestedAt": null,
        "lastDiagnosis": "",
        "weakTags": []
      }
    },
    {
      "id": "p01_param_mono",
      "title": "含参函数单调性分类讨论",
      "kind": "pattern",
      "description": "对导函数分子含参数的二次或一次式按根的大小与定义域分区讨论。",
      "keyPoints": [
        "通分整理导函数并因式分解",
        "按最高次项系数是否为 0、判别式与根落点分段"
      ],
      "commonTraps": [
        "漏讨最高次项系数为 0 的退化情形",
        "根的大小比较未与定义域端点对齐"
      ],
      "sourceRefs": ["mat_01:p.11-15"],
      "difficulty": 4,
      "mastery": {
        "status": "untested",
        "score": 0,
        "confidence": 0,
        "attempts": 0,
        "lastTestedAt": null,
        "lastDiagnosis": "",
        "weakTags": []
      }
    }
  ],
  "edges": [
    {
      "from": "c01_deriv_sign",
      "to": "p01_param_mono",
      "relation": "prerequisite",
      "weight": 1.0
    }
  ]
}
```
