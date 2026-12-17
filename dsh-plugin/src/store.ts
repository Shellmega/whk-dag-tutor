import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getProgressSummary } from '../../core/src/index.ts';
import type { PracticeRound, ProgressSummary, WhkDag } from '../../core/src/index.ts';

const SAFE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export type ProjectStatus = 'initializing' | 'in_progress' | 'all_green';

export interface TaskMeta {
  projectId: string;
  title: string;
  subject: string;
  materialPaths?: string[];
  sessionId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  projectId?: string;
  title: string;
  subject: string;
  materialPaths?: string[];
  notes?: string;
  sessionId?: string;
}

export interface StoredProjectSummary {
  projectId: string;
  title: string;
  subject: string;
  status: ProjectStatus;
  hasDag: boolean;
  materialPaths: string[];
  sessionId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  roundCount: number;
  hasHtml: boolean;
  progress: ProgressSummary;
}

export function createEmptyProgressSummary(): ProgressSummary {
  return {
    total: 0,
    green: 0,
    yellow: 0,
    red: 0,
    untested: 0,
    allGreen: false,
    greenRatio: 0,
    averageScore: 0,
    averageConfidence: 0,
    byLayer: [],
  };
}

function generateTaskProjectId(): string {
  const ts = Date.now().toString(36);
  const rand = randomBytes(3).toString('hex');
  return `task-${ts}-${rand}`;
}

function normalizeMaterialPaths(paths?: string[]): string[] {
  if (!Array.isArray(paths)) return [];
  const result: string[] = [];
  for (const item of paths) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (trimmed) result.push(trimmed);
  }
  return result;
}

export function assertSafeIdentifier(id: string, label: string): string {
  if (typeof id !== 'string' || id.trim() === '') {
    throw new Error(`${label} 不能为空。`);
  }
  const normalized = id.trim();
  if (
    !SAFE_ID_PATTERN.test(normalized) ||
    normalized.includes('..') ||
    normalized.includes('/') ||
    normalized.includes('\\')
  ) {
    throw new Error(
      `${label} 包含非法字符（仅允许字母、数字、点、下划线与连字符，且禁止目录穿越）：${id}`,
    );
  }
  return normalized;
}

