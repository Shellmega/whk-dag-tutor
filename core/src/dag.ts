import type {
  BlockedRedNodeInfo,
  DagValidationResult,
  EdgeRelation,
  LayerProgress,
  MasteryStatus,
  MaterialFormat,
  NextNodesResult,
  NodeKind,
  ProgressSummary,
  SelectedNodeRecommendation,
  SelectNextNodesOptions,
  TopologicalSortResult,
  ValidationIssue,
  WhkDag,
} from './types.ts';

const VALID_MATERIAL_FORMATS = new Set<MaterialFormat>([
  'pdf',
  'pptx',
  'ppt',
  'md',
  'txt',
  'docx',
  'image',
  'other',
]);

const VALID_NODE_KINDS = new Set<NodeKind>([
  'concept',
  'method',
  'pattern',
  'theorem',
]);

const VALID_MASTERY_STATUSES = new Set<MasteryStatus>([
  'untested',
  'red',
  'yellow',
  'green',
]);

const VALID_EDGE_RELATIONS = new Set<EdgeRelation>([
  'prerequisite',
  'applies_to',
  'extends',
]);

const NODE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function validateDag(dag: unknown): DagValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  let cycleNodes: string[] = [];

  if (!isRecord(dag)) {
    return {
      valid: false,
      errors: [
        {
          code: 'INVALID_ROOT',
          path: '$',
          message: 'DAG 根节点必须是一个 JSON 对象。',
        },
      ],
      warnings,
      cycleNodes,
    };
  }

  if (dag.version !== '1.0.0') {
    errors.push({
      code: 'INVALID_VERSION',
      path: '$.version',
      message: `version 必须为 "1.0.0"，实际收到 ${JSON.stringify(dag.version)}。`,
    });
  }

  for (const field of ['projectId', 'title', 'subject', 'createdAt', 'updatedAt'] as const) {
    if (!isNonEmptyString(dag[field])) {
      errors.push({
        code: 'MISSING_REQUIRED_FIELD',
        path: `$.${field}`,
        message: `缺少必填非空字符串字段 ${field}。`,
      });
    }
  }

  if (!Array.isArray(dag.materials)) {
    errors.push({
      code: 'INVALID_MATERIALS',
      path: '$.materials',
      message: 'materials 必须为数组。',
    });
  } else {
    dag.materials.forEach((mat, index) => {
      const basePath = `$.materials[${index}]`;
      if (!isRecord(mat)) {
        errors.push({
          code: 'INVALID_MATERIAL_ITEM',
          path: basePath,
          message: '材料项必须为对象。',
        });
        return;
      }
      for (const reqField of ['id', 'path', 'title'] as const) {
        if (!isNonEmptyString(mat[reqField])) {
          errors.push({
            code: 'MISSING_MATERIAL_FIELD',
            path: `${basePath}.${reqField}`,
            message: `材料项缺少必填字段 ${reqField}。`,
          });
        }
      }
      if (typeof mat.format !== 'string' || !VALID_MATERIAL_FORMATS.has(mat.format as MaterialFormat)) {
        errors.push({
          code: 'INVALID_MATERIAL_FORMAT',
          path: `${basePath}.format`,
          message: `材料格式无效：${JSON.stringify(mat.format)}。`,
        });
      }
      if (
        mat.pageCount !== undefined &&
        (typeof mat.pageCount !== 'number' || !Number.isInteger(mat.pageCount) || mat.pageCount < 0)
      ) {
        errors.push({
          code: 'INVALID_PAGE_COUNT',
          path: `${basePath}.pageCount`,
          message: 'pageCount 必须为非负整数。',
        });
      }
    });
  }

  const nodeIds = new Set<string>();
  const validNodeOrder: string[] = [];

  if (!Array.isArray(dag.nodes) || dag.nodes.length === 0) {
    errors.push({
      code: 'INVALID_NODES',
      path: '$.nodes',
      message: 'nodes 必须为非空数组。',
    });
  } else {
    dag.nodes.forEach((node, index) => {
      const basePath = `$.nodes[${index}]`;
      if (!isRecord(node)) {
        errors.push({
          code: 'INVALID_NODE',
          path: basePath,
          message: '节点必须为对象。',
        });
        return;
      }

      if (typeof node.id !== 'string' || !NODE_ID_PATTERN.test(node.id)) {
        errors.push({
          code: 'INVALID_NODE_ID',
          path: `${basePath}.id`,
          message: `节点 id 必须匹配 ^[A-Za-z0-9_-]+$，实际为 ${JSON.stringify(node.id)}。`,
        });
      } else if (nodeIds.has(node.id)) {
        errors.push({
          code: 'DUPLICATE_NODE_ID',
          path: `${basePath}.id`,
          message: `存在重复节点 id：${node.id}。`,
        });
      } else {
        nodeIds.add(node.id);
        validNodeOrder.push(node.id);
      }

      if (!isNonEmptyString(node.title)) {
        errors.push({
          code: 'INVALID_NODE_TITLE',
          path: `${basePath}.title`,
          message: '节点 title 必须为非空字符串。',
        });
      }

      if (typeof node.kind !== 'string' || !VALID_NODE_KINDS.has(node.kind as NodeKind)) {
        errors.push({
          code: 'INVALID_NODE_KIND',
          path: `${basePath}.kind`,
          message: `节点 kind 无效：${JSON.stringify(node.kind)}。`,
        });
      }

      if (
        typeof node.difficulty !== 'number' ||
        !Number.isInteger(node.difficulty) ||
        node.difficulty < 1 ||
        node.difficulty > 5
      ) {
        errors.push({
          code: 'INVALID_DIFFICULTY',
          path: `${basePath}.difficulty`,
          message: '节点 difficulty 必须为 1 到 5 的整数。',
        });
      }

      if (!isRecord(node.mastery)) {
        errors.push({
          code: 'MISSING_MASTERY',
          path: `${basePath}.mastery`,
          message: '节点缺少 mastery 对象。',
        });
      } else {
        const m = node.mastery;
        if (typeof m.status !== 'string' || !VALID_MASTERY_STATUSES.has(m.status as MasteryStatus)) {
          errors.push({
            code: 'INVALID_MASTERY_STATUS',
            path: `${basePath}.mastery.status`,
            message: `mastery.status 无效：${JSON.stringify(m.status)}。`,
          });
        }
        if (typeof m.score !== 'number' || Number.isNaN(m.score) || m.score < 0 || m.score > 1) {
          errors.push({
            code: 'INVALID_MASTERY_SCORE',
            path: `${basePath}.mastery.score`,
            message: 'mastery.score 必须为 [0, 1] 区间内的数值。',
          });
        }
        if (
          typeof m.confidence !== 'number' ||
          Number.isNaN(m.confidence) ||
          m.confidence < 0 ||
          m.confidence > 1
        ) {
          errors.push({
            code: 'INVALID_MASTERY_CONFIDENCE',
            path: `${basePath}.mastery.confidence`,
            message: 'mastery.confidence 必须为 [0, 1] 区间内的数值。',
          });
        }
        if (typeof m.attempts !== 'number' || !Number.isInteger(m.attempts) || m.attempts < 0) {
          errors.push({
            code: 'INVALID_MASTERY_ATTEMPTS',
            path: `${basePath}.mastery.attempts`,
            message: 'mastery.attempts 必须为非负整数。',
          });
        }
      }
    });
  }

  const validEdges: Array<{ from: string; to: string }> = [];
  const edgeKeys = new Set<string>();

  if (!Array.isArray(dag.edges)) {
    errors.push({
      code: 'INVALID_EDGES',
      path: '$.edges',
      message: 'edges 必须为数组。',
    });
  } else {
    dag.edges.forEach((edge, index) => {
      const basePath = `$.edges[${index}]`;
      if (!isRecord(edge)) {
        errors.push({
          code: 'INVALID_EDGE',
          path: basePath,
          message: '边必须为对象。',
        });
        return;
      }

      const from = edge.from;
      const to = edge.to;

      if (typeof from !== 'string' || !nodeIds.has(from)) {
        errors.push({
          code: 'UNKNOWN_EDGE_FROM',
          path: `${basePath}.from`,
          message: `边起点不存在于 nodes 中：${JSON.stringify(from)}。`,
        });
      }
      if (typeof to !== 'string' || !nodeIds.has(to)) {
        errors.push({
          code: 'UNKNOWN_EDGE_TO',
          path: `${basePath}.to`,
          message: `边终点不存在于 nodes 中：${JSON.stringify(to)}。`,
        });
      }
      if (typeof from === 'string' && typeof to === 'string' && from === to) {
        errors.push({
          code: 'SELF_LOOP',
          path: basePath,
          message: `检测到自环边：${from} -> ${to}。`,
        });
      }
      if (typeof edge.relation !== 'string' || !VALID_EDGE_RELATIONS.has(edge.relation as EdgeRelation)) {
        errors.push({
          code: 'INVALID_EDGE_RELATION',
          path: `${basePath}.relation`,
          message: `边 relation 无效：${JSON.stringify(edge.relation)}。`,
        });
      }
      if (
        edge.weight !== undefined &&
        (typeof edge.weight !== 'number' || Number.isNaN(edge.weight) || edge.weight < 0 || edge.weight > 1)
      ) {
        errors.push({
          code: 'INVALID_EDGE_WEIGHT',
          path: `${basePath}.weight`,
          message: '边 weight 必须为 [0, 1] 区间内的数值。',
        });
      }

      if (
        typeof from === 'string' &&
        typeof to === 'string' &&
        from !== to &&
        nodeIds.has(from) &&
        nodeIds.has(to)
      ) {
        const edgeKey = `${from}->${to}:${String(edge.relation)}`;
        if (edgeKeys.has(edgeKey)) {
          warnings.push({
            code: 'DUPLICATE_EDGE',
            path: basePath,
            message: `存在重复边：${from} -> ${to} (${String(edge.relation)})。`,
          });
        } else {
          edgeKeys.add(edgeKey);
        }
        validEdges.push({ from, to });
      }
    });
  }

  // Kahn's algorithm for cycle detection
  if (validNodeOrder.length > 0) {
    const inDegree = new Map<string, number>();
    const outDegree = new Map<string, number>();
    const adj = new Map<string, string[]>();
    const revAdj = new Map<string, string[]>();

    for (const id of validNodeOrder) {
      inDegree.set(id, 0);
      outDegree.set(id, 0);
      adj.set(id, []);
      revAdj.set(id, []);
    }

    for (const { from, to } of validEdges) {
      adj.get(from)!.push(to);
      revAdj.get(to)!.push(from);
      inDegree.set(to, (inDegree.get(to) ?? 0) + 1);
      outDegree.set(from, (outDegree.get(from) ?? 0) + 1);
    }

    const queue: string[] = [];
    for (const id of validNodeOrder) {
      if ((inDegree.get(id) ?? 0) === 0) {
        queue.push(id);
      }
    }

    let visitedCount = 0;
    const removed = new Set<string>();
    while (queue.length > 0) {
      const current = queue.shift()!;
      removed.add(current);
      visitedCount += 1;
      for (const next of adj.get(current) ?? []) {
        const nextDeg = (inDegree.get(next) ?? 0) - 1;
        inDegree.set(next, nextDeg);
        if (nextDeg === 0) {
          queue.push(next);
        }
      }
    }

    if (visitedCount < validNodeOrder.length) {
      // Prune nodes with out-degree 0 in the remaining subgraph to isolate actual cycle participants
      const remaining = new Set<string>(validNodeOrder.filter((id) => !removed.has(id)));
      const remOut = new Map<string, number>();
      for (const id of remaining) {
        const count = (adj.get(id) ?? []).filter((next) => remaining.has(next)).length;
        remOut.set(id, count);
      }
      const sinkQueue: string[] = [];
      for (const [id, deg] of remOut.entries()) {
        if (deg === 0) {
          sinkQueue.push(id);
        }
      }
      while (sinkQueue.length > 0) {
        const sink = sinkQueue.shift()!;
        remaining.delete(sink);
        for (const prev of revAdj.get(sink) ?? []) {
          if (!remaining.has(prev)) continue;
          const nextOut = (remOut.get(prev) ?? 0) - 1;
          remOut.set(prev, nextOut);
          if (nextOut === 0) {
            sinkQueue.push(prev);
          }
        }
      }

      cycleNodes = validNodeOrder.filter((id) => remaining.has(id));
      if (cycleNodes.length === 0) {
        cycleNodes = validNodeOrder.filter((id) => !removed.has(id));
      }

      errors.push({
        code: 'CYCLE_DETECTED',
        path: '$.edges',
        message: `检测到有向环，成环节点：${cycleNodes.join(', ')}。`,
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    cycleNodes,
  };
}

export function topologicalSort(dag: WhkDag): TopologicalSortResult {
  const indexMap = new Map<string, number>();
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  const layers: Record<string, number> = {};

  dag.nodes.forEach((node, idx) => {
    indexMap.set(node.id, idx);
    inDegree.set(node.id, 0);
    adj.set(node.id, []);
    layers[node.id] = 0;
  });

  for (const edge of dag.edges) {
    if (edge.from === edge.to) {
      throw new Error(`DAG 存在自环边：${edge.from} -> ${edge.to}`);
    }
    if (!adj.has(edge.from) || !adj.has(edge.to)) {
      throw new Error(`边端点不存在：${edge.from} -> ${edge.to}`);
    }
    adj.get(edge.from)!.push(edge.to);
    inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
  }

  const ready: string[] = [];
  for (const node of dag.nodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      ready.push(node.id);
    }
  }

  const order: string[] = [];
  while (ready.length > 0) {
    ready.sort((a, b) => {
      const layerDiff = layers[a] - layers[b];
      if (layerDiff !== 0) return layerDiff;
      return (indexMap.get(a) ?? 0) - (indexMap.get(b) ?? 0);
    });

    const current = ready.shift()!;
    order.push(current);

    for (const next of adj.get(current) ?? []) {
      layers[next] = Math.max(layers[next], layers[current] + 1);
      const nextDeg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) {
        ready.push(next);
      }
    }
  }

  if (order.length !== dag.nodes.length) {
    const validation = validateDag(dag);
    throw new Error(
      `DAG 存在环，无法进行拓扑排序。成环节点：${validation.cycleNodes.join(', ')}`,
    );
  }

  let maxLayer = 0;
  for (const id of order) {
    if (layers[id] > maxLayer) {
      maxLayer = layers[id];
    }
  }

  const nodesByLayer: string[][] = Array.from({ length: maxLayer + 1 }, () => []);
  for (const id of order) {
    nodesByLayer[layers[id]].push(id);
  }

  return {
    order,
    layers,
    maxLayer,
    nodesByLayer,
  };
}

