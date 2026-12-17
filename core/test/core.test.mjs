import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  applyRoundSubmission,
  computeExercisePerformance,
  getProgressSummary,
  isAllGreen,
  renderDagHtml,
  selectNextNodes,
  topologicalSort,
  validateDag,
} from '../src/index.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = resolve(__dirname, '../src/cli.ts');

function createSampleDag() {
  return {
    version: '1.0.0',
    projectId: 'math-func-01',
    title: '高中数学·函数与导数专题',
    subject: '高中数学',
    createdAt: '2026-05-01T08:00:00Z',
    updatedAt: '2026-05-01T08:00:00Z',
    materials: [
      {
        id: 'mat-1',
        path: 'materials/derivatives.pdf',
        format: 'pdf',
        title: '导数讲义',
        pageCount: 24,
        summary: '涵盖导数定义、单调性与极值',
      },
    ],
    nodes: [
      {
        id: 'n_limit',
        title: '函数极限与导数定义',
        kind: 'concept',
        description: '理解瞬时变化率与导数的几何意义。',
        keyPoints: ['割线斜率趋近切线斜率', '可导必连续'],
        commonTraps: ['忽略分母 h 趋近 0 的双侧极限'],
        sourceRefs: ['mat-1#p1-4'],
        difficulty: 2,
        mastery: {
          status: 'untested',
          score: 0,
          confidence: 0,
          attempts: 0,
          lastTestedAt: null,
          lastDiagnosis: '',
          weakTags: [],
        },
      },
      {
        id: 'n_rules',
        title: '求导法则与复合求导',
        kind: 'method',
        description: '熟练掌握四则运算法则与链式法则。',
        keyPoints: ['链式法则逐层求导'],
        commonTraps: ['漏乘内层导数'],
        sourceRefs: ['mat-1#p5-9'],
        difficulty: 2,
        mastery: {
          status: 'untested',
          score: 0,
          confidence: 0,
          attempts: 0,
          lastTestedAt: null,
          lastDiagnosis: '',
          weakTags: [],
        },
      },
      {
        id: 'n_mono',
        title: '利用导数判单调性',
        kind: 'method',
        description: '通过 f\'(x) 的符号区间划定原函数单调区间。',
        keyPoints: ['先求定义域再求导', '含参分类讨论'],
        commonTraps: ['忘记定义域限制'],
        sourceRefs: ['mat-1#p10-15'],
        difficulty: 3,
        mastery: {
          status: 'untested',
          score: 0,
          confidence: 0,
          attempts: 0,
          lastTestedAt: null,
          lastDiagnosis: '',
          weakTags: [],
        },
      },
      {
        id: 'n_extrema',
        title: '极值与最值综合题型',
        kind: 'pattern',
        description: '结合单调性与端点值求解闭区间最值及恒成立问题。',
        keyPoints: ['极值点处导数变号', '端点比较'],
        commonTraps: ['驻点误判为极值点'],
        sourceRefs: ['mat-1#p16-24'],
        difficulty: 4,
        mastery: {
          status: 'untested',
          score: 0,
          confidence: 0,
          attempts: 0,
          lastTestedAt: null,
          lastDiagnosis: '',
          weakTags: [],
        },
      },
    ],
    edges: [
      { from: 'n_limit', to: 'n_rules', relation: 'prerequisite', weight: 0.9 },
      { from: 'n_rules', to: 'n_mono', relation: 'applies_to', weight: 1.0 },
      { from: 'n_mono', to: 'n_extrema', relation: 'extends', weight: 0.95 },
    ],
  };
}

