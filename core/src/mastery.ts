import { getProgressSummary, isAllGreen } from './dag.ts';
import type {
  ApplyRoundResult,
  ErrorType,
  ExerciseOutcome,
  ExerciseResult,
  MasteryStatus,
  NodeMasteryDelta,
  PracticeRound,
  PrerequisiteReviewFlag,
  WhkDag,
} from './types.ts';

const BASE_OUTCOME_SCORE: Record<ExerciseOutcome, number> = {
  correct: 1.0,
  partial: 0.6,
  incorrect: 0.15,
  skipped: 0.25,
};

const ERROR_TYPE_PENALTY: Record<ErrorType, number> = {
  none: 0,
  concept_gap: 0.15,
  method_choice: 0.12,
  calculation: 0.05,
  time_limit: 0.04,
  careless: 0.02,
};

const HINT_PENALTY = 0.15;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function computeExercisePerformance(result: ExerciseResult): number {
  if (!(result.outcome in BASE_OUTCOME_SCORE)) {
    throw new Error(`无效的作答结果 outcome: ${String(result.outcome)}`);
  }
  const base = BASE_OUTCOME_SCORE[result.outcome];
  const hintPenalty = result.usedHint ? HINT_PENALTY : 0;
  const errorType: ErrorType = result.errorType ?? 'none';
  if (!(errorType in ERROR_TYPE_PENALTY)) {
    throw new Error(`无效的错因类型 errorType: ${String(errorType)}`);
  }
  const errorPenalty =
    result.outcome === 'correct' && errorType === 'none'
      ? 0
      : ERROR_TYPE_PENALTY[errorType];

  return round4(clamp(base - hintPenalty - errorPenalty, 0, 1));
}

export function deriveMasteryStatus(params: {
  attempts: number;
  score: number;
  confidence: number;
  selfReportedWeak: boolean;
}): MasteryStatus {
  const { attempts, score, confidence, selfReportedWeak } = params;
  if (attempts === 0) return 'untested';
  if (score < 0.55) return 'red';
  if (score >= 0.85 && confidence >= 0.6 && !selfReportedWeak) {
    return 'green';
  }
  return 'yellow';
}

interface NodeRoundEvidence {
  performances: number[];
  outcomes: ExerciseOutcome[];
  errorTypes: ErrorType[];
  usedHintCount: number;
  notes: string[];
}