export function isAllGreen(dag: WhkDag): boolean {
  return dag.nodes.length > 0 && dag.nodes.every((node) => node.mastery.status === 'green');
}

export function getProgressSummary(dag: WhkDag): ProgressSummary {
  const topo = topologicalSort(dag);
  const nodeMap = new Map(dag.nodes.map((node) => [node.id, node]));

  let green = 0;
  let yellow = 0;
  let red = 0;
  let untested = 0;
  let scoreSum = 0;
  let confidenceSum = 0;

  for (const node of dag.nodes) {
    if (node.mastery.status === 'green') green += 1;
    else if (node.mastery.status === 'yellow') yellow += 1;
    else if (node.mastery.status === 'red') red += 1;
    else untested += 1;

    scoreSum += node.mastery.score;
    confidenceSum += node.mastery.confidence;
  }

  const total = dag.nodes.length;
  const byLayer: LayerProgress[] = topo.nodesByLayer.map((nodeIds, layer) => {
    let lGreen = 0;
    let lYellow = 0;
    let lRed = 0;
    let lUntested = 0;
    for (const id of nodeIds) {
      const status = nodeMap.get(id)!.mastery.status;
      if (status === 'green') lGreen += 1;
      else if (status === 'yellow') lYellow += 1;
      else if (status === 'red') lRed += 1;
      else lUntested += 1;
    }
    return {
      layer,
      total: nodeIds.length,
      green: lGreen,
      yellow: lYellow,
      red: lRed,
      untested: lUntested,
      nodeIds,
    };
  });

  return {
    total,
    green,
    yellow,
    red,
    untested,
    allGreen: total > 0 && green === total,
    greenRatio: total > 0 ? round4(green / total) : 0,
    averageScore: total > 0 ? round4(scoreSum / total) : 0,
    averageConfidence: total > 0 ? round4(confidenceSum / total) : 0,
    byLayer,
  };
}