test('validateDag: accepts valid DAG and rejects cycles, self-loops, duplicate IDs', () => {
  const validDag = createSampleDag();
  const res = validateDag(validDag);
  assert.equal(res.valid, true);
  assert.equal(res.errors.length, 0);
  assert.deepEqual(res.cycleNodes, []);

  // Cycle: n_rules -> n_mono -> n_extrema -> n_rules
  const cyclicDag = createSampleDag();
  cyclicDag.edges.push({ from: 'n_extrema', to: 'n_rules', relation: 'prerequisite' });
  const cycRes = validateDag(cyclicDag);
  assert.equal(cycRes.valid, false);
  assert.ok(cycRes.errors.some((e) => e.code === 'CYCLE_DETECTED'));
  assert.deepEqual(cycRes.cycleNodes, ['n_rules', 'n_mono', 'n_extrema']);

  // Self-loop & unknown endpoint & duplicate node
  const brokenDag = createSampleDag();
  brokenDag.nodes.push({ ...brokenDag.nodes[0] });
  brokenDag.edges.push({ from: 'n_limit', to: 'n_limit', relation: 'prerequisite' });
  brokenDag.edges.push({ from: 'n_limit', to: 'n_missing', relation: 'extends' });
  const brokenRes = validateDag(brokenDag);
  assert.equal(brokenRes.valid, false);
  assert.ok(brokenRes.errors.some((e) => e.code === 'DUPLICATE_NODE_ID'));
  assert.ok(brokenRes.errors.some((e) => e.code === 'SELF_LOOP'));
  assert.ok(brokenRes.errors.some((e) => e.code === 'UNKNOWN_EDGE_TO'));
});

test('topologicalSort: computes stable order and exact layers', () => {
  const dag = createSampleDag();
  // Add a shortcut edge n_limit -> n_extrema to verify max(parent.layer) + 1
  dag.edges.push({ from: 'n_limit', to: 'n_extrema', relation: 'prerequisite' });

  const topo = topologicalSort(dag);
  assert.deepEqual(topo.order, ['n_limit', 'n_rules', 'n_mono', 'n_extrema']);
  assert.deepEqual(topo.layers, {
    n_limit: 0,
    n_rules: 1,
    n_mono: 2,
    n_extrema: 3,
  });
  assert.equal(topo.maxLayer, 3);
  assert.deepEqual(topo.nodesByLayer, [
    ['n_limit'],
    ['n_rules'],
    ['n_mono'],
    ['n_extrema'],
  ]);
});

test('selectNextNodes: prioritizes red > yellow > untested, shallower layer, higher outDegree, and unblocks red nodes', () => {
  const dag = createSampleDag();
  // Create two parallel Layer-0 roots: n_limit (untested, outDegree 2) and n_extra_root (yellow, outDegree 0)
  dag.nodes.push({
    id: 'n_extra_root',
    title: '集合基础',
    kind: 'concept',
    difficulty: 1,
    mastery: { status: 'yellow', score: 0.72, confidence: 0.7, attempts: 2 },
  });
  // Mark downstream n_mono as red while its ancestor n_limit is untested (blocking n_mono!)
  dag.nodes.find((n) => n.id === 'n_mono').mastery = {
    status: 'red',
    score: 0.3,
    confidence: 0.7,
    attempts: 2,
  };

  const next = selectNextNodes(dag, { maxNodes: 2 });
  assert.equal(next.allGreen, false);
  assert.equal(next.blockedRedNodes.length, 1);
  assert.equal(next.blockedRedNodes[0].nodeId, 'n_mono');
  assert.deepEqual(next.blockedRedNodes[0].blockingPrerequisiteIds, ['n_limit']);

  // n_limit unblocks red node n_mono, so it MUST outrank ordinary yellow frontier node n_extra_root
  assert.equal(next.selected[0].nodeId, 'n_limit');
  assert.deepEqual(next.selected[0].unblocksRedNodeIds, ['n_mono']);
  assert.equal(next.selected[1].nodeId, 'n_extra_root');
});

