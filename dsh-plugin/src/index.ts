import os from 'node:os';
import path from 'node:path';
import { registerWhkClientEntry } from './client/index.ts';
import type {
  Disposable,
  DshContext,
  DshSessionControllerService,
  WhkPluginConfig,
} from './cordis-types.ts';
import { registerWhkServerRoutes } from './server.ts';
import {
  DEFAULT_SKILL_DIR,
  registerWhkSkillProvider,
} from './skill-provider.ts';
import { WhkProjectStore } from './store.ts';
import { registerWhkTools } from './tools.ts';

export const name = 'whk-dag';
export const inject = ['tools'] as const;

export const DEFAULT_WHK_CONFIG: Required<
  Pick<
    WhkPluginConfig,
    | 'dataDir'
    | 'defaultMaxNodes'
    | 'pythonBin'
    | 'mountPrefix'
    | 'apiPrefix'
    | 'enableClientEntry'
    | 'entryLabel'
    | 'panelTitle'
  >
> = {
  dataDir: path.resolve(process.cwd(), '.whk-dag-data'),
  defaultMaxNodes: 3,
  pythonBin: 'python',
  mountPrefix: '/whk-dag',
  apiPrefix: '/api/plugins/whk-dag',
  enableClientEntry: true,
  entryLabel: 'WHK 刷题诊断',
  panelTitle: 'WHK 知识图谱与刷题诊断台',
};

function toDisposable(handle: unknown): Disposable {
  if (typeof handle === 'function') {
    return handle as Disposable;
  }
  if (
    handle &&
    typeof handle === 'object' &&
    'dispose' in handle &&
    typeof (handle as { dispose?: unknown }).dispose === 'function'
  ) {
    return () => {
      (handle as { dispose: () => void }).dispose();
    };
  }
  return () => {};
}