function getSuggestedPracticePlan(
  status: MasteryStatus,
  difficulty: number,
): { count: number; range: [number, number] } {
  const clampDiff = (d: number) => Math.max(1, Math.min(5, d));
  if (status === 'red') {
    return {
      count: 3,
      range: [clampDiff(difficulty - 1), clampDiff(difficulty)],
    };
  }
  if (status === 'yellow') {
    return {
      count: 2,
      range: [clampDiff(difficulty), clampDiff(difficulty + 1)],
    };
  }
  return {
    count: 2,
    range: [clampDiff(difficulty - 1), clampDiff(difficulty)],
  };
}

export function selectNextNodes(
  dag: WhkDag,
  options: SelectNextNodesOptions = {},
): NextNodesResult {
  const maxNodes = Math.max(1, Math.floor(options.maxNodes ?? 4));
  const targetTotalQuestions = Math.max(1, Math.floor(options.targetTotalQuestions ?? 10));
  const topo = topologicalSort(dag);

  if (isAllGreen(dag)) {
    return {
      allGreen: true,
      targetTotalQuestions: 0,
      selected: [],
      blockedRedNodes: [],
      summary: '整个 DAG 已全绿，所有知识点与做题方法均已掌握。',
    };
  }

  const nodeMap = new Map(dag.nodes.map((node) => [node.id, node]));
  const indexMap = new Map(dag.nodes.map((node, idx) => [node.id, idx]));
  const parentsMap = new Map<string, string[]>();
  const outDegreeMap = new Map<string, number>();

  for (const node of dag.nodes) {
    parentsMap.set(node.id, []);
    outDegreeMap.set(node.id, 0);
  }

  for (const edge of dag.edges) {
    parentsMap.get(edge.to)!.push(edge.from);
    outDegreeMap.set(edge.from, (outDegreeMap.get(edge.from) ?? 0) + 1);
  }

  const isFrontier = (nodeId: string): boolean => {
    const node = nodeMap.get(nodeId)!;
    if (node.mastery.status === 'green') return false;
    const parents = parentsMap.get(nodeId) ?? [];
    return parents.every((parentId) => nodeMap.get(parentId)!.mastery.status === 'green');
  };

  const frontierIds = topo.order.filter((id) => isFrontier(id));
  const frontierSet = new Set(frontierIds);

  // Detect red nodes whose prerequisites are not all green, and trace earliest-layer non-green ancestors
  const unblocksRedMap = new Map<string, string[]>();
  const blockedRedNodes: BlockedRedNodeInfo[] = [];

  for (const node of dag.nodes) {
    if (node.mastery.status !== 'red' || frontierSet.has(node.id)) {
      continue;
    }

    const visited = new Set<string>();
    const queue = [...(parentsMap.get(node.id) ?? [])];
    const nonGreenAncestors: string[] = [];

    while (queue.length > 0) {
      const parentId = queue.shift()!;
      if (visited.has(parentId)) continue;
      visited.add(parentId);

      const parentNode = nodeMap.get(parentId)!;
      if (parentNode.mastery.status !== 'green') {
        nonGreenAncestors.push(parentId);
      }
      for (const grandParentId of parentsMap.get(parentId) ?? []) {
        if (!visited.has(grandParentId)) {
          queue.push(grandParentId);
        }
      }
    }

    if (nonGreenAncestors.length > 0) {
      const minLayer = Math.min(...nonGreenAncestors.map((id) => topo.layers[id]));
      const earliestBlockers = nonGreenAncestors.filter(
        (id) => topo.layers[id] === minLayer && frontierSet.has(id),
      );
      const fallbackBlockers =
        earliestBlockers.length > 0
          ? earliestBlockers
          : nonGreenAncestors.filter((id) => frontierSet.has(id));

      blockedRedNodes.push({
        nodeId: node.id,
        title: node.title,
        blockingPrerequisiteIds: fallbackBlockers,
      });

      for (const blockerId of fallbackBlockers) {
        const list = unblocksRedMap.get(blockerId) ?? [];
        if (!list.includes(node.id)) {
          list.push(node.id);
        }
        unblocksRedMap.set(blockerId, list);
      }
    }
  }

  const getTier = (nodeId: string): number => {
    const status = nodeMap.get(nodeId)!.mastery.status;
    const unblocksRed = (unblocksRedMap.get(nodeId) ?? []).length > 0;
    if (status === 'red') return 0;
    if (unblocksRed) return 1;
    if (status === 'yellow') return 2;
    return 3; // untested
  };

  const ranked = [...frontierIds].sort((a, b) => {
    const tierDiff = getTier(a) - getTier(b);
    if (tierDiff !== 0) return tierDiff;

    const layerDiff = topo.layers[a] - topo.layers[b];
    if (layerDiff !== 0) return layerDiff;

    const outDiff = (outDegreeMap.get(b) ?? 0) - (outDegreeMap.get(a) ?? 0);
    if (outDiff !== 0) return outDiff;

    return (indexMap.get(a) ?? 0) - (indexMap.get(b) ?? 0);
  });

  const selected: SelectedNodeRecommendation[] = ranked
    .slice(0, maxNodes)
    .map((nodeId, idx) => {
      const node = nodeMap.get(nodeId)!;
      const layer = topo.layers[nodeId];
      const outDegree = outDegreeMap.get(nodeId) ?? 0;
      const unblocksRedNodeIds = unblocksRedMap.get(nodeId) ?? [];
      const plan = getSuggestedPracticePlan(node.mastery.status, node.difficulty);

      const reasonParts: string[] = [];
      if (node.mastery.status === 'red') {
        reasonParts.push('前置已全绿但当前节点为薄弱(红)，需优先攻克');
      } else if (unblocksRedNodeIds.length > 0) {
        const redTitles = unblocksRedNodeIds
          .map((id) => `「${nodeMap.get(id)!.title}」`)
          .join('、');
        reasonParts.push(
          `处于最早非绿前置层(第 ${layer} 层)，直接阻塞下游薄弱节点 ${redTitles}`,
        );
      } else if (node.mastery.status === 'yellow') {
        reasonParts.push('前置已全绿且当前为部分掌握(黄)，需巩固至稳定掌握');
      } else {
        reasonParts.push('前置已全绿且尚未检验(灰)，进入本轮拓扑前沿诊断');
      }

      if (outDegree > 0) {
        reasonParts.push(`支撑 ${outDegree} 个后续节点`);
      }

      return {
        nodeId: node.id,
        title: node.title,
        kind: node.kind,
        status: node.mastery.status,
        layer,
        outDegree,
        priority: idx + 1,
        reason: reasonParts.join('；'),
        unblocksRedNodeIds,
        suggestedQuestionCount: plan.count,
        suggestedDifficultyRange: plan.range,
      };
    });

  // 将每轮目标总题量（默认 10 题）按节点优先级权重分配到入选的前沿节点
  if (selected.length > 0) {
    const weights = selected.map((item) =>
      item.status === 'red' ? 3 : item.status === 'yellow' ? 2 : 2,
    );
    const totalWeight = weights.reduce((acc, w) => acc + w, 0);
    const allocations = weights.map((w) =>
      Math.max(1, Math.floor((targetTotalQuestions * w) / totalWeight)),
    );
    let allocated = allocations.reduce((acc, n) => acc + n, 0);
    let cursor = 0;
    while (allocated < targetTotalQuestions) {
      allocations[cursor % allocations.length] += 1;
      allocated += 1;
      cursor += 1;
    }
    while (allocated > targetTotalQuestions) {
      let reduced = false;
      for (let i = allocations.length - 1; i >= 0 && allocated > targetTotalQuestions; i -= 1) {
        if (allocations[i] > 1) {
          allocations[i] -= 1;
          allocated -= 1;
          reduced = true;
        }
      }
      if (!reduced) break;
    }
    for (let i = 0; i < selected.length; i += 1) {
      selected[i].suggestedQuestionCount = allocations[i];
    }
  }

  const plannedTotal = selected.reduce((acc, s) => acc + s.suggestedQuestionCount, 0);
  const summary =
    blockedRedNodes.length > 0
      ? `本轮按拓扑序选出 ${selected.length} 个前沿节点（建议共出 ${plannedTotal} 题），已优先聚焦阻塞下游薄弱节点的最早非绿前置。`
      : `本轮按拓扑序选出 ${selected.length} 个前沿节点（建议共出 ${plannedTotal} 题，红→黄→灰、浅层优先、高出度优先）。`;

  return {
    allGreen: false,
    targetTotalQuestions: plannedTotal,
    selected,
    blockedRedNodes,
    summary,
  };
}