test('applyRoundSubmission: hint penalty, error weighting, self-reported weak prevention, and prerequisite review', () => {
  const dag = createSampleDag();
  // Make n_limit green first so we can test prerequisite review when n_rules hits concept_gap red
  dag.nodes[0].mastery = {
    status: 'green',
    score: 0.94,
    confidence: 0.88,
    attempts: 3,
    lastTestedAt: '2026-05-01T09:00:00Z',
    lastDiagnosis: '已掌握',
    weakTags: [],
  };

  // Verify error weighting: concept_gap & method_choice penalize more than careless
  const perfCareless = computeExercisePerformance({
    exerciseId: 'e1',
    outcome: 'incorrect',
    errorType: 'careless',
  });
  const perfConcept = computeExercisePerformance({
    exerciseId: 'e2',
    outcome: 'incorrect',
    errorType: 'concept_gap',
  });
  const perfNoHint = computeExercisePerformance({
    exerciseId: 'e3',
    outcome: 'correct',
    usedHint: false,
  });
  const perfWithHint = computeExercisePerformance({
    exerciseId: 'e4',
    outcome: 'correct',
    usedHint: true,
  });
  assert.ok(perfConcept < perfCareless);
  assert.ok(perfWithHint < perfNoHint);

  const round = {
    roundId: 'r-01',
    projectId: dag.projectId,
    createdAt: '2026-05-01T10:00:00Z',
    targetNodeIds: ['n_rules', 'n_mono'],
    exercises: [
      {
        exerciseId: 'ex-1',
        nodeIds: ['n_rules'],
        difficulty: 2,
        prompt: '求复合函数导数',
        answer: '2x cos(x^2)',
        solution: '链式法则',
        techniques: ['逐层求导'],
      },
      {
        exerciseId: 'ex-2',
        nodeIds: ['n_mono'],
        difficulty: 3,
        prompt: '求单调区间 1',
        answer: '(0, 1)',
        solution: '令导数大于 0',
        techniques: ['先看定义域'],
      },
      {
        exerciseId: 'ex-3',
        nodeIds: ['n_mono'],
        difficulty: 3,
        prompt: '求单调区间 2',
        answer: '(1, +inf)',
        solution: '令导数小于 0',
        techniques: ['列表判符号'],
      },
    ],
    submission: {
      submittedAt: '2026-05-01T10:25:00Z',
      results: [
        {
          exerciseId: 'ex-1',
          outcome: 'incorrect',
          usedHint: true,
          errorType: 'concept_gap',
          note: '忘记链式法则本质',
        },
        {
          exerciseId: 'ex-2',
          outcome: 'correct',
          usedHint: false,
          errorType: 'none',
        },
        {
          exerciseId: 'ex-3',
          outcome: 'correct',
          usedHint: false,
          errorType: 'none',
        },
      ],
      reflection: {
        summary: '单调性两道题虽然做对了，但感觉第二题是蒙对的，还是不太稳。',
        selfReportedWeakNodes: ['n_mono'],
        selfConfidence: 0.55,
      },
    },
  };

  const result = applyRoundSubmission(dag, round);

  // Original DAG must not be mutated
  assert.equal(dag.nodes[1].mastery.status, 'untested');

  const rulesNode = result.dag.nodes.find((n) => n.id === 'n_rules');
  const monoNode = result.dag.nodes.find((n) => n.id === 'n_mono');
  const limitNode = result.dag.nodes.find((n) => n.id === 'n_limit');

  // n_rules is red due to concept_gap
  assert.equal(rulesNode.mastery.status, 'red');
  assert.ok(rulesNode.mastery.score < 0.55);

  // Direct green prerequisite n_limit gets a review flag, but stays green!
  assert.equal(limitNode.mastery.status, 'green');
  assert.equal(result.prerequisiteReviewFlags.length, 1);
  assert.equal(result.prerequisiteReviewFlags[0].prerequisiteNodeId, 'n_limit');
  assert.equal(result.prerequisiteReviewFlags[0].triggeredByNodeId, 'n_rules');

  // n_mono was answered 2/2 correct, but selfReportedWeakNodes keeps it yellow & lowers confidence
  assert.equal(monoNode.mastery.status, 'yellow');
  assert.ok(monoNode.mastery.confidence < 0.6);
  assert.ok(monoNode.mastery.weakTags.includes('self_reported_weak'));
});