function assertWithinRoot(rootDir: string, targetPath: string): string {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(targetPath);
  const relative = path.relative(resolvedRoot, resolvedTarget);
  if (
    relative === '' ||
    relative.startsWith('..') ||
    path.isAbsolute(relative)
  ) {
    throw new Error(`目标路径越界：${targetPath}`);
  }
  return resolvedTarget;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

export class WhkProjectStore {
  readonly dataDir: string;

  constructor(dataDir: string) {
    this.dataDir = path.resolve(dataDir);
  }

  getProjectDir(projectId: string): string {
    const safeId = assertSafeIdentifier(projectId, 'projectId');
    return assertWithinRoot(this.dataDir, path.join(this.dataDir, safeId));
  }

  getDagPath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'dag.json');
  }

  getTaskMetaPath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'task.meta.json');
  }

  getDagHtmlPath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'dag.html');
  }

  getMaterialsPath(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'materials_extracted.json');
  }

  getRoundsDir(projectId: string): string {
    return path.join(this.getProjectDir(projectId), 'rounds');
  }

  getRoundPath(projectId: string, roundId: string): string {
    const safeRoundId = assertSafeIdentifier(roundId, 'roundId');
    const roundsDir = this.getRoundsDir(projectId);
    return assertWithinRoot(roundsDir, path.join(roundsDir, `${safeRoundId}.json`));
  }

  getRoundPdfPath(
    projectId: string,
    roundId: string,
    kind: 'questions' | 'solutions',
  ): string {
    const safeRoundId = assertSafeIdentifier(roundId, 'roundId');
    const roundsDir = this.getRoundsDir(projectId);
    return assertWithinRoot(
      roundsDir,
      path.join(roundsDir, `${safeRoundId}_${kind}.pdf`),
    );
  }

  async ensureProjectDir(projectId: string): Promise<string> {
    const projectDir = this.getProjectDir(projectId);
    await mkdir(path.join(projectDir, 'rounds'), { recursive: true });
    return projectDir;
  }

  async hasProject(projectId: string): Promise<boolean> {
    return (
      (await fileExists(this.getDagPath(projectId))) ||
      (await fileExists(this.getTaskMetaPath(projectId)))
    );
  }

  async readTaskMeta(projectId: string): Promise<TaskMeta | null> {
    const metaPath = this.getTaskMetaPath(projectId);
    if (!(await fileExists(metaPath))) {
      return null;
    }
    const raw = await readFile(metaPath, 'utf8');
    return JSON.parse(raw) as TaskMeta;
  }

  async writeTaskMeta(projectId: string, meta: TaskMeta): Promise<string> {
    await this.ensureProjectDir(projectId);
    const metaPath = this.getTaskMetaPath(projectId);
    await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
    return metaPath;
  }

  async createProject(input: CreateProjectInput): Promise<StoredProjectSummary> {
    const subject = typeof input.subject === 'string' ? input.subject.trim() : '';
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    if (!subject) {
      throw new Error('学科（subject）不能为空。');
    }
    if (!title) {
      throw new Error('专题或章节名称（title）不能为空。');
    }

    const rawId = typeof input.projectId === 'string' ? input.projectId.trim() : '';
    const projectId = rawId
      ? assertSafeIdentifier(rawId, 'projectId')
      : generateTaskProjectId();

    const projectDir = this.getProjectDir(projectId);
    if (
      (await fileExists(this.getDagPath(projectId))) ||
      (await fileExists(this.getTaskMetaPath(projectId))) ||
      (await fileExists(projectDir))
    ) {
      throw new Error(`项目 ${projectId} 已存在，请更换任务 ID。`);
    }

    const now = new Date().toISOString();
    const materialPaths = normalizeMaterialPaths(input.materialPaths);
    const notes = typeof input.notes === 'string' && input.notes.trim() ? input.notes.trim() : undefined;
    const sessionId =
      typeof input.sessionId === 'string' && input.sessionId.trim()
        ? input.sessionId.trim()
        : undefined;

    const meta: TaskMeta = {
      projectId,
      title,
      subject,
      ...(materialPaths.length > 0 ? { materialPaths } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(notes ? { notes } : {}),
      createdAt: now,
      updatedAt: now,
    };

    await this.writeTaskMeta(projectId, meta);

    return {
      projectId,
      title,
      subject,
      status: 'initializing',
      hasDag: false,
      materialPaths,
      ...(sessionId ? { sessionId } : {}),
      ...(notes ? { notes } : {}),
      createdAt: now,
      updatedAt: now,
      roundCount: 0,
      hasHtml: false,
      progress: createEmptyProgressSummary(),
    };
  }

  async deleteProject(projectId: string): Promise<boolean> {
    const safeId = assertSafeIdentifier(projectId, 'projectId');
    const projectDir = this.getProjectDir(safeId);
    if (!(await fileExists(projectDir))) {
      throw new Error(`未找到项目 ${safeId}。`);
    }
    await rm(projectDir, { recursive: true, force: true });
    return true;
  }

  async readDag(projectId: string): Promise<WhkDag> {
    const dagPath = this.getDagPath(projectId);
    let raw: string;
    try {
      raw = await readFile(dagPath, 'utf8');
    } catch {
      throw new Error(`未找到项目 ${projectId} 的 dag.json。`);
    }
    return JSON.parse(raw) as WhkDag;
  }

  async writeDag(projectId: string, dag: WhkDag): Promise<string> {
    await this.ensureProjectDir(projectId);
    const dagPath = this.getDagPath(projectId);
    await writeFile(dagPath, `${JSON.stringify(dag, null, 2)}\n`, 'utf8');
    return dagPath;
  }

  async writeDagHtml(projectId: string, html: string): Promise<string> {
    await this.ensureProjectDir(projectId);
    const htmlPath = this.getDagHtmlPath(projectId);
    await writeFile(htmlPath, html, 'utf8');
    return htmlPath;
  }

  async readDagHtml(projectId: string): Promise<string | null> {
    const htmlPath = this.getDagHtmlPath(projectId);
    if (!(await fileExists(htmlPath))) {
      return null;
    }
    return readFile(htmlPath, 'utf8');
  }

  async writeExtractedMaterials(
    projectId: string,
    payload: unknown,
  ): Promise<string> {
    await this.ensureProjectDir(projectId);
    const outPath = this.getMaterialsPath(projectId);
    await writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    return outPath;
  }

  async saveRound(projectId: string, round: PracticeRound): Promise<string> {
    await this.ensureProjectDir(projectId);
    const roundPath = this.getRoundPath(projectId, round.roundId);
    await writeFile(roundPath, `${JSON.stringify(round, null, 2)}\n`, 'utf8');
    return roundPath;
  }

  async readRound(projectId: string, roundId: string): Promise<PracticeRound> {
    const roundPath = this.getRoundPath(projectId, roundId);
    let raw: string;
    try {
      raw = await readFile(roundPath, 'utf8');
    } catch {
      throw new Error(`未找到项目 ${projectId} 的轮次记录 ${roundId}。`);
    }
    return JSON.parse(raw) as PracticeRound;
  }

  async listRounds(projectId: string): Promise<PracticeRound[]> {
    const roundsDir = this.getRoundsDir(projectId);
    if (!(await fileExists(roundsDir))) {
      return [];
    }
    const entries = await readdir(roundsDir, { withFileTypes: true });
    const rounds: PracticeRound[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const raw = await readFile(path.join(roundsDir, entry.name), 'utf8');
      rounds.push(JSON.parse(raw) as PracticeRound);
    }
    rounds.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return rounds;
  }

  async listProjects(): Promise<StoredProjectSummary[]> {
    if (!(await fileExists(this.dataDir))) {
      return [];
    }
    const entries = await readdir(this.dataDir, { withFileTypes: true });
    const projects: StoredProjectSummary[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (!SAFE_ID_PATTERN.test(entry.name)) continue;

      const dagPath = path.join(this.dataDir, entry.name, 'dag.json');
      const metaPath = path.join(this.dataDir, entry.name, 'task.meta.json');
      const hasDagFile = await fileExists(dagPath);
      const hasMetaFile = await fileExists(metaPath);

      if (!hasDagFile && !hasMetaFile) continue;

      let meta: TaskMeta | null = null;
      if (hasMetaFile) {
        try {
          const metaRaw = await readFile(metaPath, 'utf8');
          meta = JSON.parse(metaRaw) as TaskMeta;
        } catch {
          meta = null;
        }
      }

      if (hasDagFile) {
        try {
          const raw = await readFile(dagPath, 'utf8');
          const dag = JSON.parse(raw) as WhkDag;
          const rounds = await this.listRounds(entry.name);
          const hasHtml = await fileExists(this.getDagHtmlPath(entry.name));
          const progress = getProgressSummary(dag);
          const status: ProjectStatus =
            progress.allGreen && progress.total > 0 ? 'all_green' : 'in_progress';
          const dagMaterials = Array.isArray(dag.materials)
            ? dag.materials
                .map((m) => (typeof m?.path === 'string' ? m.path.trim() : ''))
                .filter(Boolean)
            : [];
          const materialPaths =
            meta && Array.isArray(meta.materialPaths) && meta.materialPaths.length > 0
              ? normalizeMaterialPaths(meta.materialPaths)
              : dagMaterials;
          const updatedAt =
            meta?.updatedAt && meta.updatedAt > dag.updatedAt
              ? meta.updatedAt
              : dag.updatedAt;
          const createdAt = dag.createdAt || meta?.createdAt || updatedAt;

          projects.push({
            projectId: entry.name,
            title: dag.title || meta?.title || entry.name,
            subject: dag.subject || meta?.subject || '未分类',
            status,
            hasDag: true,
            materialPaths,
            ...(meta?.sessionId ? { sessionId: meta.sessionId } : {}),
            ...(meta?.notes ? { notes: meta.notes } : {}),
            createdAt,
            updatedAt,
            roundCount: rounds.length,
            hasHtml,
            progress,
          });
        } catch {
          // Skip malformed directories without breaking project listing.
        }
      } else if (meta) {
        const nowFallback = new Date().toISOString();
        const createdAt = meta.createdAt || meta.updatedAt || nowFallback;
        const updatedAt = meta.updatedAt || createdAt;
        projects.push({
          projectId: entry.name,
          title: meta.title || entry.name,
          subject: meta.subject || '未分类',
          status: 'initializing',
          hasDag: false,
          materialPaths: normalizeMaterialPaths(meta.materialPaths),
          ...(meta.sessionId ? { sessionId: meta.sessionId } : {}),
          ...(meta.notes ? { notes: meta.notes } : {}),
          createdAt,
          updatedAt,
          roundCount: 0,
          hasHtml: false,
          progress: createEmptyProgressSummary(),
        });
      }
    }

    projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return projects;
  }
}
