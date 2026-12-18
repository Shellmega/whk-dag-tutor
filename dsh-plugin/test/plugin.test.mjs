import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  apply,
  inject,
  name,
  renderWhkDagPanelHtml,
  resolveUserPath,
  WHK_DAG_ENTRY_ID,
  WHK_DAG_PANEL_ID,
  WHK_SIDEBAR_SLOT,
} from '../src/index.ts';

function createMockCordisContext(options = {}) {
  const { headless = false } = options;
  const tools = new Map();
  const skillProviders = new Map();
  const routes = [];
  const slots = new Map();
  const rightTabs = new Map();
  const openedTabs = [];
  const broadcasts = [];
  const effectCleanups = [];

  const ctx = {
    tools: {
      register(tool) {
        tools.set(tool.name, tool);
        return () => {
          tools.delete(tool.name);
        };
      },
    },
    effect(fn) {
      const cleanup = fn();
      if (typeof cleanup === 'function') {
        effectCleanups.push(cleanup);
        return () => {
          const idx = effectCleanups.indexOf(cleanup);
          if (idx >= 0) effectCleanups.splice(idx, 1);
          cleanup();
        };
      }
      return () => {};
    },
  };

  if (!headless) {
    ctx.skills = {
      registerProvider(provider) {
        skillProviders.set(provider.id, provider);
        return () => {
          skillProviders.delete(provider.id);
        };
      },
    };

    ctx.webServer = {
      route(method, routePath, handler) {
        const record = { method: method.toUpperCase(), path: routePath, handler };
        routes.push(record);
        return () => {
          const idx = routes.indexOf(record);
          if (idx >= 0) routes.splice(idx, 1);
        };
      },
    };

    ctx.slots = {
      register(slotName, entry) {
        if (!slots.has(slotName)) {
          slots.set(slotName, []);
        }
        const list = slots.get(slotName);
        list.push(entry);
        return () => {
          const idx = list.indexOf(entry);
          if (idx >= 0) list.splice(idx, 1);
          if (list.length === 0) slots.delete(slotName);
        };
      },
    };

    ctx.sidebarRightTabs = {
      register(tabId, definition) {
        rightTabs.set(tabId, definition);
        return () => {
          rightTabs.delete(tabId);
        };
      },
    };

    ctx.sidebarRight = {
      async openTab(tabId, openOptions) {
        openedTabs.push({ tabId, options: openOptions });
      },
    };

    ctx.console = {
      broadcast(event, payload) {
        broadcasts.push({ event, payload });
      },
    };
  }

  function matchRoute(method, urlPath) {
    const upper = method.toUpperCase();
    const [pathname, queryStr = ''] = urlPath.split('?');
    const query = Object.fromEntries(new URLSearchParams(queryStr).entries());

    for (const r of routes) {
      if (r.method !== upper) continue;
      const patternParts = r.path.split('/').filter(Boolean);
      const actualParts = pathname.split('/').filter(Boolean);
      if (patternParts.length !== actualParts.length) continue;

      const params = {};
      let matched = true;
      for (let i = 0; i < patternParts.length; i += 1) {
        if (patternParts[i].startsWith(':')) {
          params[patternParts[i].slice(1)] = decodeURIComponent(actualParts[i]);
        } else if (patternParts[i] !== actualParts[i]) {
          matched = false;
          break;
        }
      }
      if (matched) {
        return { route: r, params, query };
      }
    }
    return null;
  }

  async function request(method, urlPath, body) {
    const matched = matchRoute(method, urlPath);
    if (!matched) {
      return { status: 404, headers: {}, body: { error: 'Route not found' } };
    }
    return matched.route.handler({
      method: method.toUpperCase(),
      path: urlPath,
      params: matched.params,
      query: matched.query,
      body,
    });
  }

  function runEffectsCleanup() {
    while (effectCleanups.length > 0) {
      const fn = effectCleanups.pop();
      fn();
    }
  }

  return {
    ctx,
    tools,
    skillProviders,
    routes,
    slots,
    rightTabs,
    openedTabs,
    broadcasts,
    request,
    runEffectsCleanup,
  };
}