test('closed-loop topological practice until all-green', () => {
  let dag = createSampleDag();
  let roundNum = 0;

  while (!isAllGreen(dag) && roundNum < 10) {
    roundNum += 1;
    const next = selectNextNodes(dag, { maxNodes: 2 });
    assert.ok(next.selected.length > 0);

    const exercises = [];
    const results = [];
    next.selected.forEach((rec, i) => {
      // Two independent correct questions per frontier node -> reaches green
      for (let q = 0; q < 2; q += 1) {
        const exId = `r${roundNum}-e${i}-${q}`;
        exercises.push({
          exerciseId: exId,
          nodeIds: [rec.nodeId],
          difficulty: rec.suggestedDifficultyRange[1],
          prompt: `题目 ${exId}`,
          answer: 'A',
          solution: '解析',
          techniques: ['技巧'],
        });
        results.push({
          exerciseId: exId,
          outcome: 'correct',
          usedHint: false,
          errorType: 'none',
        });
      }
    });

    const applied = applyRoundSubmission(dag, {
      roundId: `r-${roundNum}`,
      projectId: dag.projectId,
      createdAt: `2026-05-01T11:0${roundNum}:00Z`,
      targetNodeIds: next.selected.map((s) => s.nodeId),
      exercises,
      submission: {
        submittedAt: `2026-05-01T11:1${roundNum}:00Z`,
        results,
      },
    });
    dag = applied.dag;
  }

  assert.equal(roundNum, 4); // 4-layer linear chain takes exactly 4 topological rounds
  assert.equal(isAllGreen(dag), true);
  const summary = getProgressSummary(dag);
  assert.equal(summary.allGreen, true);
  assert.equal(summary.green, 4);
  assert.equal(summary.greenRatio, 1);
  assert.equal(selectNextNodes(dag).allGreen, true);
});

test('applyRoundSubmission: rejects invalid outcome or errorType enums', () => {
  const dag = createSampleDag();
  assert.throws(
    () =>
      applyRoundSubmission(dag, {
        roundId: 'bad_1',
        projectId: dag.projectId,
        createdAt: '2026-05-01T12:00:00Z',
        targetNodeIds: ['n1'],
        exercises: [
          {
            exerciseId: 'q1',
            nodeIds: ['n1'],
            difficulty: 1,
            prompt: 'p',
            answer: 'a',
            solution: 's',
            techniques: [],
          },
        ],
        submission: {
          submittedAt: '2026-05-01T12:05:00Z',
          results: [{ exerciseId: 'q1', outcome: /** @type {any} */ ('wrong') }],
        },
      }),
    /无效的作答结果 outcome/,
  );
});

test('renderDagHtml: generates self-contained offline HTML with all 4 colors and escaped payload', () => {
  const dag = createSampleDag();
  dag.nodes[0].mastery = { status: 'green', score: 0.92, confidence: 0.85, attempts: 3 };
  dag.nodes[1].mastery = { status: 'yellow', score: 0.7, confidence: 0.65, attempts: 2 };
  dag.nodes[2].mastery = { status: 'red', score: 0.35, confidence: 0.6, attempts: 2 };
  dag.nodes[0].description = '包含 </script> 注入测试文本';

  const html = renderDagHtml(dag);
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(!html.includes('https://'), 'HTML should have zero external HTTPS URLs');
  assert.ok(!/<script[^>]+src=/i.test(html), 'HTML should have no external script tags');
  assert.ok(!/<link[^>]+href=/i.test(html), 'HTML should have no external stylesheet links');
  assert.ok(html.includes('#16a34a'));
  assert.ok(html.includes('#d97706'));
  assert.ok(html.includes('#dc2626'));
  assert.ok(html.includes('#64748b'));
  assert.ok(html.includes('id="dag-svg"'));
  assert.ok(html.includes('id="detail-drawer"'));
  assert.ok(html.includes('函数极限与导数定义'));
  assert.ok(!html.includes('包含 </script> 注入测试文本'), 'Embedded JSON must escape </script>');
});

