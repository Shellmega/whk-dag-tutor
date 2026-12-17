import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  getProgressSummary,
  renderDagHtml,
  selectNextNodes,
} from '../../core/src/index.ts';
import type { Exercise, RoundSubmission } from '../../core/src/index.ts';
import { renderWhkDagPanelHtml } from './client/WhkDagPanel.ts';
import { trackDisposable } from './cordis-types.ts';
import type {
  Disposable,
  DshConsoleService,
  DshContext,
  DshHttpRequest,
  DshHttpResponse,
  DshSessionControllerService,
  DshWebServerService,
} from './cordis-types.ts';
import {
  createEmptyProgressSummary,
  type CreateProjectInput,
  type WhkProjectStore,
} from './store.ts';
import {
  executeCreateRound,
  executeSubmitRound,
  type CreateRoundInput,
} from './tools.ts';

export interface RegisterWhkServerOptions {
  store: WhkProjectStore;
  apiPrefix: string;
  mountPrefix?: string;
  panelTitle?: string;
  defaultMaxNodes: number;
  pythonBin?: string;
  getSessionController?: () => DshSessionControllerService | undefined;
}

interface SendToAgentPayload {
  sessionId?: unknown;
  message?: unknown;
  mode?: unknown;
}

interface SubmitApiPayload {
  roundId?: string;
  createdAt?: string;
  targetNodeIds?: string[];
  exercises?: Exercise[];
  submission?: RoundSubmission;
  results?: RoundSubmission['results'];
  reflection?: RoundSubmission['reflection'];
  submittedAt?: string;
}

function jsonResponse(status: number, body: unknown): DshHttpResponse {
  return {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
    },
    body,
  };
}

function htmlResponse(status: number, html: string): DshHttpResponse {
  return {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
    },
    body: html,
  };
}

function errorToResponse(error: unknown): DshHttpResponse {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('未找到项目') || message.includes('未找到')) {
    return jsonResponse(404, { error: message });
  }
  if (
    message.includes('已提交') ||
    message.includes('重复提交') ||
    message.includes('已存在')
  ) {
    return jsonResponse(409, { error: message });
  }
  if (
    message.includes('非法字符') ||
    message.includes('越界') ||
    message.includes('不能为空') ||
    message.includes('缺少') ||
    message.includes('无效的') ||
    message.includes('未知节点') ||
    message.includes('非空数组') ||
    message.includes('请求体过大')
  ) {
    return jsonResponse(400, { error: message });
  }
  return jsonResponse(500, { error: message });
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const preParsed = (req as IncomingMessage & { body?: unknown }).body;
  if (preParsed !== undefined && !req.readable) {
    return preParsed;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const maxBytes = 10 * 1024 * 1024;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new Error('请求体过大（超过 10MB 限制）。');
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) {
    return preParsed ?? {};
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('无效的 JSON 请求体。');
  }
}

function sendNodeResponse(res: ServerResponse, response: DshHttpResponse): void {
  const headers: Record<string, string> = { ...(response.headers ?? {}) };

  if (Buffer.isBuffer(response.body)) {
    headers['content-length'] = String(response.body.length);
    res.writeHead(response.status, headers);
    res.end(response.body);
    return;
  }

  if (typeof response.body === 'string') {
    const buf = Buffer.from(response.body, 'utf8');
    headers['content-length'] = String(buf.length);
    res.writeHead(response.status, headers);
    res.end(buf);
    return;
  }

  const jsonText = JSON.stringify(response.body ?? null);
  const buf = Buffer.from(jsonText, 'utf8');
  if (!headers['content-type']) {
    headers['content-type'] = 'application/json; charset=utf-8';
  }
  headers['content-length'] = String(buf.length);
  res.writeHead(response.status, headers);
  res.end(buf);
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    throw new Error(`无效的 URL 路径参数：${segment}`);
  }
}

function safeGetProp<T>(obj: unknown, key: string): T | undefined {
  if (!obj || typeof obj !== 'object') return undefined;
  try {
    return (obj as Record<string, unknown>)[key] as T | undefined;
  } catch {
    return undefined;
  }
}

