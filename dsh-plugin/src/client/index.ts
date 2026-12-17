import { trackDisposable } from '../cordis-types.ts';
import type {
  Disposable,
  DshContext,
  WhkPluginConfig,
} from '../cordis-types.ts';
import {
  createWhkDagPanelDefinition,
  WHK_DAG_ENTRY_ID,
  WHK_DAG_PANEL_ID,
  WHK_SIDEBAR_SLOT,
} from './WhkDagPanel.ts';

export {
  createWhkDagPanelDefinition,
  renderWhkDagPanelHtml,
  WHK_DAG_ENTRY_ID,
  WHK_DAG_PANEL_ID,
  WHK_SIDEBAR_SLOT,
} from './WhkDagPanel.ts';

export const name = 'whk-dag-client';

export interface RegisterWhkClientEntryOptions {
  apiPrefix?: string;
  entryLabel?: string;
  panelTitle?: string;
  defaultProjectId?: string;
}

export function registerWhkClientEntry(
  ctx: DshContext,
  options: RegisterWhkClientEntryOptions = {},
): Disposable {
  const disposables: Disposable[] = [];
  const apiPrefix = options.apiPrefix || '/api/plugins/whk-dag';
  const entryLabel = options.entryLabel || 'WHK 刷题诊断';
  const panelTitle = options.panelTitle || 'WHK 知识图谱与刷题诊断台';

  if (ctx.sidebarRightTabs) {
    const panelDef = createWhkDagPanelDefinition({
      apiPrefix,
      panelTitle,
    });
    const disposeTab = ctx.sidebarRightTabs.register(WHK_DAG_PANEL_ID, panelDef);
    trackDisposable(ctx, disposables, disposeTab);
  }

  if (ctx.slots) {
    const disposeSlot = ctx.slots.register(WHK_SIDEBAR_SLOT, {
      id: WHK_DAG_ENTRY_ID,
      label: entryLabel,
      icon: 'graduation-cap',
      order: 60,
      tooltip: '打开 WHK 文化课知识点/方法 DAG 独立刷题诊断工作台',
      meta: {
        panelId: WHK_DAG_PANEL_ID,
        apiPrefix,
      },
      async onClick(payload?: Record<string, unknown>) {
        const projectId =
          typeof payload?.projectId === 'string' && payload.projectId.trim()
            ? payload.projectId.trim()
            : options.defaultProjectId;
        if (ctx.sidebarRight) {
          await ctx.sidebarRight.openTab(WHK_DAG_PANEL_ID, {
            params: {
              ...(projectId ? { projectId } : {}),
              apiPrefix,
            },
            focus: true,
          });
        }
      },
    });
    trackDisposable(ctx, disposables, disposeSlot);
  }

  return () => {
    while (disposables.length > 0) {
      const fn = disposables.pop();
      fn?.();
    }
  };
}

export function apply(
  ctx: DshContext,
  config: WhkPluginConfig = {},
): Disposable {
  return registerWhkClientEntry(ctx, {
    apiPrefix: config.apiPrefix,
    entryLabel: config.entryLabel,
    panelTitle: config.panelTitle,
  });
}