test('CLI end-to-end: validate, status, topo-next, update-mastery, render-html, and error handling', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'whk-dag-cli-'));
  try {
    const dagPath = join(tmp, 'dag.json');
    const updatedPath = join(tmp, 'dag-updated.json');
    const roundPath = join(tmp, 'round.json');
    const htmlPath = join(tmp, 'dag.html');

    const dag = createSampleDag();
    writeFileSync(dagPath, JSON.stringify(dag, null, 2), 'utf8');

    // 1. validate
    const valOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, 'validate', dagPath], { encoding: 'utf8' }),
    );
    assert.equal(valOut.ok, true);
    assert.equal(valOut.valid, true);

    // 2. status
    const statusOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, 'status', dagPath], { encoding: 'utf8' }),
    );
    assert.equal(statusOut.ok, true);
    assert.equal(statusOut.progress.total, 4);
    assert.equal(statusOut.progress.untested, 4);

    // 3. topo-next
    const nextOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, 'topo-next', dagPath, '--max', '2'], {
        encoding: 'utf8',
      }),
    );
    assert.equal(nextOut.ok, true);
    assert.equal(nextOut.selected.length, 1);
    assert.equal(nextOut.selected[0].nodeId, 'n_limit');

    // 4. update-mastery
    const round = {
      roundId: 'cli-r1',
      projectId: dag.projectId,
      createdAt: '2026-05-01T12:00:00Z',
      targetNodeIds: ['n_limit'],
      exercises: [
        {
          exerciseId: 'c1',
          nodeIds: ['n_limit'],
          difficulty: 2,
          prompt: 'p1',
          answer: 'a1',
          solution: 's1',
          techniques: ['t1'],
        },
        {
          exerciseId: 'c2',
          nodeIds: ['n_limit'],
          difficulty: 2,
          prompt: 'p2',
          answer: 'a2',
          solution: 's2',
          techniques: ['t2'],
        },
      ],
      submission: {
        submittedAt: '2026-05-01T12:15:00Z',
        results: [
          { exerciseId: 'c1', outcome: 'correct', usedHint: false, errorType: 'none' },
          { exerciseId: 'c2', outcome: 'correct', usedHint: false, errorType: 'none' },
        ],
      },
    };
    writeFileSync(roundPath, JSON.stringify(round, null, 2), 'utf8');

    const updateOut = JSON.parse(
      execFileSync(
        process.execPath,
        [CLI_PATH, 'update-mastery', dagPath, roundPath, '--out', updatedPath],
        { encoding: 'utf8' },
      ),
    );
    assert.equal(updateOut.ok, true);
    assert.equal(updateOut.progress.green, 1);
    assert.equal(updateOut.outPath, updatedPath);
    const savedDag = JSON.parse(readFileSync(updatedPath, 'utf8'));
    assert.equal(savedDag.nodes[0].mastery.status, 'green');

    // 5. render-html
    const renderOut = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, 'render-html', updatedPath, '--out', htmlPath], {
        encoding: 'utf8',
      }),
    );
    assert.equal(renderOut.ok, true);
    assert.equal(renderOut.outPath, htmlPath);
    assert.ok(renderOut.bytes > 1000);
    const htmlContent = readFileSync(htmlPath, 'utf8');
    assert.ok(htmlContent.includes('<!DOCTYPE html>'));

    // 6. error handling: unknown command -> non-zero exit + structured JSON on stderr
    let failed = false;
    try {
      execFileSync(process.execPath, [CLI_PATH, 'unknown-cmd'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      failed = true;
      assert.notEqual(err.status, 0);
      const errJson = JSON.parse(err.stderr);
      assert.equal(errJson.ok, false);
      assert.equal(errJson.error.code, 'UNKNOWN_COMMAND');
    }
    assert.equal(failed, true);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