function safeLogInfo(ctx: DshContext, message: string): void {
  try {
    const loggerProp = safeGetProp<unknown>(ctx, 'logger');
    if (typeof loggerProp === 'function') {
      const logger = (loggerProp as (name: string) => { info?: (...args: unknown[]) => void })('whk-dag');
      logger?.info?.(message);
    } else if (
      loggerProp &&
      typeof loggerProp === 'object' &&
      typeof (loggerProp as { info?: unknown }).info === 'function'
    ) {
      (loggerProp as { info: (...args: unknown[]) => void }).info(message);
    }
  } catch {
    // Ignore logger errors in strict Cordis contexts.
  }
}

export function registerWhkServerRoutes(
  ctx: DshContext,
  options: RegisterWhkServerOptions,
): Disposable {
  const isCordisRuntime = typeof ctx.inject === 'function';
  const webServer =
    safeGetProp<DshWebServerService>(ctx, 'webServer') ??
    (isCordisRuntime ? undefined : safeGetProp<DshWebServerService>(ctx, 'http'));
  const disposables: Disposable[] = [];
  if (!webServer) {
    return () => {};
  }

  const prefix = options.apiPrefix.replace(/\/+$/, '');
  const mountPrefix =
    (options.mountPrefix || '/whk-dag').replace(/\/+$/, '') || '/whk-dag';
  const mountedApiPrefix = `${mountPrefix}/api`;
  const panelTitle = options.panelTitle || 'WHK 知识图谱与刷题诊断台';
  const { store, defaultMaxNodes } = options;

  async function handleListProjects(): Promise<DshHttpResponse> {
    try {
      const projects = await store.listProjects();
      return jsonResponse(200, {
        projects,
        total: projects.length,
        dataDir: store.dataDir,
      });
    } catch (err) {
      return errorToResponse(err);
    }
  }

  async function handleCreateProject(body: unknown): Promise<DshHttpResponse> {
    try {
      const payload = (body ?? {}) as Record<string, unknown>;
      const input: CreateProjectInput = {
        projectId: typeof payload.projectId === 'string' ? payload.projectId : undefined,
        title: typeof payload.title === 'string' ? payload.title : '',
        subject: typeof payload.subject === 'string' ? payload.subject : '',
        materialPaths: Array.isArray(payload.materialPaths)
          ? payload.materialPaths.filter((p): p is string => typeof p === 'string')
          : undefined,
        notes: typeof payload.notes === 'string' ? payload.notes : undefined,
        sessionId: typeof payload.sessionId === 'string' ? payload.sessionId : undefined,
      };
      const created = await store.createProject(input);
      const projectDir = store.getProjectDir(created.projectId);
      return jsonResponse(201, {
        ok: true,
        ...created,
        projectDir,
        project: created,
      });
    } catch (err) {
      return errorToResponse(err);
    }
  }

  async function handleDeleteProject(projectId: string): Promise<DshHttpResponse> {
    try {
      await store.deleteProject(projectId);
      return jsonResponse(200, {
        ok: true,
        deleted: projectId,
      });
    } catch (err) {
      return errorToResponse(err);
    }
  }

  async function handleGetProjectDag(
    projectId: string,
    query: Record<string, string>,
  ): Promise<DshHttpResponse> {
    try {
      const projectDir = store.getProjectDir(projectId);
      let dag;
      try {
        dag = await store.readDag(projectId);
      } catch (readErr) {
        const taskMeta = await store.readTaskMeta(projectId).catch(() => null);
        if (taskMeta) {
          return jsonResponse(200, {
            projectId,
            status: 'initializing',
            hasDag: false,
            taskMeta,
            projectDir,
            dag: null,
            progress: createEmptyProgressSummary(),
            nextNodes: null,
            rounds: [],
            latestRound: null,
          });
        }
        throw readErr;
      }

      const maxNodesRaw = Number(query?.maxNodes);
      const maxNodes =
        Number.isFinite(maxNodesRaw) && maxNodesRaw > 0
          ? Math.floor(maxNodesRaw)
          : defaultMaxNodes;
      const progress = getProgressSummary(dag);
      const nextNodes = selectNextNodes(dag, { maxNodes });
      const rounds = await store.listRounds(projectId);
      const taskMeta = await store.readTaskMeta(projectId).catch(() => null);
      const status =
        progress.allGreen && progress.total > 0 ? 'all_green' : 'in_progress';

      return jsonResponse(200, {
        projectId,
        status,
        hasDag: true,
        taskMeta,
        projectDir,
        dag,
        progress,
        nextNodes,
        rounds,
        latestRound: rounds.length > 0 ? rounds[rounds.length - 1] : null,
      });
    } catch (err) {
      return errorToResponse(err);
    }
  }

  async function handleGetProjectView(
    projectId: string,
  ): Promise<DshHttpResponse> {
    try {
      const dag = await store.readDag(projectId);
      const html = renderDagHtml(dag, {
        maxNextNodes: defaultMaxNodes,
      });
      await store.writeDagHtml(projectId, html);
      return htmlResponse(200, html);
    } catch (err) {
      return errorToResponse(err);
    }
  }

  async function handleCreateRound(
    projectId: string,
    body: unknown,
    effectiveApiPrefix: string,
  ): Promise<DshHttpResponse> {
    try {
      const payload = (body ?? {}) as Omit<CreateRoundInput, 'projectId'>;
      const created = await executeCreateRound(
        store,
        effectiveApiPrefix,
        {
          projectId,
          roundId: payload.roundId,
          createdAt: payload.createdAt,
          targetNodeIds: payload.targetNodeIds,
          paperMeta: payload.paperMeta,
          exercises: payload.exercises,
          renderPdfs: payload.renderPdfs,
        },
        { pythonBin: options.pythonBin },
      );
      return jsonResponse(200, {
        ok: true,
        projectId: created.projectId,
        roundId: created.roundId,
        viewUrl: created.viewUrl,
        questionsPdfPath: created.questionsPdfPath,
        solutionsPdfPath: created.solutionsPdfPath,
        questionsPdfUrl: created.questionsPdfUrl,
        solutionsPdfUrl: created.solutionsPdfUrl,
        round: created.round,
      });
    } catch (err) {
      return errorToResponse(err);
    }
  }

  async function handleGetRoundPdf(
    projectId: string,
    roundId: string,
    kind: 'questions' | 'solutions',
  ): Promise<DshHttpResponse> {
    try {
      const pdfPath = store.getRoundPdfPath(projectId, roundId, kind);
      let data: Buffer;
      try {
        data = await readFile(pdfPath);
      } catch {
        return jsonResponse(404, {
          error: `未找到 ${roundId}_${kind}.pdf。`,
        });
      }
      return {
        status: 200,
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': `inline; filename="${roundId}_${kind}.pdf"`,
        },
        body: data,
      };
    } catch (err) {
      return errorToResponse(err);
    }
  }

  async function handleSubmitRound(
    projectId: string,
    body: unknown,
    effectiveApiPrefix: string,
  ): Promise<DshHttpResponse> {
    try {
      const payload = (body ?? {}) as SubmitApiPayload;

      const submission: RoundSubmission | undefined =
        payload.submission ??
        (Array.isArray(payload.results)
          ? {
              submittedAt: payload.submittedAt || new Date().toISOString(),
              results: payload.results,
              reflection: payload.reflection,
            }
          : undefined);

      if (!submission || !Array.isArray(submission.results)) {
        return jsonResponse(400, {
          error: '缺少有效的 submission.results（学生做题结果列表）。',
        });
      }

      const result = await executeSubmitRound(
        store,
        effectiveApiPrefix,
        defaultMaxNodes,
        {
          projectId,
          roundId: payload.roundId,
          createdAt: payload.createdAt,
          targetNodeIds: payload.targetNodeIds,
          exercises: payload.exercises,
          submission,
        },
      );

      if (!isCordisRuntime) {
        const consoleSvc = safeGetProp<DshConsoleService>(ctx, 'console');
        if (consoleSvc?.broadcast) {
          consoleSvc.broadcast('whk-dag:updated', {
            projectId,
            roundId: result.roundId,
            allGreen: result.allGreen,
            progress: result.progress,
          });
        }
      }

      return jsonResponse(200, {
        ok: true,
        projectId: result.projectId,
        roundId: result.roundId,
        viewUrl: result.viewUrl,
        allGreen: result.allGreen,
        progress: result.progress,
        nodeDeltas: result.nodeDeltas,
        diagnosticNotes: result.diagnosticNotes,
        prerequisiteReviewFlags: result.prerequisiteReviewFlags,
        dag: result.dag,
      });
    } catch (err) {
      return errorToResponse(err);
    }
  }

  async function handleSendToAgent(body: unknown): Promise<DshHttpResponse> {
    try {
      const payload = (body ?? {}) as SendToAgentPayload;
      const sessionId =
        typeof payload.sessionId === 'string' ? payload.sessionId.trim() : '';
      const message =
        typeof payload.message === 'string' ? payload.message.trim() : '';

      if (!sessionId) {
        return jsonResponse(400, { error: 'sessionId 不能为空。' });
      }
      if (!message) {
        return jsonResponse(400, { error: 'message 不能为空。' });
      }

      const sessionController = options.getSessionController?.();
      if (!sessionController || typeof sessionController.prompt !== 'function') {
        return jsonResponse(503, {
          error: '当前宿主未提供 sessionController，无法直接投递消息。',
        });
      }

      const requestId = `whk-${randomUUID()}`;
      const mode = payload.mode === 'steer' ? 'steer' : 'queue';
      await sessionController.prompt(
        {
          requestId,
          sessionId,
          mode,
          content: [{ type: 'text', text: message }],
        },
        AbortSignal.timeout(30000),
      );
      return jsonResponse(200, {
        ok: true,
        accepted: true,
        sessionId,
        requestId,
        mode,
      });
    } catch (err) {
      return errorToResponse(err);
    }
  }

  // Mode A: Real DeepSeek Harness webServer.register({ kind, path, handler })
  if (typeof webServer.register === 'function') {
    const handleApiRequest = async (
      req: IncomingMessage,
      res: ServerResponse,
    ): Promise<void> => {
      try {
        const method = (req.method || 'GET').toUpperCase();
        const parsed = new URL(req.url || '/', 'http://localhost');
        let subPath = parsed.pathname;
        if (subPath === mountedApiPrefix || subPath === `${mountedApiPrefix}/`) {
          subPath = '/';
        } else if (subPath.startsWith(`${mountedApiPrefix}/`)) {
          subPath = subPath.slice(mountedApiPrefix.length);
        } else if (subPath === '/api' || subPath === '/api/') {
          subPath = '/';
        } else if (subPath.startsWith('/api/')) {
          subPath = subPath.slice('/api'.length);
        }
        const query = Object.fromEntries(parsed.searchParams.entries());
        const segments = subPath.split('/').filter(Boolean);

        // 1. GET / POST /projects
        if (segments.length === 1 && segments[0] === 'projects') {
          if (method === 'GET') {
            sendNodeResponse(res, await handleListProjects());
            return;
          }
          if (method === 'POST') {
            const body = await readJsonBody(req);
            sendNodeResponse(res, await handleCreateProject(body));
            return;
          }
          sendNodeResponse(res, jsonResponse(405, { error: 'Method Not Allowed' }));
          return;
        }

        // 1a. DELETE /projects/:id
        if (segments.length === 2 && segments[0] === 'projects') {
          if (method === 'DELETE') {
            const projectId = decodeSegment(segments[1]);
            sendNodeResponse(res, await handleDeleteProject(projectId));
            return;
          }
          sendNodeResponse(res, jsonResponse(405, { error: 'Method Not Allowed' }));
          return;
        }

        // 1b. POST /send-to-agent
        if (segments.length === 1 && segments[0] === 'send-to-agent') {
          if (method !== 'POST') {
            sendNodeResponse(res, jsonResponse(405, { error: 'Method Not Allowed' }));
            return;
          }
          const body = await readJsonBody(req);
          sendNodeResponse(res, await handleSendToAgent(body));
          return;
        }

        // 2-5. /projects/:id/(dag|view|rounds|submit)
        if (segments.length === 3 && segments[0] === 'projects') {
          const projectId = decodeSegment(segments[1]);
          const action = segments[2];

          if (action === 'dag') {
            if (method !== 'GET') {
              sendNodeResponse(res, jsonResponse(405, { error: 'Method Not Allowed' }));
              return;
            }
            sendNodeResponse(res, await handleGetProjectDag(projectId, query));
            return;
          }

          if (action === 'view') {
            if (method !== 'GET') {
              sendNodeResponse(res, jsonResponse(405, { error: 'Method Not Allowed' }));
              return;
            }
            sendNodeResponse(res, await handleGetProjectView(projectId));
            return;
          }

          if (action === 'rounds') {
            if (method !== 'POST') {
              sendNodeResponse(res, jsonResponse(405, { error: 'Method Not Allowed' }));
              return;
            }
            const body = await readJsonBody(req);
            sendNodeResponse(
              res,
              await handleCreateRound(projectId, body, mountedApiPrefix),
            );
            return;
          }

          if (action === 'submit') {
            if (method !== 'POST') {
              sendNodeResponse(res, jsonResponse(405, { error: 'Method Not Allowed' }));
              return;
            }
            const body = await readJsonBody(req);
            sendNodeResponse(
              res,
              await handleSubmitRound(projectId, body, mountedApiPrefix),
            );
            return;
          }
        }

        // 6-7. GET /projects/:id/rounds/:roundId/(questions.pdf|solutions.pdf)
        if (
          segments.length === 5 &&
          segments[0] === 'projects' &&
          segments[2] === 'rounds' &&
          (segments[4] === 'questions.pdf' || segments[4] === 'solutions.pdf')
        ) {
          if (method !== 'GET') {
            sendNodeResponse(res, jsonResponse(405, { error: 'Method Not Allowed' }));
            return;
          }
          const projectId = decodeSegment(segments[1]);
          const roundId = decodeSegment(segments[3]);
          const kind = segments[4] === 'questions.pdf' ? 'questions' : 'solutions';
          sendNodeResponse(res, await handleGetRoundPdf(projectId, roundId, kind));
          return;
        }

        sendNodeResponse(res, jsonResponse(404, { error: 'Route not found' }));
      } catch (err) {
        sendNodeResponse(res, errorToResponse(err));
      }
    };

    // 1. GET <mountPrefix> -> 302 redirect to <mountPrefix>/
    trackDisposable(
      ctx,
      disposables,
      webServer.register({
        kind: 'exact',
        path: mountPrefix,
        handler(req: IncomingMessage, res: ServerResponse) {
          const method = (req.method || 'GET').toUpperCase();
          if (method !== 'GET' && method !== 'HEAD') {
            sendNodeResponse(res, jsonResponse(405, { error: 'Method Not Allowed' }));
            return;
          }
          const parsed = new URL(req.url || mountPrefix, 'http://localhost');
          const location = `${mountPrefix}/${parsed.search}`;
          res.writeHead(302, { location });
          res.end();
        },
      }),
    );

    // 2. <mountPrefix>/api -> 7 JSON / HTML / PDF API endpoints (supports full or stripped req.url)
    trackDisposable(
      ctx,
      disposables,
      webServer.register({
        kind: 'prefix',
        path: mountedApiPrefix,
        handler: handleApiRequest,
      }),
    );

    // 3. <mountPrefix> prefix -> standalone WHK DAG workbench HTML
    trackDisposable(
      ctx,
      disposables,
      webServer.register({
        kind: 'prefix',
        path: mountPrefix,
        async handler(req: IncomingMessage, res: ServerResponse) {
          const parsed = new URL(req.url || '/', 'http://localhost');
          const pathname = parsed.pathname;

          if (
            pathname === mountedApiPrefix ||
            pathname.startsWith(`${mountedApiPrefix}/`)
          ) {
            await handleApiRequest(req, res);
            return;
          }

          if (
            pathname === '/' ||
            pathname === '' ||
            pathname === mountPrefix ||
            pathname === `${mountPrefix}/`
          ) {
            const method = (req.method || 'GET').toUpperCase();
            if (method !== 'GET' && method !== 'HEAD') {
              sendNodeResponse(res, jsonResponse(405, { error: 'Method Not Allowed' }));
              return;
            }
            const initialProjectId = parsed.searchParams.get('projectId') || undefined;
            const html = renderWhkDagPanelHtml({
              title: panelTitle,
              apiPrefix: mountedApiPrefix,
              initialProjectId,
            });
            sendNodeResponse(res, htmlResponse(200, html));
            return;
          }

          sendNodeResponse(res, jsonResponse(404, { error: 'Route not found' }));
        },
      }),
    );

    safeLogInfo(ctx, `[whk-dag] webServer routes mounted at ${mountPrefix} (api: ${mountedApiPrefix})`);
  }

  // Mode B: Legacy webServer.route(method, path, handler)
  if (typeof webServer.route === 'function') {
    // 1. GET / POST /api/plugins/whk-dag/projects
    trackDisposable(
      ctx,
      disposables,
      webServer.route('GET', `${prefix}/projects`, () => handleListProjects()),
    );
    trackDisposable(
      ctx,
      disposables,
      webServer.route('POST', `${prefix}/projects`, (req: DshHttpRequest) =>
        handleCreateProject(req.body),
      ),
    );

    // 1b. DELETE /api/plugins/whk-dag/projects/:id
    trackDisposable(
      ctx,
      disposables,
      webServer.route('DELETE', `${prefix}/projects/:id`, (req: DshHttpRequest) =>
        handleDeleteProject(req.params.id),
      ),
    );

    // 2. GET /api/plugins/whk-dag/projects/:id/dag
    trackDisposable(
      ctx,
      disposables,
      webServer.route(
        'GET',
        `${prefix}/projects/:id/dag`,
        (req: DshHttpRequest) => handleGetProjectDag(req.params.id, req.query ?? {}),
      ),
    );

    // 3. GET /api/plugins/whk-dag/projects/:id/view
    trackDisposable(
      ctx,
      disposables,
      webServer.route(
        'GET',
        `${prefix}/projects/:id/view`,
        (req: DshHttpRequest) => handleGetProjectView(req.params.id),
      ),
    );

    // 4. POST /api/plugins/whk-dag/projects/:id/rounds
    trackDisposable(
      ctx,
      disposables,
      webServer.route(
        'POST',
        `${prefix}/projects/:id/rounds`,
        (req: DshHttpRequest) => handleCreateRound(req.params.id, req.body, prefix),
      ),
    );

    // 4b. GET /api/plugins/whk-dag/projects/:id/rounds/:roundId/questions.pdf & solutions.pdf
    for (const kind of ['questions', 'solutions'] as const) {
      trackDisposable(
        ctx,
        disposables,
        webServer.route(
          'GET',
          `${prefix}/projects/:id/rounds/:roundId/${kind}.pdf`,
          (req: DshHttpRequest) =>
            handleGetRoundPdf(req.params.id, req.params.roundId, kind),
        ),
      );
    }

    // 5. POST /api/plugins/whk-dag/projects/:id/submit
    trackDisposable(
      ctx,
      disposables,
      webServer.route(
        'POST',
        `${prefix}/projects/:id/submit`,
        (req: DshHttpRequest) => handleSubmitRound(req.params.id, req.body, prefix),
      ),
    );

    // 6. POST /api/plugins/whk-dag/send-to-agent
    trackDisposable(
      ctx,
      disposables,
      webServer.route('POST', `${prefix}/send-to-agent`, (req: DshHttpRequest) =>
        handleSendToAgent(req.body),
      ),
    );
  }

  return () => {
    while (disposables.length > 0) {
      const fn = disposables.pop();
      fn?.();
    }
  };
}