function createSampleDag(projectId = 'math-deriv-01', withCycle = false) {
  const now = '2026-12-17T00:00:00.000Z';
  const edges = [
    { from: 'n_limit', to: 'n_deriv_def', relation: 'prerequisite' },
  ];
  if (withCycle) {
    edges.push({ from: 'n_deriv_def', to: 'n_limit', relation: 'extends' });
  }
  return {
    version: '1.0.0',
    projectId,
    title: '高中数学·导数基础',
    subject: '数学',
    createdAt: now,
    updatedAt: now,
    materials: [
      {
        id: 'mat_01',
        path: 'notes/deriv.md',
        format: 'md',
        title: '导数讲义',
        pageCount: 2,
        summary: '涵盖极限与导数定义',
      },
    ],
    nodes: [
      {
        id: 'n_limit',
        title: '极限的基本概念与运算法则',
        kind: 'concept',
        description: '理解函数极限的直观与代数计算。',
        keyPoints: ['代入法', '约去零因子'],
        commonTraps: ['0/0 型直接代入'],
        sourceRefs: ['mat_01:sec-1'],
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
        id: 'n_deriv_def',
        title: '导数的定义与几何意义',
        kind: 'method',
        description: '利用差商极限求导数并写出切线方程。',
        keyPoints: ['差商极限', '切线斜率'],
        commonTraps: ['混淆过某点与在某点处切线'],
        sourceRefs: ['mat_01:sec-2'],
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
    ],
    edges,
  };
}

test('插件元数据、路径波浪号展开、完整挂载与 dispose 卸载清理', async () => {
  assert.equal(name, 'whk-dag');
  assert.equal(resolveUserPath('~'), path.resolve(os.homedir()));
  assert.equal(
    resolveUserPath('~/.whk-dag-data'),
    path.resolve(os.homedir(), '.whk-dag-data'),
  );
  assert.equal(
    resolveUserPath('~\\.whk-dag-data'),
    path.resolve(os.homedir(), '.whk-dag-data'),
  );
  assert.deepEqual([...inject], ['tools']);

  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'whk-dsh-lifecycle-'));
  try {
    const mock = createMockCordisContext();
    const dispose = apply(mock.ctx, { dataDir: tmpDir });

    assert.equal(mock.tools.size, 7);
    assert.equal(mock.skillProviders.size, 1);
    assert.equal(mock.routes.length, 10);
    assert.equal(mock.slots.get(WHK_SIDEBAR_SLOT)?.length, 1);
    assert.equal(mock.rightTabs.size, 1);

    dispose();
    // 再次触发 effects 清理确认幂等无异常
    mock.runEffectsCleanup();

    assert.equal(mock.tools.size, 0);
    assert.equal(mock.skillProviders.size, 0);
    assert.equal(mock.routes.length, 0);
    assert.equal(mock.slots.size, 0);
    assert.equal(mock.rightTabs.size, 0);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('headless profile 仅提供 ctx.tools 时优雅挂载与卸载', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'whk-dsh-headless-'));
  try {
    const mock = createMockCordisContext({ headless: true });
    const dispose = apply(mock.ctx, { dataDir: tmpDir, enableClientEntry: false });

    assert.equal(mock.tools.size, 7);
    assert.equal(mock.routes.length, 0);
    assert.equal(mock.slots.size, 0);

    dispose();
    assert.equal(mock.tools.size, 0);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('6 个 ctx.tools 端到端闭环：预处理 -> 校验保存 -> 拓扑选点 -> 提交达全绿 -> 渲染 HTML', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'whk-dsh-tools-'));
  try {
    const mock = createMockCordisContext();
    const dispose = apply(mock.ctx, { dataDir: tmpDir, defaultMaxNodes: 2 });

    // 1. whk_preprocess_materials
    const sampleMdPath = path.join(tmpDir, 'deriv_notes.md');
    await writeFile(
      sampleMdPath,
      '# 导数基础\n\n## 1. 极限概念\n计算 0/0 型极限时先因式分解。\n\n## 2. 导数定义\n导数是差商的极限，几何意义为切线斜率。\n',
      'utf8',
    );
    const preprocessRes = await mock.tools.get('whk_preprocess_materials').execute({
      inputPaths: [sampleMdPath],
      projectId: 'math-deriv-01',
    });
    assert.equal(preprocessRes.summary.totalFiles, 1);
    assert.equal(preprocessRes.materials.length, 1);
    assert.ok(preprocessRes.savedPath);
    await stat(preprocessRes.savedPath);

    // 2. whk_save_dag (先测带环拦截，再测合法保存)
    const cyclicRes = await mock.tools.get('whk_save_dag').execute({
      dag: createSampleDag('math-deriv-01', true),
    });
    assert.equal(cyclicRes.saved, false);
    assert.equal(cyclicRes.validation.valid, false);
    assert.ok(cyclicRes.validation.cycleNodes.length >= 2);

    const saveRes = await mock.tools.get('whk_save_dag').execute({
      dag: createSampleDag('math-deriv-01', false),
    });
    assert.equal(saveRes.saved, true);
    assert.equal(saveRes.progress.allGreen, false);
    assert.equal(saveRes.uiAction?.tabId, WHK_DAG_PANEL_ID);
    await stat(saveRes.dagPath);
    await stat(saveRes.htmlPath);

    // 3. whk_get_dag_status
    const statusRes = await mock.tools.get('whk_get_dag_status').execute({
      projectId: 'math-deriv-01',
    });
    assert.equal(statusRes.allGreen, false);
    assert.equal(statusRes.progress.total, 2);
    assert.equal(statusRes.progress.untested, 2);

    // 4. whk_topo_next (必须先选前置节点 n_limit)
    const topo1 = await mock.tools.get('whk_topo_next').execute({
      projectId: 'math-deriv-01',
    });
    assert.equal(topo1.allGreen, false);
    assert.equal(topo1.selected[0].nodeId, 'n_limit');

    // 5. whk_submit_round: 第 1 轮先测 n_limit（2 题全对 + 心得），使其变绿
    const round1 = await mock.tools.get('whk_submit_round').execute({
      projectId: 'math-deriv-01',
      roundId: 'round_001',
      targetNodeIds: ['n_limit'],
      exercises: [
        {
          exerciseId: 'ex_1',
          nodeIds: ['n_limit'],
          difficulty: 2,
          prompt: '求 lim(x->1) (x^2-1)/(x-1)',
          answer: '2',
          solution: '因式分解约去 (x-1) 后代入 x=1 得 2。',
          techniques: ['0/0 型先因式分解'],
        },
        {
          exerciseId: 'ex_2',
          nodeIds: ['n_limit'],
          difficulty: 2,
          prompt: '求 lim(x->2) (x^2-4)/(x-2)',
          answer: '4',
          solution: '分子拆成 (x-2)(x+2)，约分后得 4。',
          techniques: ['平方差公式约分'],
        },
      ],
      submission: {
        submittedAt: '2026-12-17T01:00:00.000Z',
        results: [
          { exerciseId: 'ex_1', outcome: 'correct', errorType: 'none', usedHint: false },
          { exerciseId: 'ex_2', outcome: 'correct', errorType: 'none', usedHint: false },
        ],
        reflection: {
          summary: '因式分解消零因子很顺手',
          selfConfidence: 0.9,
        },
      },
    });
    assert.equal(round1.allGreen, false);
    assert.equal(round1.nodeDeltas[0].afterStatus, 'green');
    assert.equal(round1.progress.green, 1);

    // 再次 topo_next 应推进到 n_deriv_def
    const topo2 = await mock.tools.get('whk_topo_next').execute({
      projectId: 'math-deriv-01',
    });
    assert.equal(topo2.selected[0].nodeId, 'n_deriv_def');

    // 第 2 轮提交 n_deriv_def（2 题全对），达成全绿
    const round2 = await mock.tools.get('whk_submit_round').execute({
      projectId: 'math-deriv-01',
      roundId: 'round_002',
      targetNodeIds: ['n_deriv_def'],
      exercises: [
        {
          exerciseId: 'ex_3',
          nodeIds: ['n_deriv_def'],
          difficulty: 3,
          prompt: '用导数定义求 f(x)=x^2 在 x=1 处的导数',
          answer: '2',
          solution: 'lim(h->0) ((1+h)^2-1)/h = lim(h->0) (2+h) = 2。',
          techniques: ['展开差商并约去 h'],
        },
        {
          exerciseId: 'ex_4',
          nodeIds: ['n_deriv_def'],
          difficulty: 3,
          prompt: '求 y=x^2 在点 (1,1) 处的切线方程',
          answer: 'y = 2x - 1',
          solution: '斜率 k=f\'(1)=2，由点斜式得 y-1=2(x-1)。',
          techniques: ['切点代入点斜式'],
        },
      ],
      submission: {
        submittedAt: '2026-12-17T01:20:00.000Z',
        results: [
          { exerciseId: 'ex_3', outcome: 'correct', errorType: 'none', usedHint: false },
          { exerciseId: 'ex_4', outcome: 'correct', errorType: 'none', usedHint: false },
        ],
        reflection: {
          summary: '切线方程与差商定义都已掌握',
          selfConfidence: 0.92,
        },
      },
    });
    assert.equal(round2.allGreen, true);
    assert.equal(round2.progress.green, 2);

    // 6. whk_render_dag
    const renderRes = await mock.tools.get('whk_render_dag').execute({
      projectId: 'math-deriv-01',
    });
    assert.equal(renderRes.allGreen, true);
    assert.equal(renderRes.viewUrl, '/api/plugins/whk-dag/projects/math-deriv-01/view');
    await stat(renderRes.htmlPath);

    dispose();
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('ctx.skills provider 支持 list() 与 get("whk-dag-tutor")', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'whk-dsh-skills-'));
  try {
    const mock = createMockCordisContext();
    const dispose = apply(mock.ctx, { dataDir: tmpDir });

    const provider = mock.skillProviders.get('whk-dag-skill-provider');
    assert.ok(provider);

    const summaries = await provider.list();
    assert.equal(summaries.length, 1);
    assert.equal(summaries[0].name, 'whk-dag-tutor');
    assert.match(summaries[0].description, /DAG/);

    const doc = await provider.get('whk-dag-tutor');
    assert.ok(doc);
    assert.equal(doc.name, 'whk-dag-tutor');
    assert.match(doc.content, /阶段 0/);
    assert.ok(doc.references.length >= 3);

    const missing = await provider.get('non-existent-skill');
    assert.equal(missing, null);

    dispose();
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('webServer 4 个 HTTP 路由与路径安全校验', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'whk-dsh-http-'));
  try {
    const mock = createMockCordisContext();
    const dispose = apply(mock.ctx, { dataDir: tmpDir });

    await mock.tools.get('whk_save_dag').execute({
      dag: createSampleDag('phys-mech-01', false),
    });

    // 1. GET /api/plugins/whk-dag/projects
    const listRes = await mock.request('GET', '/api/plugins/whk-dag/projects');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.total, 1);
    assert.equal(listRes.body.projects[0].projectId, 'phys-mech-01');

    // 2. GET /api/plugins/whk-dag/projects/:id/dag
    const dagRes = await mock.request('GET', '/api/plugins/whk-dag/projects/phys-mech-01/dag');
    assert.equal(dagRes.status, 200);
    assert.equal(dagRes.body.dag.projectId, 'phys-mech-01');
    assert.equal(dagRes.body.nextNodes.selected[0].nodeId, 'n_limit');

    // 3. GET /api/plugins/whk-dag/projects/:id/view
    const viewRes = await mock.request('GET', '/api/plugins/whk-dag/projects/phys-mech-01/view');
    assert.equal(viewRes.status, 200);
    assert.match(viewRes.headers['content-type'], /text\/html/);
    assert.match(viewRes.body, /<!DOCTYPE html>/i);

    // 4. POST /api/plugins/whk-dag/projects/:id/submit
    const submitRes = await mock.request(
      'POST',
      '/api/plugins/whk-dag/projects/phys-mech-01/submit',
      {
        roundId: 'web_round_01',
        exercises: [
          {
            exerciseId: 'web_ex_1',
            nodeIds: ['n_limit'],
            difficulty: 2,
            prompt: '测试题 1',
            answer: 'A',
            solution: '解析 1',
            techniques: ['技巧 1'],
          },
        ],
        submission: {
          submittedAt: '2026-12-17T02:00:00.000Z',
          results: [
            {
              exerciseId: 'web_ex_1',
              outcome: 'incorrect',
              errorType: 'concept_gap',
              usedHint: false,
            },
          ],
          reflection: {
            summary: '概念还不够清楚',
            selfReportedWeakNodes: ['n_limit'],
          },
        },
      },
    );
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.body.ok, true);
    assert.equal(submitRes.body.nodeDeltas[0].afterStatus, 'red');
    assert.equal(mock.broadcasts.length, 1);
    assert.equal(mock.broadcasts[0].event, 'whk-dag:updated');

    // 路径穿越防护测试
    const badRes = await mock.request('GET', '/api/plugins/whk-dag/projects/..%2Fetc/dag');
    assert.equal(badRes.status, 400);

    dispose();
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('独立 UI 入口注册：左侧边栏点击打开右侧 whk-dag-studio 面板并渲染工作台', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'whk-dsh-ui-'));
  try {
    const mock = createMockCordisContext();
    const dispose = apply(mock.ctx, { dataDir: tmpDir });

    const leftEntries = mock.slots.get(WHK_SIDEBAR_SLOT);
    assert.ok(Array.isArray(leftEntries) && leftEntries.length === 1);
    const entry = leftEntries[0];
    assert.equal(entry.id, WHK_DAG_ENTRY_ID);
    assert.equal(entry.label, 'WHK 刷题诊断');

    // 点击左侧边栏独立入口 -> 触发 sidebarRight.openTab
    await entry.onClick({ projectId: 'math-deriv-01' });
    assert.equal(mock.openedTabs.length, 1);
    assert.equal(mock.openedTabs[0].tabId, WHK_DAG_PANEL_ID);
    assert.equal(mock.openedTabs[0].options.params.projectId, 'math-deriv-01');
    assert.equal(mock.openedTabs[0].options.focus, true);

    // 渲染右侧独立工作台面板
    const tabDef = mock.rightTabs.get(WHK_DAG_PANEL_ID);
    assert.ok(tabDef);
    const rendered = tabDef.render({ projectId: 'math-deriv-01' });
    assert.equal(rendered.tabId, WHK_DAG_PANEL_ID);
    assert.equal(rendered.endpoints.projects, '/api/plugins/whk-dag/projects');
    assert.equal(rendered.endpoints.view, '/api/plugins/whk-dag/projects/math-deriv-01/view');
    assert.equal(rendered.endpoints.submit, '/api/plugins/whk-dag/projects/math-deriv-01/submit');
    assert.match(rendered.html, /WHK 知识图谱与刷题诊断台/);
    assert.match(rendered.html, /找老师继续/);
    assert.match(rendered.html, /交卷，让老师点评并出下一套题/);
    assert.match(rendered.html, /仅保存成绩/);
    assert.match(rendered.html, /function esc\(value\)/);

    // 验证内联脚本转义：含 </script> 的 projectId 不应破坏脚本边界
    const xssRendered = tabDef.render({ projectId: 'bad</script><img src=x>' });
    assert.ok(!xssRendered.html.includes('bad</script>'));

    dispose();
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('whk_create_round 两步工作台闭环与禁止重复提交保护', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'whk-dsh-create-round-'));
  try {
    const mock = createMockCordisContext();
    const dispose = apply(mock.ctx, { dataDir: tmpDir });

    await mock.tools.get('whk_save_dag').execute({
      dag: createSampleDag('math-deriv-01', false),
    });

    // 第一步：Agent 通过 whk_create_round 保存待作答习题（无 submission）
    const created = await mock.tools.get('whk_create_round').execute({
      projectId: 'math-deriv-01',
      roundId: 'round_001',
      exercises: [
        {
          exerciseId: 'ex_1',
          nodeIds: ['n_limit'],
          difficulty: 2,
          prompt: '求 0<x<1 时某极限值',
          answer: '2',
          solution: '因式分解约去零因子',
          techniques: ['0/0 型先因式分解'],
        },
      ],
    });
    assert.equal(created.roundId, 'round_001');
    assert.equal(created.exerciseCount, 1);
    assert.ok(created.questionsPdfPath);
    assert.ok(created.solutionsPdfPath);
    await stat(created.questionsPdfPath);
    await stat(created.solutionsPdfPath);

    // 验证试题卷与解析卷双 PDF HTTP 端点可正常读取
    const qPdfRes = await mock.request(
      'GET',
      '/api/plugins/whk-dag/projects/math-deriv-01/rounds/round_001/questions.pdf',
    );
    assert.equal(qPdfRes.status, 200);
    assert.equal(qPdfRes.headers['content-type'], 'application/pdf');
    assert.ok(Buffer.isBuffer(qPdfRes.body) && qPdfRes.body.subarray(0, 4).toString() === '%PDF');

    const sPdfRes = await mock.request(
      'GET',
      '/api/plugins/whk-dag/projects/math-deriv-01/rounds/round_001/solutions.pdf',
    );
    assert.equal(sPdfRes.status, 200);
    assert.equal(sPdfRes.headers['content-type'], 'application/pdf');
    assert.ok(Buffer.isBuffer(sPdfRes.body) && sPdfRes.body.subarray(0, 4).toString() === '%PDF');

    // 工作台拉取最新轮次，应为待提交状态（无 submission）
    const dagRes = await mock.request('GET', '/api/plugins/whk-dag/projects/math-deriv-01/dag');
    assert.equal(dagRes.status, 200);
    assert.equal(dagRes.body.latestRound.roundId, 'round_001');
    assert.equal(dagRes.body.latestRound.submission, undefined);

    // 第二步：通过 HTTP 提交该轮结果（无需重复传 exercises）
    const firstSubmit = await mock.request(
      'POST',
      '/api/plugins/whk-dag/projects/math-deriv-01/submit',
      {
        roundId: 'round_001',
        results: [{ exerciseId: 'ex_1', outcome: 'correct', usedHint: false, errorType: 'none' }],
      },
    );
    assert.equal(firstSubmit.status, 200);
    assert.equal(firstSubmit.body.ok, true);

    // 重复提交同一轮次应被拒绝，防止 attempts 重复累加
    const dupSubmit = await mock.request(
      'POST',
      '/api/plugins/whk-dag/projects/math-deriv-01/submit',
      {
        roundId: 'round_001',
        results: [{ exerciseId: 'ex_1', outcome: 'correct', usedHint: false, errorType: 'none' }],
      },
    );
    assert.equal(dupSubmit.status, 409);
    assert.match(dupSubmit.body.error, /已提交/);

    dispose();
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

function createRealDshMockContext() {
  const tools = new Map();
  const skillProviders = new Map();
  const registrations = [];
  const effectCleanups = [];

  const ctx = {
    tools: {
      register(tool) {
        tools.set(tool.name, tool);
        return () => {
          tools.delete(tool.name);
        };
      },
    },
    skills: {
      registerProvider(provider) {
        skillProviders.set(provider.id, provider);
        return () => {
          skillProviders.delete(provider.id);
        };
      },
    },
    webServer: {
      register(reg) {
        registrations.push(reg);
        return () => {
          const idx = registrations.indexOf(reg);
          if (idx >= 0) registrations.splice(idx, 1);
        };
      },
    },
    inject(deps, callback) {
      const list = Array.isArray(deps) ? deps : Object.keys(deps || {});
      const ready = list.every((dep) => Boolean(ctx[dep]));
      if (!ready) {
        return { dispose() {} };
      }
      const cleanup = callback(ctx);
      return {
        dispose() {
          if (typeof cleanup === 'function') cleanup();
          else if (cleanup && typeof cleanup.dispose === 'function') cleanup.dispose();
        },
      };
    },
    effect(fn) {
      const cleanup = fn();
      if (typeof cleanup === 'function') {
        effectCleanups.push(cleanup);
        return () => {
          const idx = effectCleanups.indexOf(cleanup);
          if (idx >= 0) effectCleanups.splice(idx, 1);
          cleanup();
        };
      }
      return () => {};
    },
  };

  async function dispatch(method, url, rawBody) {
    const parsed = new URL(url, 'http://localhost');
    let matched = registrations.find(
      (r) => r.kind === 'exact' && r.path === parsed.pathname,
    );
    if (!matched) {
      matched = registrations.find(
        (r) => r.kind === 'prefix' && parsed.pathname.startsWith(r.path),
      );
    }
    if (!matched) {
      return { status: 404, headers: {}, bodyBuffer: Buffer.from('Not Found') };
    }

    const bodyText =
      rawBody === undefined
        ? null
        : typeof rawBody === 'string'
          ? rawBody
          : JSON.stringify(rawBody);
    const req = Readable.from(bodyText === null ? [] : [Buffer.from(bodyText, 'utf8')]);
    req.method = method.toUpperCase();
    req.url = url;
    req.headers = bodyText === null ? {} : { 'content-type': 'application/json' };

    let status = 200;
    let headers = {};
    const chunks = [];

    const res = {
      writeHead(code, hdrs = {}) {
        status = code;
        headers = Object.fromEntries(
          Object.entries(hdrs).map(([k, v]) => [k.toLowerCase(), String(v)]),
        );
      },
      end(chunk) {
        if (chunk !== undefined && chunk !== null) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'));
        }
      },
    };

    await matched.handler(req, res);
    const bodyBuffer = Buffer.concat(chunks);
    const contentType = headers['content-type'] || '';
    const json = contentType.includes('application/json')
      ? JSON.parse(bodyBuffer.toString('utf8'))
      : null;

    return {
      status,
      headers,
      bodyBuffer,
      text: bodyBuffer.toString('utf8'),
      json,
    };
  }

  return {
    ctx,
    tools,
    skillProviders,
    registrations,
    dispatch,
  };
}