export function resolveUserPath(inputPath: string): string {
  const trimmed = inputPath.trim();
  if (trimmed === '~') {
    return path.resolve(os.homedir());
  }
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.resolve(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

export function apply(
  ctx: DshContext,
  config: WhkPluginConfig = {},
): Disposable {
  const dataDir = config.dataDir
    ? resolveUserPath(config.dataDir)
    : DEFAULT_WHK_CONFIG.dataDir;
  const defaultMaxNodes =
    typeof config.defaultMaxNodes === 'number' && config.defaultMaxNodes > 0
      ? Math.floor(config.defaultMaxNodes)
      : DEFAULT_WHK_CONFIG.defaultMaxNodes;
  const pythonBin = config.pythonBin || DEFAULT_WHK_CONFIG.pythonBin;
  const mountPrefix =
    (config.mountPrefix || DEFAULT_WHK_CONFIG.mountPrefix).replace(/\/+$/, '') ||
    '/whk-dag';
  const apiPrefix = (
    config.apiPrefix ||
    (config.mountPrefix ? `${mountPrefix}/api` : DEFAULT_WHK_CONFIG.apiPrefix)
  ).replace(/\/+$/, '');
  const panelTitle = config.panelTitle || DEFAULT_WHK_CONFIG.panelTitle;
  const skillDir = config.skillDir
    ? resolveUserPath(config.skillDir)
    : DEFAULT_SKILL_DIR;
  const enableClientEntry =
    config.enableClientEntry ?? DEFAULT_WHK_CONFIG.enableClientEntry;

  const store = new WhkProjectStore(dataDir);
  const disposables: Disposable[] = [];

  const isCordisRuntime = typeof ctx.inject === 'function';
  const hasClientPanel = Boolean(
    !isCordisRuntime &&
      enableClientEntry &&
      (ctx.slots || ctx.sidebarRightTabs),
  );

  let sessionController: DshSessionControllerService | undefined;
  if (isCordisRuntime) {
    try {
      const scHandle = ctx.inject!(['sessionController'], (sctx) => {
        const targetCtx = sctx ?? ctx;
        try {
          sessionController = targetCtx.sessionController;
        } catch {
          sessionController = undefined;
        }
        return () => {
          sessionController = undefined;
        };
      });
      disposables.push(toDisposable(scHandle));
    } catch {
      // Host does not support sessionController injection; keep graceful fallback.
    }
  } else {
    try {
      sessionController = ctx.sessionController;
    } catch {
      sessionController = undefined;
    }
  }

  const getSessionController = (): DshSessionControllerService | undefined => {
    if (sessionController) return sessionController;
    if (!isCordisRuntime) {
      try {
        return ctx.sessionController;
      } catch {
        return undefined;
      }
    }
    return undefined;
  };

  // 1. Register 7 DSH Agent tools (required service: ctx.tools)
  disposables.push(
    registerWhkTools(ctx, {
      store,
      defaultMaxNodes,
      pythonBin,
      apiPrefix,
      hasClientPanel,
    }),
  );

  // 2. Gracefully register skill provider (supports Cordis lazy ctx.inject or direct ctx.skills)
  if (isCordisRuntime) {
    const handle = ctx.inject!(['skills'], (subCtx) => {
      const targetCtx = subCtx ?? ctx;
      const disposeSkills = registerWhkSkillProvider(targetCtx, skillDir);
      disposables.push(disposeSkills);
      return disposeSkills;
    });
    disposables.push(toDisposable(handle));
  } else if (ctx.skills) {
    disposables.push(registerWhkSkillProvider(ctx, skillDir));
  }

  // 3. Gracefully register Web/HTTP API routes (supports Cordis lazy ctx.inject or direct ctx.webServer/ctx.http)
  if (isCordisRuntime) {
    const handle = ctx.inject!(['webServer'], (subCtx) => {
      const targetCtx = subCtx ?? ctx;
      const disposeRoutes = registerWhkServerRoutes(targetCtx, {
        store,
        apiPrefix,
        mountPrefix,
        panelTitle,
        defaultMaxNodes,
        pythonBin,
        getSessionController,
      });
      disposables.push(disposeRoutes);
      return disposeRoutes;
    });
    disposables.push(toDisposable(handle));
  } else if (ctx.webServer || ctx.http) {
    disposables.push(
      registerWhkServerRoutes(ctx, {
        store,
        apiPrefix,
        mountPrefix,
        panelTitle,
        defaultMaxNodes,
        pythonBin,
        getSessionController,
      }),
    );
  }

  // 4. Gracefully register dedicated UI entry + right sidebar studio panel in legacy web profiles
  if (hasClientPanel) {
    disposables.push(
      registerWhkClientEntry(ctx, {
        apiPrefix,
        entryLabel: config.entryLabel || DEFAULT_WHK_CONFIG.entryLabel,
        panelTitle,
      }),
    );
  }

  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    while (disposables.length > 0) {
      const fn = disposables.pop();
      fn?.();
    }
  };
}

export { WhkProjectStore } from './store.ts';
export {
  createWhkTools,
  executeCreateRound,
  executeSubmitRound,
  registerWhkTools,
} from './tools.ts';
export { createWhkSkillProvider, registerWhkSkillProvider } from './skill-provider.ts';
export { registerWhkServerRoutes } from './server.ts';
export {
  createWhkDagPanelDefinition,
  registerWhkClientEntry,
  renderWhkDagPanelHtml,
  WHK_DAG_ENTRY_ID,
  WHK_DAG_PANEL_ID,
  WHK_SIDEBAR_SLOT,
} from './client/index.ts';
export type {
  Disposable,
  DshContext,
  DshHttpRequest,
  DshHttpResponse,
  DshPanelRenderProps,
  DshPanelRenderResult,
  DshSessionControllerPromptRequest,
  DshSessionControllerService,
  DshSkillDocument,
  DshSkillProvider,
  DshSkillSummary,
  DshSlotEntry,
  DshToolDefinition,
  DshWebServerRouteRegistration,
  WhkPluginConfig,
} from './cordis-types.ts';
