import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  applyRoundSubmission,
  getProgressSummary,
  renderDagHtml,
  selectNextNodes,
  validateDag,
} from '../../core/src/index.ts';
import type {
  ApplyRoundResult,
  Exercise,
  PracticeRound,
  RoundSubmission,
  WhkDag,
} from '../../core/src/index.ts';
import { defineTool, trackDisposable } from './cordis-types.ts';
import type {
  Disposable,
  DshContext,
  DshToolDefinition,
} from './cordis-types.ts';
import type { WhkProjectStore } from './store.ts';

const execFileAsync = promisify(execFile);

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_EXTRACT_SCRIPT_PATH = path.resolve(
  CURRENT_DIR,
  '../../skill/whk-dag-tutor/scripts/extract_materials.py',
);
export const DEFAULT_RENDER_PDF_SCRIPT_PATH = path.resolve(
  CURRENT_DIR,
  '../../skill/whk-dag-tutor/scripts/render_exam_pdfs.py',
);

export interface RegisterWhkToolsOptions {
  store: WhkProjectStore;
  defaultMaxNodes: number;
  pythonBin: string;
  apiPrefix: string;
  extractScriptPath?: string;
  renderPdfScriptPath?: string;
  hasClientPanel?: boolean;
}

export interface PreprocessMaterialsInput {
  inputPaths: string[];
  projectId?: string;
  maxChars?: number;
  noRecursive?: boolean;
}

export interface SaveDagInput {
  projectId?: string;
  dag: WhkDag;
}

export interface GetDagStatusInput {
  projectId: string;
}

export interface TopoNextInput {
  projectId: string;
  maxNodes?: number;
}

export interface SubmitRoundInput {
  projectId: string;
  roundId?: string;
  createdAt?: string;
  targetNodeIds?: string[];
  exercises?: Exercise[];
  submission: RoundSubmission;
}

export interface RenderDagInput {
  projectId: string;
  title?: string;
  maxNextNodes?: number;
}

export interface SubmitRoundExecutionResult {
  projectId: string;
  roundId: string;
  roundPath: string;
  dagPath: string;
  htmlPath: string;
  viewUrl: string;
  nodeDeltas: ApplyRoundResult['nodeDeltas'];
  diagnosticNotes: string[];
  prerequisiteReviewFlags: ApplyRoundResult['prerequisiteReviewFlags'];
  allGreen: boolean;
  progress: ApplyRoundResult['progress'];
  dag: WhkDag;
}

function buildViewUrl(apiPrefix: string, projectId: string): string {
  const cleanPrefix = apiPrefix.replace(/\/+$/, '');
  return `${cleanPrefix}/projects/${encodeURIComponent(projectId)}/view`;
}

export interface CreateRoundInput {
  projectId: string;
  roundId?: string;
  createdAt?: string;
  targetNodeIds?: string[];
  paperMeta?: PracticeRound['paperMeta'];
  exercises: Exercise[];
  renderPdfs?: boolean;
}

export interface CreateRoundExecutionResult {
  projectId: string;
  roundId: string;
  roundPath: string;
  round: PracticeRound;
  viewUrl: string;
  questionsPdfPath?: string;
  solutionsPdfPath?: string;
  questionsPdfUrl?: string;
  solutionsPdfUrl?: string;
  pdfEngine?: string;
}

