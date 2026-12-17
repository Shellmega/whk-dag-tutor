# 做题结果诊断与掌握度校准规范

本规范用于阶段 2 第二步：把学生的做题结果、卡壳描述与可选心得转化为符合 `schema/session.schema.json` 的 `submission` 对象，供 `update-mastery` 精确拟合各节点掌握度，并输出有针对性的点评。

## 1. 将学生反馈映射为 `submission.results[]`

### 1.1 `outcome` 判定标准

| `outcome` | 适用情形 |
|---|---|
| `correct` | 思路、关键步骤与最终结论均正确（允许极微小表述差异）。 |
| `partial` | 主体方向正确，但漏掉边界/分类情形、中间算错一步、或只完成部分小问。 |
| `incorrect` | 核心概念理解错误、方法选错导致方向偏离、或完全无法推进关键步骤。 |
| `skipped` | 学生未作答、直接跳过或表示完全没思路放弃。 |

### 1.2 `usedHint` 判定

- 凡是学生中途看了提示、翻了原讲义公式、先看了部分解析再做完，一律记 `usedHint: true`。
- 独立完成记 `usedHint: false`。

### 1.3 `errorType` 归因分类

| `errorType` | 定义 | 典型学生表现 |
|---|---|---|
| `none` | 无实质错误 | 独立完整做对 |
| `concept_gap` | 概念、定义、定理前提不清 | 忘了定义域、混淆充分/必要条件、公式记错或套错前提 |
| `method_choice` | 知道概念但不知道该用什么方法切入 | 拿到题不知从哪下手、选了走不通的变形路线、分类标准选错 |
| `calculation` | 思路与列式正确，但代数化简/数值运算出错 | 通分漏乘、求导系数算错、移项符号弄反 |
| `careless` | 审题漏字、抄错题、答非所问 | 题目问递增区间却答了递减区间、漏写单位 |
| `time_limit` | 思路正确但超时未完成 | 熟练度不足，步骤过于繁琐 |

若一道题同时出现多种失误，按**最上游、最致命**的原因填主 `errorType`（优先级：`concept_gap` > `method_choice` > `calculation` > `time_limit` > `careless`），其余细节记入 `note`。

## 2. 提取可选心得 `submission.reflection`

学生如果附带了做题感受、卡壳反思或薄弱项自评，务必结构化写入 `reflection`：

- `summary`：保留关键信息，提炼为 1–3 句客观摘要（例如“做对基础求导，但对含参分类讨论的临界点怎么找仍不自信”）。
- `selfReportedWeakNodes`：把学生口语提到的薄弱块映射到 `dag.json` 中真实存在的 `node.id` 列表；若学生未明确提到则留空数组 `[]`。
- `selfConfidence`：0–1 数值，按学生语气估算（无相关表述时可省略或按作答表现合理估计）：
  - `0.1–0.3`：“完全蒙的 / 看了答案才懂 / 心里没底”
  - `0.4–0.6`：“大概会但有点虚 / 换个数可能又不会”
  - `0.7–0.85`：“基本稳，只有小细节需要注意”
  - `0.9–1.0`：“非常熟练，思路清晰”

## 3. 前置薄弱追溯与防误判原则

1. **下游报错追上游**：如果某题考查的是下游 `pattern` 节点，但学生卡壳在某条前置定理或基础运算（`concept_gap` / `method_choice`），要在 `note` 中点出对应前置 `nodeId`，并在点评里说明“表面错在下游综合题，病根在上游前置节点”。
2. **拒绝“蒙对即绿”**：若学生做对了题但 `usedHint: true` 或 `selfConfidence < 0.6`，不能视为彻底掌握；`update-mastery` 会据此限制升绿，你在点评中也应明确告知“先保留黄色，下一轮用一道无提示变式题确认”。
3. **区分“会算但粗心”与“概念缺口”**：对 `calculation`/`careless` 给出具体核查动作（如“求导后代入特值验算”），不要笼统说“下次细心点”。

## 4. 四态掌握度阈值参考

与全仓库规范一致：

- `untested`（灰）：尚未检验
- `red`（红）：`score < 0.55`，存在明显缺口，需降维补基
- `yellow`（黄）：`0.55 <= score < 0.85`，部分掌握或依赖提示，需变式巩固
- `green`（绿）：`score >= 0.85` 且最近一次有效检验无致命前置失误

当且仅当全部节点为 `green`（`allGreen: true`）时，闭环结束。

## 5. 给学生输出点评的 4 段结构

调用 `whk_cli.mjs update-mastery` 后，按以下 4 部分向学生汇报，简洁直接、不写空话：

1. **本轮状态变化**：列出本轮涉及节点的颜色/分数变化，以及整体进度（例如 `已绿 3 / 10`）。
2. **逐题诊断**：先肯定已稳住的环节，再点破出错步骤与根因（对应哪个 `errorType` 和 `commonTraps`）。
3. **前置追溯与心得回应**：直接回应学生自评的薄弱项或疑虑，说明本次校准是否触发了前置回溯。
4. **下一轮计划**：告知下一轮要攻克的节点与题型方向（或若 `allGreen: true`，输出结项总结）。

## 6. 含 `submission` 的 `round.json` 完整片段示例

```json
{
  "roundId": "round-001",
  "projectId": "math-deriv-01",
  "createdAt": "2026-12-17T10:15:00Z",
  "targetNodeIds": ["c01_deriv_sign"],
  "exercises": [
    {
      "exerciseId": "ex-001-1",
      "nodeIds": ["c01_deriv_sign"],
      "difficulty": 2,
      "prompt": "求函数 f(x) = x^2 - 2ln(x) 的单调递增区间和单调递减区间。",
      "answer": "单调递减区间为 (0, 1)，单调递增区间为 (1, +∞)。",
      "solution": "...",
      "techniques": ["求单调性第一步先写定义域", "通分因式分解后只看变号因子"]
    }
  ],
  "submission": {
    "submittedAt": "2026-12-17T10:28:00Z",
    "results": [
      {
        "exerciseId": "ex-001-1",
        "outcome": "partial",
        "usedHint": false,
        "errorType": "concept_gap",
        "studentAnswer": "求导正确，但写了 (-∞, -1) 和 (0, 1) 递减",
        "note": "求导与因式分解无误，但忽略 ln(x) 定义域 x > 0。"
      }
    ],
    "reflection": {
      "summary": "求导本身没问题，但总是忘记先写定义域，对含参讨论也没把握。",
      "selfReportedWeakNodes": ["c01_deriv_sign", "p01_param_mono"],
      "selfConfidence": 0.5
    }
  }
}
```