test('真实 DSH 契约：ctx.inject + tools output.render + webServer.register 端到端闭环', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'whk-dsh-real-'));
  try {
    const dsh = createRealDshMockContext();
    const dispose = apply(dsh.ctx, {
      dataDir: tmpDir,
      mountPrefix: '/whk-dag',
      defaultMaxNodes: 4,
    });

    // 1. 验证所有 7 个工具都带规范 output.schema 与 output.render
    assert.equal(dsh.tools.size, 7);
    for (const tool of dsh.tools.values()) {
      assert.equal(tool.output?.schema?.type, 'string');
      assert.equal(typeof tool.output?.render, 'function');
      const renderedObj = tool.output.render({}, { ok: true });
      assert.equal(renderedObj[0].type, 'text');
      assert.match(renderedObj[0].text, /"ok": true/);
      const renderedStr = tool.output.render({}, 'plain-text');
      assert.deepEqual(renderedStr, [{ type: 'text', text: 'plain-text' }]);
    }

    // 2. 验证 ctx.inject 延迟注入成功注册 skills 与 webServer (exact x2 + prefix x1)
    assert.equal(dsh.skillProviders.size, 1);
    assert.equal(dsh.registrations.length, 3);

    // 3. 保存样例 DAG
    const saveRes = await dsh.tools.get('whk_save_dag').execute({
      dag: createSampleDag('math-real-01', false),
    });
    assert.equal(saveRes.saved, true);
    assert.equal(saveRes.viewUrl, '/whk-dag/api/projects/math-real-01/view');

    // 4. GET /whk-dag -> 302 跳转 /whk-dag/
    const redirectRes = await dsh.dispatch('GET', '/whk-dag');
    assert.equal(redirectRes.status, 302);
    assert.equal(redirectRes.headers.location, '/whk-dag/');

    // 5. GET /whk-dag/ -> 返回完整独立工作台 HTML
    const panelRes = await dsh.dispatch('GET', '/whk-dag/');
    assert.equal(panelRes.status, 200);
    assert.match(panelRes.headers['content-type'], /text\/html/);
    assert.match(panelRes.text, /WHK 知识图谱与刷题诊断台/);
    assert.match(panelRes.text, /\/whk-dag\/api/);

    // 6. GET /whk-dag/api/projects
    const listRes = await dsh.dispatch('GET', '/whk-dag/api/projects');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.total, 1);
    assert.equal(listRes.json.projects[0].projectId, 'math-real-01');

    // 7. GET /whk-dag/api/projects/:id/dag & /view
    const dagRes = await dsh.dispatch('GET', '/whk-dag/api/projects/math-real-01/dag');
    assert.equal(dagRes.status, 200);
    assert.equal(dagRes.json.projectId, 'math-real-01');
    assert.equal(dagRes.json.nextNodes.selected[0].nodeId, 'n_limit');

    const viewRes = await dsh.dispatch('GET', '/whk-dag/api/projects/math-real-01/view');
    assert.equal(viewRes.status, 200);
    assert.match(viewRes.headers['content-type'], /text\/html/);
    assert.match(viewRes.text, /<!DOCTYPE html>/i);

    // 8. POST /whk-dag/api/projects/:id/rounds (生成试题卷与解析卷双 PDF)
    const createRoundRes = await dsh.dispatch(
      'POST',
      '/whk-dag/api/projects/math-real-01/rounds',
      {
        roundId: 'round_real_01',
        exercises: [
          {
            exerciseId: 'ex_r1',
            nodeIds: ['n_limit'],
            difficulty: 2,
            prompt: '求 lim(x->1) (x^2-1)/(x-1)',
            answer: '2',
            solution: '分子因式分解为 (x-1)(x+1)，约去 (x-1) 后代入 x=1 得 2。',
            techniques: ['0/0 型先因式分解'],
          },
          {
            exerciseId: 'ex_r2',
            nodeIds: ['n_limit'],
            difficulty: 2,
            prompt: '求 lim(x->2) (x^2-4)/(x-2)',
            answer: '4',
            solution: '分子拆成 (x-2)(x+2)，约分后代入 x=2 得 4。',
            techniques: ['平方差公式约分'],
          },
        ],
      },
    );
    assert.equal(createRoundRes.status, 200);
    assert.equal(createRoundRes.json.ok, true);
    assert.equal(
      createRoundRes.json.questionsPdfUrl,
      '/whk-dag/api/projects/math-real-01/rounds/round_real_01/questions.pdf',
    );
    assert.equal(
      createRoundRes.json.solutionsPdfUrl,
      '/whk-dag/api/projects/math-real-01/rounds/round_real_01/solutions.pdf',
    );

    // 9. GET .../questions.pdf & .../solutions.pdf
    const qPdfRes = await dsh.dispatch(
      'GET',
      '/whk-dag/api/projects/math-real-01/rounds/round_real_01/questions.pdf',
    );
    assert.equal(qPdfRes.status, 200);
    assert.equal(qPdfRes.headers['content-type'], 'application/pdf');
    assert.equal(qPdfRes.bodyBuffer.subarray(0, 4).toString(), '%PDF');

    const sPdfRes = await dsh.dispatch(
      'GET',
      '/whk-dag/api/projects/math-real-01/rounds/round_real_01/solutions.pdf',
    );
    assert.equal(sPdfRes.status, 200);
    assert.equal(sPdfRes.headers['content-type'], 'application/pdf');
    assert.equal(sPdfRes.bodyBuffer.subarray(0, 4).toString(), '%PDF');

    // 10. POST /whk-dag/api/projects/:id/submit
    const submitRes = await dsh.dispatch(
      'POST',
      '/whk-dag/api/projects/math-real-01/submit',
      {
        roundId: 'round_real_01',
        results: [
          {
            exerciseId: 'ex_r1',
            outcome: 'correct',
            errorType: 'none',
            usedHint: false,
          },
          {
            exerciseId: 'ex_r2',
            outcome: 'correct',
            errorType: 'none',
            usedHint: false,
          },
        ],
        reflection: {
          summary: '真实 DSH 路由提交顺利',
          selfConfidence: 0.9,
        },
      },
    );
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.json.ok, true);
    assert.equal(submitRes.json.roundId, 'round_real_01');
    assert.equal(submitRes.json.nodeDeltas[0].afterStatus, 'green');

    // 11. 未注入 sessionController 时 POST /whk-dag/api/send-to-agent 返回 503
    const noScRes = await dsh.dispatch('POST', '/whk-dag/api/send-to-agent', {
      sessionId: 'sess-none',
      message: '请继续出题',
    });
    assert.equal(noScRes.status, 503);
    assert.match(noScRes.json.error, /sessionController/);

    // 12. 路径穿越与非法 JSON 防护
    const badPathRes = await dsh.dispatch('GET', '/whk-dag/api/projects/..%2Fetc/dag');
    assert.equal(badPathRes.status, 400);

    const badJsonRes = await dsh.dispatch(
      'POST',
      '/whk-dag/api/projects/math-real-01/submit',
      '{not-json',
    );
    assert.equal(badJsonRes.status, 400);

    // 12. 卸载清理验证
    dispose();
    assert.equal(dsh.tools.size, 0);
    assert.equal(dsh.skillProviders.size, 0);
    assert.equal(dsh.registrations.length, 0);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('浏览器端 lib/client.js：__ModuleLoader__ 注册、侧边栏/主区 slot、owned style 与 postMessage 切回对话', async () => {
  const testDir = path.dirname(fileURLToPath(import.meta.url));
  const clientJsPath = path.resolve(testDir, '../lib/client.js');
  const code = await readFile(clientJsPath, 'utf8');

  let loadedModule = null;
  const messageListeners = [];
  const headChildren = [];

  const mockDocument = {
    head: {
      querySelector() {
        return null;
      },
      appendChild(el) {
        el.parentNode = mockDocument.head;
        headChildren.push(el);
      },
      removeChild(el) {
        const idx = headChildren.indexOf(el);
        if (idx >= 0) headChildren.splice(idx, 1);
        el.parentNode = null;
      },
    },
    createElement(tag) {
      const attrs = {};
      return {
        tagName: tag.toUpperCase(),
        attrs,
        textContent: '',
        parentNode: null,
        setAttribute(k, v) {
          attrs[k] = v;
        },
        getAttribute(k) {
          return attrs[k];
        },
      };
    },
  };

  const mockWindow = {
    location: { origin: 'http://127.0.0.1:3000' },
    __ModuleLoader__: {
      load(def) {
        loadedModule = def;
      },
    },
    addEventListener(type, fn) {
      if (type === 'message') messageListeners.push(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'message') {
        const idx = messageListeners.indexOf(fn);
        if (idx >= 0) messageListeners.splice(idx, 1);
      }
    },
    dispatchEvent() {},
  };

  const clipboardWrites = [];
  const fetchCalls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    fetchCalls.push({
      url: String(url),
      method: init?.method,
      headers: init?.headers,
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    return {
      ok: true,
      status: 200,
      async json() {
        return { ok: true, accepted: true, sessionId: 'sess-123' };
      },
    };
  };

  try {
    vm.runInNewContext(code, {
      window: mockWindow,
      document: mockDocument,
      navigator: {
        language: 'zh-CN',
        clipboard: {
          async writeText(text) {
            clipboardWrites.push(text);
          },
        },
      },
      fetch: (...args) => globalThis.fetch(...args),
    });

    assert.ok(loadedModule);
    assert.equal(loadedModule.id, 'dsh-plugin-whk-dag');

    const effectCleanups = [];
    const mockReact = {
      createElement(type, props, ...children) {
        return { type, props: props || {}, children };
      },
      useEffect(fn) {
        const cleanup = fn();
        if (typeof cleanup === 'function') effectCleanups.push(cleanup);
      },
    };

    const pluginExports = loadedModule.factory((modName) => {
      if (modName === 'react') return mockReact;
      throw new Error(`Unexpected require: ${modName}`);
    });

    assert.deepEqual([...pluginExports.inject], ['sessions', 'slots', 'locale', 'layout']);

    const registeredSlots = [];
    const selectedPanels = [];
    const localeObj = { language: 'zh-CN' };
    let currentSessionId = 'sess-123';

    const clientCtx = {
      sessions: {
        list: {
          getSnapshot() {
            return { current: currentSessionId };
          },
        },
      },
      locale: localeObj,
      layout: {
        selectPanel(panelId) {
          selectedPanels.push(panelId);
        },
      },
      slots: {
        inject(_name, factory) {
          return factory();
        },
        register(meta, component) {
          const entry = { meta, component };
          registeredSlots.push(entry);
          return () => {
            const idx = registeredSlots.indexOf(entry);
            if (idx >= 0) registeredSlots.splice(idx, 1);
          };
        },
      },
    };

    const dispose = pluginExports.apply(clientCtx, { mountPrefix: '/whk-dag' });

    // 验证 owned <style> 已挂载
    assert.equal(headChildren.length, 1);
    assert.equal(headChildren[0].attrs['data-plugin'], 'dsh-plugin-whk-dag');
    assert.equal(headChildren[0].attrs['data-plugin-css'], 'dsh-plugin-whk-dag/client.css');

    // 验证 sidebar.panellist 与 main 注册
    assert.equal(registeredSlots.length, 2);
    const sidebarEntry = registeredSlots.find((s) => s.meta.name === 'sidebar.panellist');
    const mainEntry = registeredSlots.find((s) => s.meta.name === 'main');
    assert.ok(sidebarEntry);
    assert.ok(mainEntry);
    assert.equal(sidebarEntry.meta.id, 'whk-dag');
    assert.equal(sidebarEntry.meta.order, 35);
    assert.equal(sidebarEntry.meta.label(), 'WHK 刷题诊断');
    localeObj.language = 'en-US';
    assert.equal(sidebarEntry.meta.label(), 'WHK DAG Tutor');

    assert.equal(mainEntry.meta.key, 'whk-dag');
    const pageTree = mainEntry.component();
    assert.equal(pageTree.children[0].type, 'iframe');
    assert.equal(pageTree.children[0].props.src, '/whk-dag/');

    // 模拟 iframe 发送 whk-dag:send-to-agent -> 真实 POST /whk-dag/api/send-to-agent 并在成功后切回对话 selectPanel(null)
    assert.equal(messageListeners.length, 1);
    const iframeReplies = [];
    const mockIframeSource = {
      postMessage(payload, targetOrigin) {
        iframeReplies.push({ payload, targetOrigin });
      },
    };

    await messageListeners[0]({
      origin: 'http://127.0.0.1:3000',
      source: mockIframeSource,
      data: { type: 'whk-dag:send-to-agent', projectId: 'math-real-01', message: '进入下一轮' },
    });

    assert.equal(fetchCalls.length, 1);
    assert.equal(fetchCalls[0].url, '/whk-dag/api/send-to-agent');
    assert.equal(fetchCalls[0].method, 'POST');
    assert.deepEqual(fetchCalls[0].body, {
      sessionId: 'sess-123',
      message: '进入下一轮',
      mode: 'queue',
    });
    assert.deepEqual(selectedPanels, [null]);
    assert.equal(iframeReplies.length, 1);
    assert.equal(iframeReplies[0].targetOrigin, 'http://127.0.0.1:3000');
    assert.deepEqual({ ...iframeReplies[0].payload }, {
      type: 'whk-dag:send-to-agent-result',
      ok: true,
      sessionId: 'sess-123',
    });

    // 无当前会话时：不发请求、不切面板，回退复制到剪贴板并回传 ok: false
    currentSessionId = null;
    await messageListeners[0]({
      origin: 'http://127.0.0.1:3000',
      source: mockIframeSource,
      data: { type: 'whk-dag:send-to-agent', projectId: 'math-real-01', message: '无会话兜底消息' },
    });
    assert.equal(fetchCalls.length, 1);
    assert.deepEqual(selectedPanels, [null]);
    assert.deepEqual(clipboardWrites, ['无会话兜底消息']);
    assert.equal(iframeReplies.length, 2);
    assert.equal(iframeReplies[1].payload.ok, false);
    assert.equal(iframeReplies[1].payload.copiedToClipboard, true);

    // 卸载清理验证
    while (effectCleanups.length > 0) effectCleanups.pop()();
    dispose();
    assert.equal(headChildren.length, 0);
    assert.equal(registeredSlots.length, 0);
    assert.equal(messageListeners.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('严格 Cordis Proxy 测试：未声明 inject 属性访问直接抛错，零报错挂载并验证路由与卸载', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'whk-dsh-strict-proxy-'));
  try {
    const tools = new Map();
    const skillProviders = new Map();
    const registrations = [];
    const logs = [];
    const effectCleanups = [];
    const promptCalls = [];

    const services = {
      tools: {
        register(tool) {
          tools.set(tool.name, tool);
          return () => {
            tools.delete(tool.name);
          };
        },
      },
      skills: {
        registerProvider(provider) {
          skillProviders.set(provider.id, provider);
          return () => {
            skillProviders.delete(provider.id);
          };
        },
      },
      webServer: {
        register(reg) {
          registrations.push(reg);
          return () => {
            const idx = registrations.indexOf(reg);
            if (idx >= 0) registrations.splice(idx, 1);
          };
        },
      },
      sessionController: {
        async prompt(request, signal) {
          promptCalls.push({ request, signal });
          return { accepted: true };
        },
      },
    };

    const GUARDED_SERVICES = new Set([
      'tools',
      'skills',
      'webServer',
      'http',
      'slots',
      'sidebarRightTabs',
      'sidebarRight',
      'console',
      'sessionController',
    ]);

    function createStrictCtx(allowed) {
      const target = {
        inject(deps, callback) {
          const depList = Array.isArray(deps) ? deps : Object.keys(deps || {});
          const nextAllowed = new Set([...allowed, ...depList]);
          const subCtx = createStrictCtx(nextAllowed);
          const cleanup = callback(subCtx);
          return {
            dispose() {
              if (typeof cleanup === 'function') cleanup();
              else if (cleanup && typeof cleanup.dispose === 'function') cleanup.dispose();
            },
          };
        },
        effect(fn) {
          const cleanup = fn();
          if (typeof cleanup === 'function') {
            effectCleanups.push(cleanup);
            return () => {
              const idx = effectCleanups.indexOf(cleanup);
              if (idx >= 0) effectCleanups.splice(idx, 1);
              cleanup();
            };
          }
          return () => {};
        },
        logger(scope) {
          return {
            info(...args) {
              logs.push({ scope, args });
            },
            warn() {},
            error() {},
          };
        },
      };

      return new Proxy(target, {
        get(obj, prop, receiver) {
          if (typeof prop === 'string' && GUARDED_SERVICES.has(prop)) {
            if (!allowed.has(prop)) {
              throw new Error(`cannot get property '${prop}' without inject`);
            }
            return services[prop];
          }
          return Reflect.get(obj, prop, receiver);
        },
      });
    }

    const strictCtx = createStrictCtx(new Set([...inject]));

    // 自检：根上下文直接访问未注入服务必须抛错
    assert.throws(() => strictCtx.slots, /cannot get property 'slots' without inject/);
    assert.throws(() => strictCtx.webServer, /cannot get property 'webServer' without inject/);
    assert.throws(() => strictCtx.skills, /cannot get property 'skills' without inject/);
    assert.throws(() => strictCtx.http, /cannot get property 'http' without inject/);
    assert.throws(() => strictCtx.console, /cannot get property 'console' without inject/);
    assert.throws(
      () => strictCtx.sessionController,
      /cannot get property 'sessionController' without inject/,
    );

    // 在严格 Proxy 下零报错挂载
    const dispose = apply(strictCtx, {
      mountPrefix: '/whk-dag',
      dataDir: tmpDir,
    });

    assert.equal(tools.size, 7);
    assert.equal(skillProviders.size, 1);
    assert.equal(registrations.length, 3);
    assert.ok(logs.some((entry) => String(entry.args[0] || '').includes('/whk-dag')));

    // 写入一个样例项目供 API 测试
    const saveRes = await tools.get('whk_save_dag').execute({
      dag: createSampleDag('strict-proj-01', false),
    });
    assert.equal(saveRes.saved, true);

    async function dispatchStrict(method, url, rawBody, opts = {}) {
      const parsed = new URL(url, 'http://localhost');
      let matched = registrations.find(
        (r) => r.kind === 'exact' && r.path === parsed.pathname,
      );
      if (!matched) {
        matched = registrations.find(
          (r) =>
            r.kind === 'prefix' &&
            (parsed.pathname === r.path || parsed.pathname.startsWith(`${r.path}/`)),
        );
      }
      if (!matched) {
        return { status: 404, headers: {}, text: 'Not Found', json: null };
      }

      let reqUrl = url;
      if (opts.stripPrefix && matched.kind === 'prefix') {
        const strippedPath = parsed.pathname.slice(matched.path.length) || '/';
        reqUrl = `${strippedPath}${parsed.search}`;
      }

      const bodyText =
        rawBody === undefined
          ? null
          : typeof rawBody === 'string'
            ? rawBody
            : JSON.stringify(rawBody);
      const req = Readable.from(bodyText === null ? [] : [Buffer.from(bodyText, 'utf8')]);
      req.method = method.toUpperCase();
      req.url = reqUrl;
      req.headers = bodyText === null ? {} : { 'content-type': 'application/json' };

      let status = 200;
      let headers = {};
      const chunks = [];
      const res = {
        writeHead(code, hdrs = {}) {
          status = code;
          headers = Object.fromEntries(
            Object.entries(hdrs).map(([k, v]) => [k.toLowerCase(), String(v)]),
          );
        },
        end(chunk) {
          if (chunk !== undefined && chunk !== null) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'));
          }
        },
      };

      await matched.handler(req, res);
      const buf = Buffer.concat(chunks);
      const text = buf.toString('utf8');
      const contentType = headers['content-type'] || '';
      const json = contentType.includes('application/json') ? JSON.parse(text) : null;
      return { status, headers, text, json };
    }

    // 1. GET /whk-dag -> 302 -> /whk-dag/
    const redir = await dispatchStrict('GET', '/whk-dag');
    assert.equal(redir.status, 302);
    assert.equal(redir.headers.location, '/whk-dag/');

    // 2. GET /whk-dag/ (完整路径与剥离前缀路径) -> 200 HTML
    const htmlFull = await dispatchStrict('GET', '/whk-dag/');
    assert.equal(htmlFull.status, 200);
    assert.match(htmlFull.headers['content-type'], /text\/html/);
    assert.match(htmlFull.text, /WHK 知识图谱与刷题诊断台/);
    assert.match(htmlFull.text, /error-banner/);

    const htmlStripped = await dispatchStrict('GET', '/whk-dag/?projectId=strict-proj-01', undefined, {
      stripPrefix: true,
    });
    assert.equal(htmlStripped.status, 200);
    assert.match(htmlStripped.headers['content-type'], /text\/html/);
    assert.match(htmlStripped.text, /WHK 知识图谱与刷题诊断台/);

    // 3. GET /whk-dag/api/projects (完整路径与剥离前缀路径 /projects) -> 200 JSON
    const apiFull = await dispatchStrict('GET', '/whk-dag/api/projects');
    assert.equal(apiFull.status, 200);
    assert.equal(apiFull.json.total, 1);
    assert.equal(apiFull.json.projects[0].projectId, 'strict-proj-01');

    const apiStripped = await dispatchStrict('GET', '/whk-dag/api/projects', undefined, {
      stripPrefix: true,
    });
    assert.equal(apiStripped.status, 200);
    assert.equal(apiStripped.json.total, 1);
    assert.equal(apiStripped.json.projects[0].projectId, 'strict-proj-01');

    // 4. POST /whk-dag/api/send-to-agent -> 调用 sessionController.prompt 并返回 200 { ok: true, accepted: true }
    const sendRes = await dispatchStrict('POST', '/whk-dag/api/send-to-agent', {
      sessionId: 'sess-strict-123',
      message: '请继续按拓扑序出下一轮练习题',
      mode: 'queue',
    });
    assert.equal(sendRes.status, 200);
    assert.equal(sendRes.json.ok, true);
    assert.equal(sendRes.json.accepted, true);
    assert.equal(sendRes.json.sessionId, 'sess-strict-123');
    assert.equal(sendRes.json.mode, 'queue');
    assert.match(sendRes.json.requestId, /^whk-/);
    assert.equal(promptCalls.length, 1);
    assert.deepEqual(promptCalls[0].request, {
      requestId: sendRes.json.requestId,
      sessionId: 'sess-strict-123',
      mode: 'queue',
      content: [{ type: 'text', text: '请继续按拓扑序出下一轮练习题' }],
    });
    assert.ok(promptCalls[0].signal instanceof AbortSignal);

    // 4b. 参数校验：缺少 sessionId 或 message 返回 400
    const badSendRes = await dispatchStrict('POST', '/whk-dag/api/send-to-agent', {
      sessionId: '',
      message: '测试',
    });
    assert.equal(badSendRes.status, 400);

    // 5. dispose() 干净卸载
    dispose();
    assert.equal(tools.size, 0);
    assert.equal(skillProviders.size, 0);
    assert.equal(registrations.length, 0);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('多任务并行管理：新建任务 -> 并行列出 initializing 与 in_progress -> 待建图 200 空态 -> 删除校验 404', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'whk-dsh-multitask-'));
  try {
    // Part A: 真实 DSH webServer.register 路由验证
    const dsh = createRealDshMockContext();
    const disposeDsh = apply(dsh.ctx, {
      dataDir: tmpDir,
      mountPrefix: '/whk-dag',
    });

    // 先保存第 1 个已建图项目（in_progress）
    await dsh.tools.get('whk_save_dag').execute({
      dag: createSampleDag('math-deriv-01', false),
    });

    // 参数校验：缺必填字段返回 400
    const badCreate = await dsh.dispatch('POST', '/whk-dag/api/projects', {
      subject: '大学物理',
      title: '',
    });
    assert.equal(badCreate.status, 400);

    // 创建第 2 个并行任务（自定义 projectId）
    const createRes = await dsh.dispatch('POST', '/whk-dag/api/projects', {
      projectId: 'linalg-eigen-01',
      subject: '线性代数',
      title: '第5章 特征值与特征向量',
      materialPaths: ['notes/linalg-ch5.pdf', 'slides/eigen.pptx'],
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.ok, true);
    assert.equal(createRes.json.projectId, 'linalg-eigen-01');
    assert.equal(createRes.json.status, 'initializing');
    assert.equal(createRes.json.hasDag, false);
    assert.deepEqual(createRes.json.materialPaths, ['notes/linalg-ch5.pdf', 'slides/eigen.pptx']);

    // 重复 projectId 返回 409
    const dupCreate = await dsh.dispatch('POST', '/whk-dag/api/projects', {
      projectId: 'linalg-eigen-01',
      subject: '线性代数',
      title: '重复任务',
    });
    assert.equal(dupCreate.status, 409);

    // 自动生成 projectId 创建第 3 个并行任务
    const autoCreate = await dsh.dispatch('POST', '/whk-dag/api/projects', {
      subject: '高等数学',
      title: '多元函数微分学',
    });
    assert.equal(autoCreate.status, 201);
    assert.match(autoCreate.json.projectId, /^task-/);

    // GET /projects 同时返回 3 个并行任务（包含 initializing 与 in_progress）
    const listRes = await dsh.dispatch('GET', '/whk-dag/api/projects');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.total, 3);
    const byId = new Map(listRes.json.projects.map((p) => [p.projectId, p]));
    assert.equal(byId.get('math-deriv-01')?.status, 'in_progress');
    assert.equal(byId.get('math-deriv-01')?.hasDag, true);
    assert.equal(byId.get('linalg-eigen-01')?.status, 'initializing');
    assert.equal(byId.get('linalg-eigen-01')?.hasDag, false);
    assert.equal(byId.get(autoCreate.json.projectId)?.status, 'initializing');

    // GET /projects/:id/dag 对待建图任务返回 200 { hasDag: false, status: 'initializing' }
    const initDagRes = await dsh.dispatch('GET', '/whk-dag/api/projects/linalg-eigen-01/dag');
    assert.equal(initDagRes.status, 200);
    assert.equal(initDagRes.json.projectId, 'linalg-eigen-01');
    assert.equal(initDagRes.json.status, 'initializing');
    assert.equal(initDagRes.json.hasDag, false);
    assert.equal(initDagRes.json.dag, null);
    assert.equal(initDagRes.json.nextNodes, null);
    assert.equal(initDagRes.json.latestRound, null);
    assert.equal(initDagRes.json.taskMeta.subject, '线性代数');
    assert.equal(initDagRes.json.taskMeta.title, '第5章 特征值与特征向量');

    // 检查独立工作台 HTML 含简化后的学生友好文案与新建弹窗，并校验内联脚本语法合法
    const panelHtmlRes = await dsh.dispatch('GET', '/whk-dag/');
    assert.equal(panelHtmlRes.status, 200);
    assert.match(panelHtmlRes.text, /我的课程/);
    assert.match(panelHtmlRes.text, /知识地图/);
    assert.match(panelHtmlRes.text, /做题与对答案/);
    assert.match(panelHtmlRes.text, /\+ 新专题/);
    assert.match(panelHtmlRes.text, /new-task-modal/);
    assert.match(panelHtmlRes.text, /开始学习/);
    assert.ok(!panelHtmlRes.text.includes('new-task-id'), '弹窗不应再出现自定义任务 ID 输入框');
    const scriptMatch = panelHtmlRes.text.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(scriptMatch && scriptMatch[1], 'HTML 应包含内联脚本');
    new vm.Script(scriptMatch[1]);

    // DELETE /projects/:id 正常删除并校验 404
    const delRes = await dsh.dispatch('DELETE', '/whk-dag/api/projects/linalg-eigen-01');
    assert.equal(delRes.status, 200);
    assert.deepEqual(delRes.json, { ok: true, deleted: 'linalg-eigen-01' });

    const afterDelDag = await dsh.dispatch('GET', '/whk-dag/api/projects/linalg-eigen-01/dag');
    assert.equal(afterDelDag.status, 404);

    const delAgain = await dsh.dispatch('DELETE', '/whk-dag/api/projects/linalg-eigen-01');
    assert.equal(delAgain.status, 404);

    const badDel = await dsh.dispatch('DELETE', '/whk-dag/api/projects/..%2Fescape');
    assert.equal(badDel.status, 400);

    disposeDsh();

    // Part B: 模拟 webServer.route 路由验证
    const mock = createMockCordisContext();
    const disposeMock = apply(mock.ctx, { dataDir: tmpDir });

    const routeCreate = await mock.request('POST', '/api/plugins/whk-dag/projects', {
      projectId: 'prob-stat-01',
      subject: '概率论与数理统计',
      title: '随机变量及其分布',
    });
    assert.equal(routeCreate.status, 201);
    assert.equal(routeCreate.body.status, 'initializing');

    const routeDag = await mock.request('GET', '/api/plugins/whk-dag/projects/prob-stat-01/dag');
    assert.equal(routeDag.status, 200);
    assert.equal(routeDag.body.hasDag, false);
    assert.equal(routeDag.body.status, 'initializing');

    const routeDel = await mock.request('DELETE', '/api/plugins/whk-dag/projects/prob-stat-01');
    assert.equal(routeDel.status, 200);
    assert.deepEqual(routeDel.body, { ok: true, deleted: 'prob-stat-01' });

    const routeDelMissing = await mock.request('DELETE', '/api/plugins/whk-dag/projects/prob-stat-01');
    assert.equal(routeDelMissing.status, 404);

    disposeMock();
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
});

function findLocalChromiumBinary() {
  const candidates = [
    ...(process.env.CHROME_BIN ? [process.env.CHROME_BIN] : []),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/microsoft-edge',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
  ];
  for (const bin of candidates) {
    if (existsSync(bin)) return bin;
  }
  return null;
}

test('前端真实浏览器交互验证（Headless Edge/Chrome CDP）：点选对错、错因展开/收起、看了提示、展开解析、交卷 payload 与已交卷锁定态', async (t) => {
  const browserBin = findLocalChromiumBinary();
  if (!browserBin) {
    t.skip('未检测到本机 Edge/Chrome 可执行文件，跳过真实浏览器 CDP 交互测试');
    return;
  }

  const panelHtml = renderWhkDagPanelHtml({
    title: 'WHK 知识图谱与刷题诊断台',
    apiPrefix: '/whk-dag/api',
    initialProjectId: 'ui-e2e-01',
  });

  const sampleDag = createSampleDag('ui-e2e-01', false);
  const baseRound = {
    roundId: 'round-e2e-01',
    projectId: 'ui-e2e-01',
    targetNodeIds: ['n_limit', 'n_deriv_def'],
    paperMeta: {
      title: '导数基础第 1 轮专练',
      suggestedMinutes: 20,
      totalScore: 20,
    },
    exercises: [
      {
        exerciseId: 'ex-e2e-1',
        nodeIds: ['n_limit'],
        questionType: 'single_choice',
        difficulty: 2,
        prompt: '求 lim(x->1) (x^2-1)/(x-1) 的值',
        options: ['A. 1', 'B. 2', 'C. 3', 'D. 4'],
        answer: 'B',
        approach: '先因式分解再约去零因子',
        solution: '(x^2-1)/(x-1) = x+1，代入 x=1 得 2。',
        techniques: ['0/0 型因式分解'],
      },
      {
        exerciseId: 'ex-e2e-2',
        nodeIds: ['n_deriv_def'],
        questionType: 'calculation',
        difficulty: 3,
        prompt: '求 f(x)=x^2 在 x=1 处的导数值',
        answer: '2',
        solution: 'lim(h->0) ((1+h)^2-1)/h = 2。',
        techniques: ['差商展开'],
      },
    ],
  };

  let roundMode = 'empty_submission_obj'; // 先测试带空 submission: {} 不会误锁
  let capturedSubmitBody = null;

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    if (reqUrl.pathname === '/' || reqUrl.pathname === '/whk-dag/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(panelHtml);
      return;
    }
    if (reqUrl.pathname === '/whk-dag/api/projects' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          total: 1,
          projects: [
            {
              projectId: 'ui-e2e-01',
              subject: '数学',
              title: '高中数学·导数基础',
              status: 'in_progress',
              hasDag: true,
              progress: { total: 2, green: 0, yellow: 0, red: 0, untested: 2, allGreen: false },
              roundCount: 1,
            },
          ],
        }),
      );
      return;
    }
    if (reqUrl.pathname === '/whk-dag/api/projects/ui-e2e-01/dag' && req.method === 'GET') {
      const latestRound =
        roundMode === 'submitted' && capturedSubmitBody
          ? { ...baseRound, submission: capturedSubmitBody.submission }
          : roundMode === 'empty_submission_obj'
            ? { ...baseRound, submission: {} }
            : baseRound;
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          projectId: 'ui-e2e-01',
          hasDag: true,
          status: 'in_progress',
          dag: sampleDag,
          progress: { total: 2, green: 0, yellow: 0, red: 0, untested: 2, allGreen: false },
          nextNodes: {
            allGreen: false,
            selected: [{ nodeId: 'n_limit', title: '极限的基本概念与运算法则', status: 'untested', reason: '前置' }],
          },
          latestRound,
        }),
      );
      return;
    }
    if (reqUrl.pathname === '/whk-dag/api/projects/ui-e2e-01/submit' && req.method === 'POST') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      capturedSubmitBody = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      roundMode = 'submitted';
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: true,
          roundId: baseRound.roundId,
          allGreen: false,
          nodeDeltas: [
            {
              nodeId: 'n_limit',
              title: '极限的基本概念与运算法则',
              beforeStatus: 'untested',
              afterStatus: 'red',
              beforeScore: 0,
              afterScore: 0.25,
            },
          ],
          diagnosticNotes: ['第 1 题出现计算失误，需强化约分步骤。'],
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const userDataDir = await mkdtemp(path.join(os.tmpdir(), 'whk-edge-e2e-'));
  const debugPort = 20000 + Math.floor(Math.random() * 15000);

  const targetUrl = `http://127.0.0.1:${port}/#practice`;
  const browserArgs = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-address=127.0.0.1',
    '--remote-allow-origins=*',
    ...(process.platform === 'linux'
      ? [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-software-rasterizer',
        ]
      : []),
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    targetUrl,
  ];
  const browser = spawn(browserBin, browserArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderrBuf = '';
  let spawnError = null;
  browser.on('error', (err) => {
    spawnError = err;
  });
  browser.stderr?.on('data', (chunk) => {
    if (stderrBuf.length >= 2048) return;
    stderrBuf += chunk.toString('utf8').slice(0, 2048 - stderrBuf.length);
  });

  let ws = null;
  try {
    let wsUrl = null;
    let needsNavigate = false;
    for (let i = 0; i < 120; i += 1) {
      if (browser.exitCode !== null || browser.signalCode !== null || spawnError) break;
      await new Promise((r) => setTimeout(r, 150));
      if (browser.exitCode !== null || browser.signalCode !== null || spawnError) break;
      try {
        const resp = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
        if (!resp.ok) continue;
        const targets = await resp.json();
        const exactPage = targets.find(
          (item) => item.type === 'page' && String(item.url || '').includes(`127.0.0.1:${port}`),
        );
        if (exactPage && exactPage.webSocketDebuggerUrl) {
          wsUrl = exactPage.webSocketDebuggerUrl;
          needsNavigate = false;
          break;
        }
        const fallbackPage = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
        if (fallbackPage && i >= 5) {
          wsUrl = fallbackPage.webSocketDebuggerUrl;
          needsNavigate = true;
          break;
        }
      } catch {
        // retry until CDP is ready
      }
    }
    assert.ok(
      wsUrl,
      `Headless Edge/Chrome CDP 未能就绪 (bin=${browserBin}, exitCode=${browser.exitCode}, signal=${browser.signalCode}${
        spawnError ? `, spawnError=${spawnError.message}` : ''
      }${stderrBuf.trim() ? `, stderr=${stderrBuf.trim()}` : ''})`,
    );

    ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    let seq = 1;
    const pending = new Map();
    const pageErrors = [];
    const consoleErrors = [];

    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        pageErrors.push(msg.params?.exceptionDetails?.text || JSON.stringify(msg.params));
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        consoleErrors.push(JSON.stringify(msg.params.args));
      }
    });

    const cdp = (method, params = {}) =>
      new Promise((resolve) => {
        const id = seq++;
        pending.set(id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
      });

    const evalJs = async (expression) => {
      const res = await cdp('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (res.result?.exceptionDetails) {
        throw new Error(`Browser eval exception: ${JSON.stringify(res.result.exceptionDetails)}`);
      }
      return res.result?.result?.value;
    };

    await cdp('Runtime.enable');
    if (needsNavigate) {
      await cdp('Page.enable');
      await cdp('Page.navigate', { url: targetUrl });
    }

    // 等待练习列表渲染完成
    let ready = false;
    for (let i = 0; i < 60; i += 1) {
      ready = await evalJs(`Boolean(document.querySelector('[data-action="outcome"][data-ex="ex-e2e-1"]'))`);
      if (ready) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal(ready, true, '做题列表应在页面加载后渲染出对错按钮');

    // 1. 验证空 submission: {} 不会误锁，且未提交轮次按钮可点
    const initialState = await evalJs(`(() => {
      const lockedBanner = document.getElementById('practice-locked-banner');
      const btnWrong = document.querySelector('[data-action="outcome"][data-ex="ex-e2e-1"][data-val="incorrect"]');
      return {
        lockedBannerHidden: lockedBanner.hidden,
        btnDisabled: btnWrong.disabled,
        initialTally: document.getElementById('live-tally').textContent,
      };
    })()`);
    assert.equal(initialState.lockedBannerHidden, true);
    assert.equal(initialState.btnDisabled, false);
    assert.match(initialState.initialTally, /做对了 2.*半对 0.*做错了 0.*没做 0/);

    // 2. 真实点击第 1 题：做错了 -> 算错了 -> 看了提示 -> 展开/折叠题干解析
    const step1 = await evalJs(`(() => {
      const btnWrong = document.querySelector('[data-action="outcome"][data-ex="ex-e2e-1"][data-val="incorrect"]');
      btnWrong.click();
      const errRow1 = document.querySelector('[data-error-row="ex-e2e-1"]');
      const errRowVisibleAfterWrong = !errRow1.hidden;

      const btnCalc = document.querySelector('[data-action="error"][data-ex="ex-e2e-1"][data-val="calculation"]');
      btnCalc.click();

      const btnHint = document.querySelector('[data-action="hint"][data-ex="ex-e2e-1"]');
      btnHint.click();

      const previewLeft = document.querySelector('[data-action="toggle-detail"][data-ex="ex-e2e-1"]');
      const row1 = previewLeft.closest('.ex-row');
      previewLeft.click();
      const expandedAfterFirstClick = row1.classList.contains('expanded');
      previewLeft.click();
      const expandedAfterSecondClick = row1.classList.contains('expanded');

      return {
        wrongActive: btnWrong.classList.contains('active-incorrect'),
        wrongPressed: btnWrong.getAttribute('aria-pressed'),
        errRowVisibleAfterWrong,
        calcActive: btnCalc.classList.contains('active'),
        calcPressed: btnCalc.getAttribute('aria-pressed'),
        hintActive: btnHint.classList.contains('active'),
        hintPressed: btnHint.getAttribute('aria-pressed'),
        expandedAfterFirstClick,
        expandedAfterSecondClick,
        tallyAfterEx1: document.getElementById('live-tally').textContent,
      };
    })()`);
    assert.equal(step1.wrongActive, true);
    assert.equal(step1.wrongPressed, 'true');
    assert.equal(step1.errRowVisibleAfterWrong, true);
    assert.equal(step1.calcActive, true);
    assert.equal(step1.calcPressed, 'true');
    assert.equal(step1.hintActive, true);
    assert.equal(step1.hintPressed, 'true');
    assert.equal(step1.expandedAfterFirstClick, true);
    assert.equal(step1.expandedAfterSecondClick, false);
    assert.match(step1.tallyAfterEx1, /做对了 1.*半对 0.*做错了 1.*没做 0/);

    // 3. 真实点击第 2 题：半对（展开错因）-> 做对了（收起错因）-> 没做（更新计数），并选薄弱点 + 填写心得
    const step2 = await evalJs(`(() => {
      const btnPartial = document.querySelector('[data-action="outcome"][data-ex="ex-e2e-2"][data-val="partial"]');
      const btnCorrect = document.querySelector('[data-action="outcome"][data-ex="ex-e2e-2"][data-val="correct"]');
      const btnSkipped = document.querySelector('[data-action="outcome"][data-ex="ex-e2e-2"][data-val="skipped"]');
      const errRow2 = document.querySelector('[data-error-row="ex-e2e-2"]');

      btnPartial.click();
      const expandedOnPartial = !errRow2.hidden;
      btnCorrect.click();
      const hiddenOnCorrect = errRow2.hidden;
      btnSkipped.click();
      const hiddenOnSkipped = errRow2.hidden;

      const weakBtn = document.querySelector('.weak-pill[data-weak-id="n_limit"]');
      weakBtn.click();
      const reflection = document.getElementById('reflection-input');
      reflection.value = '第 1 题约分算错了，第 2 题来不及做';

      return {
        expandedOnPartial,
        hiddenOnCorrect,
        hiddenOnSkipped,
        weakSelected: weakBtn.classList.contains('selected'),
        weakCountText: document.getElementById('weak-selected-count').textContent,
        tallyAfterEx2: document.getElementById('live-tally').textContent,
      };
    })()`);
    assert.equal(step2.expandedOnPartial, true);
    assert.equal(step2.hiddenOnCorrect, true);
    assert.equal(step2.hiddenOnSkipped, true);
    assert.equal(step2.weakSelected, true);
    assert.equal(step2.weakCountText, '已选 1 项');
    assert.match(step2.tallyAfterEx2, /做对了 0.*半对 0.*做错了 1.*没做 1/);

    // 4. 点击「仅保存成绩」并等待提交与页面重新加载完成
    await evalJs(`document.getElementById('save-only-btn').click()`);
    for (let i = 0; i < 40; i += 1) {
      if (capturedSubmitBody) {
        const lockedVisible = await evalJs(`!document.getElementById('practice-locked-banner').hidden`);
        if (lockedVisible) break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    assert.ok(capturedSubmitBody, '点击仅保存成绩应发送 POST /submit 请求');
    assert.equal(capturedSubmitBody.roundId, 'round-e2e-01');
    assert.deepEqual(capturedSubmitBody.submission.results, [
      {
        exerciseId: 'ex-e2e-1',
        outcome: 'incorrect',
        errorType: 'calculation',
        usedHint: true,
      },
      {
        exerciseId: 'ex-e2e-2',
        outcome: 'skipped',
        errorType: 'none',
        usedHint: false,
      },
    ]);
    assert.equal(capturedSubmitBody.submission.reflection.summary, '第 1 题约分算错了，第 2 题来不及做');
    assert.deepEqual(capturedSubmitBody.submission.reflection.selfReportedWeakNodes, ['n_limit']);

    // 5. 验证交卷后进入清晰的只读锁定态：横幅可见、按钮 disabled、点击锁定区域弹出提示、题干仍可展开复盘
    const lockedCheck = await evalJs(`(() => {
      const banner = document.getElementById('practice-locked-banner');
      const badge = document.getElementById('practice-locked-badge');
      const btnWrong = document.querySelector('[data-action="outcome"][data-ex="ex-e2e-1"][data-val="incorrect"]');
      const controls = btnWrong.closest('.ex-controls');
      controls.click();
      const toastText = document.getElementById('toast').textContent;

      const previewLeft = document.querySelector('[data-action="toggle-detail"][data-ex="ex-e2e-1"]');
      const row1 = previewLeft.closest('.ex-row');
      previewLeft.click();

      return {
        bannerHidden: banner.hidden,
        bannerText: document.getElementById('practice-locked-text').textContent,
        badgeHidden: badge.hidden,
        btnDisabled: btnWrong.disabled,
        controlsLocked: controls.classList.contains('is-locked'),
        toastText,
        canStillExpandDetail: row1.classList.contains('expanded'),
      };
    })()`);
    assert.equal(lockedCheck.bannerHidden, false);
    assert.match(lockedCheck.bannerText, /已.*交卷.*只读/);
    assert.equal(lockedCheck.badgeHidden, false);
    assert.equal(lockedCheck.btnDisabled, true);
    assert.equal(lockedCheck.controlsLocked, true);
    assert.match(lockedCheck.toastText, /已交卷锁定/);
    assert.equal(lockedCheck.canStillExpandDetail, true);

    assert.deepEqual(consoleErrors, [], '页面不应产生任何 console.error');
    assert.deepEqual(pageErrors, [], '页面不应产生任何未捕获异常');
  } finally {
    if (ws) ws.close();
    browser.kill();
    server.close();
    await new Promise((r) => setTimeout(r, 250));
    await rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
});