export function applyRoundSubmission(
  dag: WhkDag,
  round: PracticeRound,
): ApplyRoundResult {
  if (!round || typeof round !== 'object') {
    throw new Error('round 必须是对象。');
  }
  if (!Array.isArray(round.exercises) || round.exercises.length === 0) {
    throw new Error(`轮次 ${round.roundId} 的 exercises 必须是非空数组。`);
  }
  if (!round.submission || !Array.isArray(round.submission.results)) {
    throw new Error(`轮次 ${round.roundId} 缺少有效的 submission.results，无法更新掌握度。`);
  }

  const nextDag: WhkDag = structuredClone(dag);
  const nodeMap = new Map(nextDag.nodes.map((node) => [node.id, node]));
  const exerciseMap = new Map(round.exercises.map((ex) => [ex.exerciseId, ex]));

  const evidenceByNode = new Map<string, NodeRoundEvidence>();

  for (const result of round.submission.results) {
    const exercise = exerciseMap.get(result.exerciseId);
    if (!exercise) {
      throw new Error(`提交结果引用了未知题目 exerciseId: ${result.exerciseId}`);
    }
    const perf = computeExercisePerformance(result);
    const errType: ErrorType = result.errorType ?? 'none';

    for (const nodeId of exercise.nodeIds) {
      if (!nodeMap.has(nodeId)) {
        throw new Error(`题目 ${exercise.exerciseId} 引用了未知节点 nodeId: ${nodeId}`);
      }
      let ev = evidenceByNode.get(nodeId);
      if (!ev) {
        ev = {
          performances: [],
          outcomes: [],
          errorTypes: [],
          usedHintCount: 0,
          notes: [],
        };
        evidenceByNode.set(nodeId, ev);
      }
      ev.performances.push(perf);
      ev.outcomes.push(result.outcome);
      if (errType !== 'none') {
        ev.errorTypes.push(errType);
      }
      if (result.usedHint) {
        ev.usedHintCount += 1;
      }
      if (result.note && result.note.trim().length > 0) {
        ev.notes.push(result.note.trim());
      }
    }
  }

  const reflection = round.submission.reflection;
  const selfWeakSet = new Set<string>(reflection?.selfReportedWeakNodes ?? []);
  const selfConfidence =
    typeof reflection?.selfConfidence === 'number' && !Number.isNaN(reflection.selfConfidence)
      ? clamp(reflection.selfConfidence, 0, 1)
      : undefined;

  const submittedAt = round.submission.submittedAt || new Date().toISOString();
  const touchedNodeIds = new Set<string>([
    ...evidenceByNode.keys(),
    ...[...selfWeakSet].filter((id) => nodeMap.has(id)),
  ]);

  const nodeDeltas: NodeMasteryDelta[] = [];
  const diagnosticNotes: string[] = [];
  const conceptGapRedNodeIds: string[] = [];

  for (const node of nextDag.nodes) {
    if (!touchedNodeIds.has(node.id)) continue;

    const ev = evidenceByNode.get(node.id);
    const selfReportedWeak = selfWeakSet.has(node.id);
    const beforeStatus = node.mastery.status;
    const beforeScore = node.mastery.score;
    const beforeConfidence = node.mastery.confidence;
    const attemptsBefore = node.mastery.attempts;

    let afterScore = beforeScore;
    let afterConfidence = beforeConfidence;
    let attemptsAfter = attemptsBefore;
    const existingWeakTags = new Set<string>(node.mastery.weakTags ?? []);
    const diagParts: string[] = [];

    if (ev && ev.performances.length > 0) {
      const newCount = ev.performances.length;
      const roundPerf =
        ev.performances.reduce((acc, val) => acc + val, 0) / newCount;
      attemptsAfter = attemptsBefore + newCount;

      if (attemptsBefore === 0) {
        afterScore = roundPerf;
      } else {
        const alpha = clamp(newCount / (attemptsBefore * 0.5 + newCount), 0.4, 0.75);
        afterScore = (1 - alpha) * beforeScore + alpha * roundPerf;
      }

      // Base confidence rises with cumulative verified attempts
      let computedConf = 1 - Math.exp(-0.65 * attemptsAfter);

      // Penalize confidence when hints were used or serious conceptual/method errors occurred
      const hintRatio = ev.usedHintCount / newCount;
      if (hintRatio > 0) {
        computedConf -= 0.16 * hintRatio;
        diagParts.push(`本轮 ${ev.usedHintCount}/${newCount} 题使用了提示`);
      }

      const hasConceptGap = ev.errorTypes.includes('concept_gap');
      const hasMethodChoice = ev.errorTypes.includes('method_choice');
      if (hasConceptGap) {
        computedConf -= 0.12;
        existingWeakTags.add('concept_gap');
        diagParts.push('出现概念缺口(concept_gap)');
      }
      if (hasMethodChoice) {
        computedConf -= 0.08;
        existingWeakTags.add('method_choice');
        diagParts.push('出现做题方法选择偏差(method_choice)');
      }
      for (const et of ev.errorTypes) {
        if (et !== 'none') {
          existingWeakTags.add(et);
        }
      }

      if (selfConfidence !== undefined) {
        computedConf = 0.8 * computedConf + 0.2 * selfConfidence;
      }

      afterConfidence = clamp(computedConf, 0.05, 0.99);
    }

    if (selfReportedWeak) {
      afterConfidence = Math.min(afterConfidence, 0.5);
      if (attemptsAfter > 0 && afterScore >= 0.85) {
        // Keep score honest when student explicitly flags uncertainty
        afterScore = Math.min(afterScore, 0.82);
      }
      existingWeakTags.add('self_reported_weak');
      diagParts.push('学生自评该节点仍不稳，已压低置信度并保持待巩固');
    }

    afterScore = round4(clamp(afterScore, 0, 1));
    afterConfidence = round4(clamp(afterConfidence, 0, 1));

    const afterStatus = deriveMasteryStatus({
      attempts: attemptsAfter,
      score: afterScore,
      confidence: afterConfidence,
      selfReportedWeak,
    });

    if (afterStatus === 'green') {
      existingWeakTags.delete('self_reported_weak');
      existingWeakTags.delete('concept_gap');
      existingWeakTags.delete('method_choice');
      existingWeakTags.delete('calculation');
      existingWeakTags.delete('careless');
      existingWeakTags.delete('time_limit');
      diagParts.push('表现稳定且无自报薄弱，达到已掌握(绿)');
    } else if (afterStatus === 'red') {
      diagParts.push('掌握度不足(红)，需重点回炉讲解与针对性练习');
      if (ev?.errorTypes.includes('concept_gap')) {
        conceptGapRedNodeIds.push(node.id);
      }
    } else if (afterStatus === 'yellow') {
      if (diagParts.length === 0) {
        if (afterScore >= 0.85 && afterConfidence < 0.6) {
          diagParts.push('单次表现较好但样本置信度不足，保持待巩固(黄)等待复验');
        } else {
          diagParts.push('部分掌握(黄)，建议继续变式巩固');
        }
      }
    }

    if (ev && ev.notes.length > 0) {
      diagParts.push(`备注：${ev.notes.join('；')}`);
    }

    const note = diagParts.join('；');

    node.mastery = {
      ...node.mastery,
      status: afterStatus,
      score: afterScore,
      confidence: afterConfidence,
      attempts: attemptsAfter,
      lastTestedAt: ev ? submittedAt : (node.mastery.lastTestedAt ?? null),
      lastDiagnosis: note,
      weakTags: [...existingWeakTags],
    };

    nodeDeltas.push({
      nodeId: node.id,
      title: node.title,
      beforeStatus,
      afterStatus,
      beforeScore,
      afterScore,
      beforeConfidence,
      afterConfidence,
      attemptsBefore,
      attemptsAfter,
      selfReportedWeak,
      note,
    });

    diagnosticNotes.push(
      `「${node.title}」(${node.id})：${beforeStatus} → ${afterStatus}（分 ${Math.round(afterScore * 100)}%，置信度 ${Math.round(afterConfidence * 100)}%），${note}`,
    );
  }

  // Prerequisite review flags when a node is red due to concept_gap
  const prerequisiteReviewFlags: PrerequisiteReviewFlag[] = [];
  if (conceptGapRedNodeIds.length > 0) {
    const parentsMap = new Map<string, string[]>();
    for (const node of nextDag.nodes) {
      parentsMap.set(node.id, []);
    }
    for (const edge of nextDag.edges) {
      parentsMap.get(edge.to)?.push(edge.from);
    }

    for (const redNodeId of conceptGapRedNodeIds) {
      const redNode = nodeMap.get(redNodeId)!;
      const parents = parentsMap.get(redNodeId) ?? [];
      for (const parentId of parents) {
        const parentNode = nodeMap.get(parentId);
        if (parentNode && parentNode.mastery.status === 'green') {
          const reason = `下游节点「${redNode.title}」因概念缺口(concept_gap)判红，建议对已绿前置节点「${parentNode.title}」进行抽查复核（暂不直接打红）。`;
          prerequisiteReviewFlags.push({
            prerequisiteNodeId: parentNode.id,
            prerequisiteTitle: parentNode.title,
            triggeredByNodeId: redNode.id,
            triggeredByTitle: redNode.title,
            reason,
          });
          diagnosticNotes.push(`【前置抽查提醒】${reason}`);
        }
      }
    }
  }

  if (reflection?.summary && reflection.summary.trim().length > 0) {
    diagnosticNotes.push(`【学生本轮心得】${reflection.summary.trim()}`);
  }

  nextDag.updatedAt = submittedAt;

  const progress = getProgressSummary(nextDag);
  const allGreen = isAllGreen(nextDag);

  if (allGreen) {
    diagnosticNotes.push('🎉 整个 DAG 已全绿！所有知识点与做题方法均已通过闭环检验。');
  }

  return {
    dag: nextDag,
    nodeDeltas,
    diagnosticNotes,
    prerequisiteReviewFlags,
    allGreen,
    progress,
  };
}