export async function executeCreateRound(
  store: WhkProjectStore,
  apiPrefix: string,
  input: CreateRoundInput,
  pdfOptions?: { pythonBin?: string; renderPdfScriptPath?: string },
): Promise<CreateRoundExecutionResult> {
  const { projectId } = input;
  const dag = await store.readDag(projectId);
  if (!Array.isArray(input.exercises) || input.exercises.length === 0) {
    throw new Error('创建习题轮次时 exercises 必须是非空数组。');
  }
  const nodeIds = new Set(dag.nodes.map((n) => n.id));
  for (const ex of input.exercises) {
    if (!Array.isArray(ex.nodeIds) || ex.nodeIds.length === 0) {
      throw new Error(`题目 ${ex.exerciseId} 缺少 nodeIds。`);
    }
    for (const nodeId of ex.nodeIds) {
      if (!nodeIds.has(nodeId)) {
        throw new Error(`题目 ${ex.exerciseId} 引用了未知节点 nodeId: ${nodeId}`);
      }
    }
  }

  const existingRounds = await store.listRounds(projectId);
  const roundId =
    input.roundId?.trim() ||
    `round_${String(existingRounds.length + 1).padStart(3, '0')}`;

  const targetNodeIds =
    input.targetNodeIds && input.targetNodeIds.length > 0
      ? input.targetNodeIds
      : Array.from(new Set(input.exercises.flatMap((ex) => ex.nodeIds)));

  const round: PracticeRound = {
    roundId,
    projectId,
    createdAt: input.createdAt || new Date().toISOString(),
    targetNodeIds,
    ...(input.paperMeta ? { paperMeta: { ...input.paperMeta } } : {}),
    exercises: input.exercises,
  };

  const roundPath = await store.saveRound(projectId, round);
  let questionsPdfPath: string | undefined;
  let solutionsPdfPath: string | undefined;
  let questionsPdfUrl: string | undefined;
  let solutionsPdfUrl: string | undefined;
  let pdfEngine: string | undefined;

  if (input.renderPdfs !== false) {
    const pyBin = pdfOptions?.pythonBin || 'python';
    const scriptPath = pdfOptions?.renderPdfScriptPath || DEFAULT_RENDER_PDF_SCRIPT_PATH;
    const qOut = store.getRoundPdfPath(projectId, roundId, 'questions');
    const sOut = store.getRoundPdfPath(projectId, roundId, 'solutions');
    const { stdout } = await execFileAsync(
      pyBin,
      [
        scriptPath,
        roundPath,
        '--dag',
        store.getDagPath(projectId),
        '--questions-out',
        qOut,
        '--solutions-out',
        sOut,
      ],
      { maxBuffer: 10 * 1024 * 1024, encoding: 'utf8' },
    );
    const pdfMeta = JSON.parse(stdout) as {
      ok?: boolean;
      engine?: string;
      questionsPdf?: string;
      solutionsPdf?: string;
      totalScore?: number;
      suggestedMinutes?: number;
    };
    questionsPdfPath = pdfMeta.questionsPdf || qOut;
    solutionsPdfPath = pdfMeta.solutionsPdf || sOut;
    pdfEngine = pdfMeta.engine;
    const prefix = apiPrefix.replace(/\/+$/, '');
    questionsPdfUrl = `${prefix}/projects/${encodeURIComponent(projectId)}/rounds/${encodeURIComponent(roundId)}/questions.pdf`;
    solutionsPdfUrl = `${prefix}/projects/${encodeURIComponent(projectId)}/rounds/${encodeURIComponent(roundId)}/solutions.pdf`;

    round.paperMeta = {
      ...(round.paperMeta ?? {}),
      totalScore: pdfMeta.totalScore,
      suggestedMinutes: pdfMeta.suggestedMinutes,
      questionsPdfPath,
      solutionsPdfPath,
    };
    await store.saveRound(projectId, round);
  }

  return {
    projectId,
    roundId,
    roundPath,
    round,
    viewUrl: buildViewUrl(apiPrefix, projectId),
    questionsPdfPath,
    solutionsPdfPath,
    questionsPdfUrl,
    solutionsPdfUrl,
    pdfEngine,
  };
}

export async function executeSubmitRound(
  store: WhkProjectStore,
  apiPrefix: string,
  defaultMaxNodes: number,
  input: SubmitRoundInput,
): Promise<SubmitRoundExecutionResult> {
  const { projectId } = input;
  const dag = await store.readDag(projectId);

  const existingRounds = await store.listRounds(projectId);
  const roundId =
    input.roundId?.trim() ||
    `round_${String(existingRounds.length + 1).padStart(3, '0')}`;

  let baseRound: PracticeRound | null = null;
  try {
    baseRound = await store.readRound(projectId, roundId);
  } catch {
    baseRound = null;
  }

  if (baseRound?.submission) {
    throw new Error(`轮次 ${roundId} 已提交，禁止重复提交；请先创建新轮次。`);
  }

  const exercises =
    input.exercises && input.exercises.length > 0
      ? input.exercises
      : baseRound?.exercises ?? [];

  if (exercises.length === 0) {
    throw new Error(
      `轮次 ${roundId} 缺少 exercises，请传入本轮习题或先保存对应轮次记录。`,
    );
  }

  const targetNodeIds =
    input.targetNodeIds && input.targetNodeIds.length > 0
      ? input.targetNodeIds
      : baseRound?.targetNodeIds && baseRound.targetNodeIds.length > 0
        ? baseRound.targetNodeIds
        : Array.from(new Set(exercises.flatMap((ex) => ex.nodeIds)));

  const normalizedSubmission: RoundSubmission = {
    ...input.submission,
    submittedAt: input.submission.submittedAt || new Date().toISOString(),
  };

  const round: PracticeRound = {
    roundId,
    projectId,
    createdAt: input.createdAt || baseRound?.createdAt || new Date().toISOString(),
    targetNodeIds,
    exercises,
    submission: normalizedSubmission,
  };

  const applied = applyRoundSubmission(dag, round);
  const roundPath = await store.saveRound(projectId, round);
  const dagPath = await store.writeDag(projectId, applied.dag);
  const html = renderDagHtml(applied.dag, { maxNextNodes: defaultMaxNodes });
  const htmlPath = await store.writeDagHtml(projectId, html);

  return {
    projectId,
    roundId,
    roundPath,
    dagPath,
    htmlPath,
    viewUrl: buildViewUrl(apiPrefix, projectId),
    nodeDeltas: applied.nodeDeltas,
    diagnosticNotes: applied.diagnosticNotes,
    prerequisiteReviewFlags: applied.prerequisiteReviewFlags,
    allGreen: applied.allGreen,
    progress: applied.progress,
    dag: applied.dag,
  };
}

const DEFAULT_TOOL_OUTPUT = {
  schema: { type: 'string' },
  render: (_args: Record<string, unknown>, value: unknown) => [
    {
      type: 'text' as const,
      text: typeof value === 'string' ? value : JSON.stringify(value, null, 2),
    },
  ],
};

export function createWhkTools(
  options: RegisterWhkToolsOptions,
): DshToolDefinition<any, any>[] {
  const {
    store,
    defaultMaxNodes,
    pythonBin,
    apiPrefix,
    extractScriptPath = DEFAULT_EXTRACT_SCRIPT_PATH,
    hasClientPanel = false,
  } = options;

  const preprocessTool = defineTool<PreprocessMaterialsInput>({
    name: 'whk_preprocess_materials',
    description:
      '预处理文化课学习材料（优先 PDF、次选 PPT/PPTX，兼容 DOCX/MD/TXT/图片），返回结构化文本切片与可直接写入 dag.json 的 materials 列表。',
    parameters: {
      type: 'object',
      required: ['inputPaths'],
      properties: {
        inputPaths: {
          type: 'array',
          description: '待解析的一个或多个文件/目录路径。',
          items: { type: 'string' },
        },
        projectId: {
          type: 'string',
          description: '可选项目 ID；传入后会将解析结果持久化为 materials_extracted.json。',
        },
        maxChars: {
          type: 'number',
          description: '单个切片最大字符数，默认 4000。',
          minimum: 500,
        },
        noRecursive: {
          type: 'boolean',
          description: '传入目录时是否禁止递归扫描子目录。',
        },
      },
    },
    output: DEFAULT_TOOL_OUTPUT,
    async execute(input) {
      if (!Array.isArray(input.inputPaths) || input.inputPaths.length === 0) {
        throw new Error('inputPaths 必须为非空路径数组。');
      }
      const args = [extractScriptPath, ...input.inputPaths];
      if (typeof input.maxChars === 'number' && Number.isFinite(input.maxChars)) {
        args.push('--max-chars', String(Math.max(500, Math.floor(input.maxChars))));
      }
      if (input.noRecursive) {
        args.push('--no-recursive');
      }

      const { stdout } = await execFileAsync(pythonBin, args, {
        maxBuffer: 32 * 1024 * 1024,
        env: {
          ...process.env,
          PYTHONIOENCODING: 'utf-8',
        },
      });

      const parsed = JSON.parse(stdout) as Record<string, unknown>;
      let savedPath: string | undefined;
      if (input.projectId) {
        savedPath = await store.writeExtractedMaterials(input.projectId, parsed);
      }

      return {
        ...parsed,
        ...(savedPath ? { savedPath } : {}),
      };
    },
  });

  const saveDagTool = defineTool<SaveDagInput>({
    name: 'whk_save_dag',
    description:
      '校验并保存文化课知识点/做题方法 DAG（自动检查有向环与字段完整性），并生成最新离线交互式 dag.html 可视化。',
    parameters: {
      type: 'object',
      required: ['dag'],
      properties: {
        projectId: {
          type: 'string',
          description: '项目 ID（省略时默认取 dag.projectId）。',
        },
        dag: {
          type: 'object',
          description: '符合 schema/dag.schema.json 的完整 DAG 对象。',
        },
      },
    },
    output: DEFAULT_TOOL_OUTPUT,
    async execute(input) {
      if (!input.dag || typeof input.dag !== 'object') {
        throw new Error('缺少有效的 dag 对象。');
      }
      const projectId = input.projectId?.trim() || input.dag.projectId;
      if (!projectId) {
        throw new Error('缺少 projectId（可在参数或 dag.projectId 中提供）。');
      }

      const normalizedDag: WhkDag = {
        ...input.dag,
        projectId,
        updatedAt: new Date().toISOString(),
      };

      const validation = validateDag(normalizedDag);
      if (!validation.valid) {
        return {
          saved: false,
          projectId,
          validation,
        };
      }

      const dagPath = await store.writeDag(projectId, normalizedDag);
      const html = renderDagHtml(normalizedDag, {
        maxNextNodes: defaultMaxNodes,
      });
      const htmlPath = await store.writeDagHtml(projectId, html);
      const progress = getProgressSummary(normalizedDag);

      return {
        saved: true,
        projectId,
        dagPath,
        htmlPath,
        viewUrl: buildViewUrl(apiPrefix, projectId),
        validation,
        progress,
        ...(hasClientPanel
          ? {
              uiAction: {
                type: 'open_panel',
                tabId: 'whk-dag-studio',
                params: { projectId },
                hint: '可在右侧「WHK 刷题诊断」独立工作台查看可视化图谱并提交做题反馈。',
              },
            }
          : {}),
      };
    },
  });

  const getDagStatusTool = defineTool<GetDagStatusInput>({
    name: 'whk_get_dag_status',
    description:
      '查询指定文化课项目的 DAG 整体掌握度进度统计、全绿状态与分层完成度。',
    parameters: {
      type: 'object',
      required: ['projectId'],
      properties: {
        projectId: {
          type: 'string',
          description: '项目 ID。',
        },
      },
    },
    output: DEFAULT_TOOL_OUTPUT,
    async execute(input) {
      const dag = await store.readDag(input.projectId);
      const progress = getProgressSummary(dag);
      const rounds = await store.listRounds(input.projectId);

      return {
        projectId: input.projectId,
        title: dag.title,
        subject: dag.subject,
        updatedAt: dag.updatedAt,
        roundCount: rounds.length,
        allGreen: progress.allGreen,
        progress,
        viewUrl: buildViewUrl(apiPrefix, input.projectId),
      };
    },
  });

  const topoNextTool = defineTool<TopoNextInput>({
    name: 'whk_topo_next',
    description:
      '按拓扑序选出下一轮最应练习的前沿知识点/方法节点，返回入选理由、前置解阻关系、建议题量与难度区间。',
    parameters: {
      type: 'object',
      required: ['projectId'],
      properties: {
        projectId: {
          type: 'string',
          description: '项目 ID。',
        },
        maxNodes: {
          type: 'number',
          description: '最多返回的前沿节点数量，默认读取插件配置 defaultMaxNodes。',
          minimum: 1,
          maximum: 10,
        },
      },
    },
    output: DEFAULT_TOOL_OUTPUT,
    async execute(input) {
      const dag = await store.readDag(input.projectId);
      const maxNodes =
        typeof input.maxNodes === 'number' && input.maxNodes > 0
          ? Math.floor(input.maxNodes)
          : defaultMaxNodes;
      const recommendation = selectNextNodes(dag, { maxNodes });

      return {
        projectId: input.projectId,
        ...recommendation,
      };
    },
  });

  const createRoundTool = defineTool<CreateRoundInput>({
    name: 'whk_create_round',
    description:
      '保存一轮按拓扑序生成的待作答习题（含答案、分步解析与技巧），供独立工作台展示并等待学生提交做题结果与心得。',
    parameters: {
      type: 'object',
      required: ['projectId', 'exercises'],
      properties: {
        projectId: { type: 'string', description: '项目 ID。' },
        roundId: { type: 'string', description: '可选轮次 ID，省略时自动递增生成。' },
        createdAt: { type: 'string', description: '可选轮次创建 ISO 时间戳。' },
        targetNodeIds: {
          type: 'array',
          items: { type: 'string' },
          description: '本轮目标节点 ID 列表。',
        },
        exercises: {
          type: 'array',
          description: '本轮待作答习题列表（含答案、解析与技巧）。',
          items: { type: 'object' },
        },
      },
    },
    output: DEFAULT_TOOL_OUTPUT,
    async execute(input) {
      const created = await executeCreateRound(store, apiPrefix, input, {
        pythonBin,
        renderPdfScriptPath: options.renderPdfScriptPath,
      });
      return {
        projectId: created.projectId,
        roundId: created.roundId,
        roundPath: created.roundPath,
        viewUrl: created.viewUrl,
        exerciseCount: created.round.exercises.length,
        targetNodeIds: created.round.targetNodeIds,
        questionsPdfPath: created.questionsPdfPath,
        solutionsPdfPath: created.solutionsPdfPath,
        questionsPdfUrl: created.questionsPdfUrl,
        solutionsPdfUrl: created.solutionsPdfUrl,
        pdfEngine: created.pdfEngine,
      };
    },
  });

  const submitRoundTool = defineTool<SubmitRoundInput>({
    name: 'whk_submit_round',
    description:
      '提交一轮习题与学生做题结果及可选心得，拟合更新各节点四态掌握度，持久化轮次与 DAG 并重绘可视化 HTML，返回逐节点变化、诊断要点与是否全绿。',
    parameters: {
      type: 'object',
      required: ['projectId', 'submission'],
      properties: {
        projectId: { type: 'string', description: '项目 ID。' },
        roundId: { type: 'string', description: '轮次 ID，省略时自动递增生成。' },
        createdAt: { type: 'string', description: '轮次创建 ISO 时间戳。' },
        targetNodeIds: {
          type: 'array',
          items: { type: 'string' },
          description: '本轮目标节点 ID 列表。',
        },
        exercises: {
          type: 'array',
          description: '本轮习题列表（含答案、解析与技巧）。',
          items: { type: 'object' },
        },
        submission: {
          type: 'object',
          description: '学生作答结果 results 与可选自评心得 reflection。',
        },
      },
    },
    output: DEFAULT_TOOL_OUTPUT,
    async execute(input) {
      const result = await executeSubmitRound(
        store,
        apiPrefix,
        defaultMaxNodes,
        input,
      );
      return {
        projectId: result.projectId,
        roundId: result.roundId,
        roundPath: result.roundPath,
        dagPath: result.dagPath,
        htmlPath: result.htmlPath,
        viewUrl: result.viewUrl,
        nodeDeltas: result.nodeDeltas,
        diagnosticNotes: result.diagnosticNotes,
        prerequisiteReviewFlags: result.prerequisiteReviewFlags,
        allGreen: result.allGreen,
        progress: result.progress,
      };
    },
  });

  const renderDagTool = defineTool<RenderDagInput>({
    name: 'whk_render_dag',
    description:
      '基于当前项目 dag.json 重新渲染最新离线交互式 HTML 图谱，返回本地文件路径与独立工作台预览 URL。',
    parameters: {
      type: 'object',
      required: ['projectId'],
      properties: {
        projectId: { type: 'string', description: '项目 ID。' },
        title: { type: 'string', description: '可选自定义 HTML 标题。' },
        maxNextNodes: {
          type: 'number',
          description: '在图谱中标亮的前沿推荐节点数上限。',
        },
      },
    },
    output: DEFAULT_TOOL_OUTPUT,
    async execute(input) {
      const dag = await store.readDag(input.projectId);
      const generatedAt = new Date().toISOString();
      const html = renderDagHtml(dag, {
        title: input.title,
        maxNextNodes: input.maxNextNodes ?? defaultMaxNodes,
        generatedAt,
      });
      const htmlPath = await store.writeDagHtml(input.projectId, html);
      const progress = getProgressSummary(dag);

      return {
        projectId: input.projectId,
        htmlPath,
        viewUrl: buildViewUrl(apiPrefix, input.projectId),
        generatedAt,
        allGreen: progress.allGreen,
        progress,
      };
    },
  });

  return [
    preprocessTool,
    saveDagTool,
    getDagStatusTool,
    topoNextTool,
    createRoundTool,
    submitRoundTool,
    renderDagTool,
  ];
}

export function registerWhkTools(
  ctx: DshContext,
  options: RegisterWhkToolsOptions,
): Disposable {
  const disposables: Disposable[] = [];
  if (!ctx.tools) {
    return () => {};
  }

  const tools = createWhkTools(options);
  for (const tool of tools) {
    const dispose = ctx.tools.register(tool);
    trackDisposable(ctx, disposables, dispose);
  }

  return () => {
    while (disposables.length > 0) {
      const fn = disposables.pop();
      fn?.();
    }
  };
}
