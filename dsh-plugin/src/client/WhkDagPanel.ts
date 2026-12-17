import type {
  DshPanelRenderProps,
  DshPanelRenderResult,
  DshSidebarRightTabDefinition,
} from '../cordis-types.ts';

export const WHK_DAG_ENTRY_ID = 'whk-dag';
export const WHK_DAG_PANEL_ID = 'whk-dag-studio';
export const WHK_SIDEBAR_SLOT = 'sidebar.left.entries';

export interface WhkDagPanelOptions {
  apiPrefix?: string;
  panelTitle?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function renderWhkDagPanelHtml(params: {
  title: string;
  apiPrefix: string;
  initialProjectId?: string;
}): string {
  const cleanPrefix = params.apiPrefix.replace(/\/+$/, '');
  const initialProjectId = params.initialProjectId ?? '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)}</title>
  <style>
    :root {
      --bg: #ffffff;
      --surface: #f8f9fb;
      --surface-hover: #f3f4f6;
      --border: #e5e7eb;
      --border-strong: #d1d5db;
      --ink: #111827;
      --ink-body: #374151;
      --ink-muted: #6b7280;
      --ink-faint: #9ca3af;
      --green: #16a34a;
      --green-bg: #f0fdf4;
      --green-border: #bbf7d0;
      --green-ink: #15803d;
      --yellow: #d97706;
      --yellow-bg: #fffbeb;
      --yellow-border: #fde68a;
      --yellow-ink: #b45309;
      --red: #dc2626;
      --red-bg: #fef2f2;
      --red-border: #fecaca;
      --red-ink: #b91c1c;
      --untested: #94a3b8;
      --untested-bg: #f8fafc;
      --untested-border: #e2e8f0;
      --untested-ink: #64748b;
      --shadow-xs: 0 1px 2px rgba(15, 23, 42, 0.05);
      --shadow-sm: 0 2px 8px rgba(15, 23, 42, 0.06);
      --shadow-md: 0 8px 24px rgba(15, 23, 42, 0.08);
      --shadow-lg: 0 14px 36px rgba(15, 23, 42, 0.12);
      --radius-sm: 8px;
      --radius-md: 12px;
      --radius-lg: 16px;
      --font: -apple-system, BlinkMacSystemFont, "Inter", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    }

    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: var(--bg);
      color: var(--ink);
      font-family: var(--font);
      font-size: 14px;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
      overflow: hidden;
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    /* ===== Top Navigation Bar (52px) ===== */
    .topbar {
      height: 52px;
      background: var(--bg);
      border-bottom: 1px solid var(--border);
      padding: 0 18px;
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 12px;
      position: relative;
      z-index: 30;
    }

    .topbar-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      overflow: hidden;
    }

    .project-select-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
      min-width: 0;
      flex: 0 1 200px;
      max-width: 200px;
    }

    .project-select {
      appearance: none;
      -webkit-appearance: none;
      background: transparent;
      border: 1px solid transparent;
      border-radius: 9999px;
      padding: 5px 24px 5px 10px;
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--ink);
      cursor: pointer;
      width: 100%;
      max-width: 100%;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      transition: background 140ms ease, border-color 140ms ease;
    }

    .project-select:hover {
      background: var(--surface-hover);
    }

    .project-select:focus {
      outline: none;
      background: var(--surface);
      border-color: var(--border-strong);
    }

    .project-select-caret {
      position: absolute;
      right: 10px;
      pointer-events: none;
      color: var(--ink-muted);
      display: inline-flex;
    }

    .btn-new-task {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 30px;
      padding: 0 11px;
      border-radius: 9999px;
      border: 1px solid var(--border);
      background: #ffffff;
      color: var(--ink);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
    }

    .btn-new-task:hover {
      background: var(--surface);
      border-color: var(--border-strong);
      box-shadow: var(--shadow-xs);
    }

    .btn-secondary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 34px;
      padding: 0 14px;
      border-radius: 9999px;
      border: 1px solid var(--border);
      background: #ffffff;
      color: var(--ink);
      font-family: inherit;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, border-color 140ms ease;
    }

    .btn-secondary:hover:not(:disabled) {
      background: var(--surface-hover);
      border-color: var(--border-strong);
    }

    .btn-secondary:disabled {
      opacity: 0.48;
      cursor: not-allowed;
    }

    .tab-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 6px;
      border-radius: 9999px;
      background: rgba(17, 24, 39, 0.08);
      color: var(--ink-body);
      font-size: 11px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      line-height: 1;
    }

    .seg-tab.active .tab-badge {
      background: #f3f4f6;
      color: var(--ink);
    }

    .progress-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 9px;
      border-radius: 9999px;
      background: var(--surface);
      border: 1px solid var(--border);
      font-size: 12px;
      font-weight: 500;
      color: var(--ink-body);
      white-space: nowrap;
      flex-shrink: 0;
    }

    @media (max-width: 1120px) {
      .progress-pill { display: none; }
    }

    .progress-pill.all-green {
      background: var(--green-bg);
      border-color: var(--green-border);
      color: var(--green-ink);
    }

    .micro-bar {
      width: 38px;
      height: 5px;
      border-radius: 9999px;
      background: #e2e8f0;
      overflow: hidden;
      display: flex;
    }

    .micro-seg { height: 100%; transition: width 220ms ease; }
    .micro-seg.seg-green { background: var(--green); }
    .micro-seg.seg-yellow { background: var(--yellow); }
    .micro-seg.seg-red { background: var(--red); }
    .micro-seg.seg-untested { background: #cbd5e1; }

    /* Center Segmented Switcher */
    .segmented-nav {
      display: inline-flex;
      align-items: center;
      background: #f3f4f6;
      padding: 3px;
      border-radius: 9999px;
      gap: 2px;
    }

    .seg-tab {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 0;
      background: transparent;
      color: var(--ink-muted);
      font-family: inherit;
      font-size: 13px;
      font-weight: 500;
      padding: 5px 15px;
      border-radius: 9999px;
      cursor: pointer;
      transition: background 150ms ease, color 150ms ease, box-shadow 150ms ease;
      white-space: nowrap;
    }

    .seg-tab:hover {
      color: var(--ink);
    }

    .seg-tab.active {
      background: #ffffff;
      color: var(--ink);
      font-weight: 600;
      box-shadow: var(--shadow-xs);
    }

    .pending-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--yellow);
      display: inline-block;
    }

    .pending-dot[hidden] { display: none; }

    /* Right Controls */
    .topbar-right {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
    }

    .btn-ghost {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      height: 32px;
      padding: 0 10px;
      border-radius: 9999px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--ink-muted);
      font-family: inherit;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: background 140ms ease, color 140ms ease;
      white-space: nowrap;
    }

    .btn-icon-only {
      width: 32px;
      padding: 0;
    }

    .btn-text-link {
      border: 0;
      background: transparent;
      color: var(--ink-muted);
      font-family: inherit;
      font-size: 13px;
      font-weight: 500;
      padding: 6px 10px;
      border-radius: 8px;
      cursor: pointer;
      transition: color 140ms ease, background 140ms ease;
      white-space: nowrap;
    }

    .btn-text-link:hover:not(:disabled) {
      color: var(--ink);
      background: var(--surface-hover);
    }

    .btn-text-link:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .btn-ghost:hover {
      background: var(--surface-hover);
      color: var(--ink);
    }

    .btn-primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 32px;
      padding: 0 14px;
      border-radius: 9999px;
      border: 1px solid var(--ink);
      background: var(--ink);
      color: #ffffff;
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: background 140ms ease, transform 120ms ease, opacity 140ms ease;
      white-space: nowrap;
    }

    .btn-primary:hover {
      background: #1f2937;
    }

    .btn-primary:active {
      transform: scale(0.98);
    }

    .btn-primary:disabled {
      opacity: 0.42;
      cursor: not-allowed;
      transform: none;
    }

    /* ===== Error Banner & Toast ===== */
    .error-banner {
      position: fixed;
      top: 62px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 60;
      max-width: min(640px, calc(100vw - 32px));
      padding: 10px 16px;
      border-radius: 12px;
      border: 1px solid var(--red-border);
      background: var(--red-bg);
      color: var(--red-ink);
      font-size: 13px;
      box-shadow: var(--shadow-md);
    }

    .toast {
      position: fixed;
      bottom: 24px;
      left: 50%;
      transform: translateX(-50%) translateY(16px);
      z-index: 70;
      background: var(--ink);
      color: #ffffff;
      padding: 9px 16px;
      border-radius: 9999px;
      font-size: 13px;
      font-weight: 500;
      box-shadow: var(--shadow-lg);
      opacity: 0;
      pointer-events: none;
      transition: opacity 180ms ease, transform 180ms ease;
      max-width: min(520px, calc(100vw - 32px));
      text-align: center;
    }

    .toast.show {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }

    /* ===== Main Stage ===== */
    .stage {
      position: relative;
      width: 100%;
      height: calc(100vh - 52px);
      overflow: hidden;
    }

    .view-pane {
      width: 100%;
      height: 100%;
    }

    .view-pane[hidden] {
      display: none !important;
    }

    /* ===== VIEW 1: Knowledge Graph Canvas ===== */
    .graph-view {
      position: relative;
      width: 100%;
      height: 100%;
      background-color: #ffffff;
      background-image: radial-gradient(#e2e8f0 1px, transparent 1px);
      background-size: 20px 20px;
      user-select: none;
      overflow: hidden;
      cursor: grab;
    }

    .graph-view.dragging {
      cursor: grabbing;
    }

    #dag-svg {
      width: 100%;
      height: 100%;
      display: block;
    }

    .dag-edge {
      fill: none;
      stroke: #cbd5e1;
      stroke-width: 1.5;
      transition: stroke 160ms ease, stroke-width 160ms ease, opacity 160ms ease;
    }

    .dag-edge.highlighted-up {
      stroke: #374151;
      stroke-width: 2.2;
      opacity: 1;
    }

    .dag-edge.highlighted-down {
      stroke: #111827;
      stroke-width: 2.2;
      opacity: 1;
    }

    .dag-edge.dimmed {
      opacity: 0.16;
    }

    .dag-node {
      cursor: pointer;
      transition: opacity 160ms ease;
    }

    .dag-node.dimmed {
      opacity: 0.24;
    }

    .dag-node-bg {
      fill: #ffffff;
      stroke: #e5e7eb;
      stroke-width: 1;
      transition: stroke 150ms ease, stroke-width 150ms ease, fill 150ms ease;
    }

    .dag-node:hover .dag-node-bg {
      stroke: #9ca3af;
      stroke-width: 1.3;
    }

    .dag-node.selected .dag-node-bg {
      stroke: #111827;
      stroke-width: 1.8;
    }

    .dag-node.frontier-node .dag-node-bg {
      stroke: #cbd5e1;
    }

    .dag-node.selected.frontier-node .dag-node-bg {
      stroke: #111827;
    }

    /* Top-left Floating Filter Bar */
    .filter-bar {
      position: absolute;
      top: 16px;
      left: 16px;
      z-index: 15;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 4px;
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(8px);
      border: 1px solid var(--border);
      border-radius: 9999px;
      box-shadow: var(--shadow-sm);
    }

    .filter-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      border: 0;
      background: transparent;
      color: var(--ink-muted);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      padding: 5px 10px;
      border-radius: 9999px;
      cursor: pointer;
      transition: background 140ms ease, color 140ms ease;
      white-space: nowrap;
    }

    .filter-pill:hover {
      background: var(--surface-hover);
      color: var(--ink);
    }

    .filter-pill.active {
      background: var(--ink);
      color: #ffffff;
    }

    .filter-pill .count {
      font-variant-numeric: tabular-nums;
      opacity: 0.78;
      font-size: 11.5px;
    }

    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      display: inline-block;
      flex-shrink: 0;
    }

    .dot-green { background: var(--green); }
    .dot-yellow { background: var(--yellow); }
    .dot-red { background: var(--red); }
    .dot-untested { background: var(--untested); }

    /* Bottom-left Zoom Controls */
    .zoom-bar {
      position: absolute;
      bottom: 18px;
      left: 18px;
      z-index: 15;
      display: inline-flex;
      align-items: center;
      background: rgba(255, 255, 255, 0.95);
      backdrop-filter: blur(8px);
      border: 1px solid var(--border);
      border-radius: 9999px;
      padding: 3px;
      box-shadow: var(--shadow-sm);
    }

    .zoom-btn {
      border: 0;
      background: transparent;
      color: var(--ink-body);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 500;
      height: 28px;
      min-width: 28px;
      padding: 0 8px;
      border-radius: 9999px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background 120ms ease, color 120ms ease;
    }

    .zoom-btn:hover {
      background: var(--surface-hover);
      color: var(--ink);
    }

    .zoom-label {
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      color: var(--ink-muted);
      min-width: 44px;
      text-align: center;
    }

    .zoom-divider {
      width: 1px;
      height: 14px;
      background: var(--border);
      margin: 0 2px;
    }

    /* Bottom-right Frontier Floating Card */
    .frontier-card {
      position: absolute;
      bottom: 16px;
      right: 16px;
      z-index: 15;
      width: 296px;
      background: rgba(255, 255, 255, 0.96);
      backdrop-filter: blur(10px);
      border: 1px solid var(--border);
      border-radius: 14px;
      box-shadow: var(--shadow-md);
      padding: 12px 14px;
      transition: opacity 180ms ease, transform 180ms ease;
    }

    .frontier-card.drawer-open {
      opacity: 0;
      pointer-events: none;
      transform: translateY(8px);
    }

    .frontier-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }

    .frontier-title {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--ink);
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .frontier-sub {
      font-size: 11px;
      color: var(--ink-faint);
    }

    .frontier-items {
      display: flex;
      flex-direction: column;
      gap: 5px;
      margin-bottom: 10px;
      max-height: 224px;
      overflow-y: auto;
    }

    .frontier-item {
      width: 100%;
      text-align: left;
      background: var(--surface);
      border: 1px solid transparent;
      border-radius: 9px;
      padding: 6px 9px;
      cursor: pointer;
      font-family: inherit;
      transition: background 130ms ease, border-color 130ms ease;
    }

    .frontier-item:hover {
      background: #ffffff;
      border-color: var(--border-strong);
    }

    .frontier-item-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
      color: var(--ink);
    }

    .frontier-item-name {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .frontier-item-q {
      font-size: 10.5px;
      font-weight: 500;
      color: var(--ink-muted);
      flex-shrink: 0;
    }

    .frontier-item-reason {
      margin-top: 2px;
      padding-left: 13px;
      font-size: 11px;
      color: var(--ink-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .frontier-cta {
      width: 100%;
      height: 32px;
      border-radius: 9px;
      border: 1px solid var(--ink);
      background: var(--ink);
      color: #ffffff;
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: background 140ms ease;
    }

    .frontier-cta:hover {
      background: #1f2937;
    }

    /* Right Slide-over Node Detail Floating Card (340px) */
    .node-drawer {
      position: absolute;
      top: 16px;
      right: 16px;
      bottom: 16px;
      width: 340px;
      z-index: 25;
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: var(--shadow-lg);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      transform: translateX(372px);
      opacity: 0;
      pointer-events: none;
      transition: transform 220ms cubic-bezier(0.2, 0, 0, 1), opacity 180ms ease;
    }

    .node-drawer.open {
      transform: translateX(0);
      opacity: 1;
      pointer-events: auto;
    }

    .drawer-head {
      padding: 16px 16px 12px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }

    .drawer-badges {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      margin-bottom: 6px;
    }

    .drawer-title {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      color: var(--ink);
      line-height: 1.35;
    }

    .drawer-close {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      border: 0;
      background: transparent;
      color: var(--ink-muted);
      font-size: 18px;
      line-height: 1;
      cursor: pointer;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .drawer-close:hover {
      background: var(--surface-hover);
      color: var(--ink);
    }

    .drawer-body {
      padding: 16px;
      overflow-y: auto;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .drawer-desc {
      margin: 0;
      font-size: 13px;
      color: var(--ink-body);
      line-height: 1.6;
    }

    .metric-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }

    .metric-box {
      background: var(--surface);
      border: 1px solid #f1f5f9;
      border-radius: 10px;
      padding: 9px 10px;
      text-align: center;
    }

    .metric-val {
      font-size: 15px;
      font-weight: 600;
      color: var(--ink);
      font-variant-numeric: tabular-nums;
    }

    .metric-lbl {
      font-size: 11px;
      color: var(--ink-muted);
      margin-top: 2px;
    }

    .drawer-section-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-muted);
      margin: 0 0 8px;
      letter-spacing: 0.01em;
    }

    .drawer-list {
      margin: 0;
      padding-left: 16px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 12.5px;
      color: var(--ink-body);
      line-height: 1.55;
    }

    .trap-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .trap-item {
      background: #fffbeb;
      border: 1px solid #fef3c7;
      color: #92400e;
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 12.5px;
      line-height: 1.5;
    }

    .diag-quote {
      background: var(--surface);
      border-left: 3px solid var(--ink);
      border-radius: 0 8px 8px 0;
      padding: 9px 12px;
      font-size: 12.5px;
      color: var(--ink-body);
      line-height: 1.55;
    }

    .rel-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .rel-chip {
      border: 1px solid var(--border);
      background: #ffffff;
      color: var(--ink-body);
      border-radius: 9999px;
      padding: 4px 10px;
      font-family: inherit;
      font-size: 12px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      transition: border-color 130ms ease, background 130ms ease;
    }

    .rel-chip:hover {
      border-color: var(--ink);
      background: var(--surface);
      color: var(--ink);
    }

    /* Status & Kind Pills */
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 9px;
      border-radius: 9999px;
      font-size: 11.5px;
      font-weight: 500;
      border: 1px solid transparent;
      white-space: nowrap;
    }

    .pill-green { background: var(--green-bg); border-color: var(--green-border); color: var(--green-ink); }
    .pill-yellow { background: var(--yellow-bg); border-color: var(--yellow-border); color: var(--yellow-ink); }
    .pill-red { background: var(--red-bg); border-color: var(--red-border); color: var(--red-ink); }
    .pill-untested { background: var(--untested-bg); border-color: var(--untested-border); color: var(--untested-ink); }
    .pill-neutral { background: #f3f4f6; border-color: #e5e7eb; color: var(--ink-body); }

    /* Empty Canvas State */
    .canvas-empty {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      color: var(--ink-muted);
      text-align: center;
      padding: 24px;
      pointer-events: auto;
      z-index: 12;
    }

    .canvas-empty h3 {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      color: var(--ink);
    }

    .canvas-empty p {
      margin: 0;
      font-size: 13px;
      max-width: 380px;
    }

    .init-guide-card {
      width: 100%;
      max-width: 480px;
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 26px 28px;
      box-shadow: var(--shadow-sm);
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .init-guide-badges {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .init-guide-title {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
      color: var(--ink);
      line-height: 1.35;
    }

    .init-guide-desc {
      margin: 0;
      font-size: 13px;
      color: var(--ink-muted);
      line-height: 1.6;
    }

    .init-guide-materials {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .init-guide-materials-label {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--ink-muted);
    }

    .init-guide-material-item {
      font-size: 12px;
      color: var(--ink-body);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      word-break: break-all;
    }

    .init-guide-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      padding-top: 4px;
    }

    /* ===== VIEW 0: All Tasks Parallel Board ===== */
    .tasks-view {
      width: 100%;
      height: 100%;
      overflow-y: auto;
      background: var(--surface);
      padding: 28px 24px 72px;
    }

    .tasks-inner {
      max-width: 1040px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .tasks-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }

    .tasks-heading {
      margin: 0;
      font-size: 20px;
      font-weight: 600;
      color: var(--ink);
      letter-spacing: -0.015em;
    }

    .tasks-summary {
      margin-top: 4px;
      font-size: 13px;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
    }

    .tasks-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
      gap: 16px;
    }

    .task-card {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px 20px;
      box-shadow: var(--shadow-xs);
      display: flex;
      flex-direction: column;
      gap: 12px;
      transition: border-color 150ms ease, box-shadow 150ms ease, transform 140ms ease;
    }

    .task-card:hover {
      border-color: var(--border-strong);
      box-shadow: var(--shadow-sm);
    }

    .task-card.active {
      border-color: var(--ink);
      box-shadow: 0 0 0 1px var(--ink), var(--shadow-sm);
    }

    .task-card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .task-card-title {
      margin: 0;
      font-size: 15.5px;
      font-weight: 600;
      color: var(--ink);
      line-height: 1.4;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .task-card-sub {
      font-size: 11.5px;
      color: var(--ink-faint);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      margin-top: 3px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .task-progress-wrap {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .task-progress-bar {
      width: 100%;
      height: 6px;
      border-radius: 9999px;
      background: #eef2f6;
      overflow: hidden;
      display: flex;
    }

    .task-progress-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
    }

    .task-updated {
      font-size: 11.5px;
      color: var(--ink-faint);
    }

    .task-card-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-top: 12px;
      border-top: 1px solid #f3f4f6;
      margin-top: auto;
    }

    .task-card-actions-left {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .task-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 29px;
      padding: 0 11px;
      border-radius: 9999px;
      border: 1px solid var(--border);
      background: #ffffff;
      color: var(--ink-body);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background 130ms ease, border-color 130ms ease, color 130ms ease;
    }

    .task-btn:hover {
      border-color: var(--ink);
      color: var(--ink);
      background: var(--surface);
    }

    .task-btn-primary {
      background: var(--ink);
      border-color: var(--ink);
      color: #ffffff;
    }

    .task-btn-primary:hover {
      background: #1f2937;
      border-color: #1f2937;
      color: #ffffff;
    }

    .task-btn-danger {
      border-color: transparent;
      background: transparent;
      color: var(--ink-faint);
      padding: 0 9px;
    }

    .task-btn-danger:hover {
      color: var(--red-ink);
      background: var(--red-bg);
      border-color: var(--red-border);
    }

    .task-btn-danger.confirming {
      color: #ffffff;
      background: var(--red);
      border-color: var(--red);
      font-weight: 600;
    }

    .task-card-new {
      min-height: 204px;
      border: 1.5px dashed var(--border-strong);
      border-radius: 16px;
      background: rgba(255, 255, 255, 0.55);
      color: var(--ink-muted);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      cursor: pointer;
      font-family: inherit;
      padding: 20px;
      transition: border-color 150ms ease, background 150ms ease, color 150ms ease, box-shadow 150ms ease;
    }

    .task-card-new:hover {
      border-color: var(--ink);
      background: #ffffff;
      color: var(--ink);
      box-shadow: var(--shadow-xs);
    }

    .task-card-new-icon {
      width: 36px;
      height: 36px;
      border-radius: 9999px;
      border: 1px solid var(--border);
      background: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 18px;
      font-weight: 500;
      color: var(--ink);
    }

    .task-card-new-title {
      font-size: 14px;
      font-weight: 600;
      color: inherit;
    }

    .task-card-new-desc {
      font-size: 12px;
      color: var(--ink-faint);
    }

    /* ===== New Task Modal ===== */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 80;
      background: rgba(15, 23, 42, 0.36);
      backdrop-filter: blur(3px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }

    .modal-dialog {
      width: 100%;
      max-width: 500px;
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 18px;
      box-shadow: var(--shadow-lg);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    .modal-head {
      padding: 18px 22px 14px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .modal-title {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      color: var(--ink);
    }

    .modal-body {
      padding: 18px 22px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      max-height: calc(100vh - 200px);
      overflow-y: auto;
    }

    .form-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .form-label {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--ink-body);
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .form-req {
      color: var(--red);
    }

    .form-input,
    .form-textarea {
      width: 100%;
      padding: 9px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      font-family: inherit;
      font-size: 13.5px;
      line-height: 1.5;
      transition: background 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
    }

    .form-textarea {
      resize: vertical;
      min-height: 76px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12.5px;
    }

    .form-input::placeholder,
    .form-textarea::placeholder {
      color: var(--ink-faint);
      font-family: var(--font);
    }

    .form-input:focus,
    .form-textarea:focus {
      outline: none;
      background: #ffffff;
      border-color: var(--ink);
      box-shadow: 0 0 0 3px rgba(17, 24, 39, 0.06);
    }

    .form-error {
      padding: 9px 12px;
      border-radius: 10px;
      border: 1px solid var(--red-border);
      background: var(--red-bg);
      color: var(--red-ink);
      font-size: 12.5px;
    }

    .form-hint {
      font-size: 12px;
      color: var(--ink-muted);
      line-height: 1.45;
    }

    .step-head {
      display: flex;
      align-items: center;
      gap: 9px;
    }

    .step-num {
      width: 22px;
      height: 22px;
      border-radius: 9999px;
      background: var(--ink);
      color: #ffffff;
      font-size: 12px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .step-title {
      margin: 0;
      font-size: 14.5px;
      font-weight: 600;
      color: var(--ink);
    }

    .step-divider {
      margin-top: 16px;
      padding-top: 14px;
      border-top: 1px solid #f3f4f6;
    }

    .submit-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .modal-footer {
      padding: 14px 22px 18px;
      border-top: 1px solid #f3f4f6;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    /* ===== VIEW 2: Practice Workbench ===== */
    .practice-view {
      width: 100%;
      height: 100%;
      overflow-y: auto;
      background: var(--surface);
      padding: 26px 24px 72px;
    }

    .practice-inner {
      max-width: 840px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .p-card {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 22px 24px;
      box-shadow: var(--shadow-xs);
    }

    .p-card-flush {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 16px;
      box-shadow: var(--shadow-xs);
      overflow: hidden;
    }

    .round-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .round-title {
      margin: 0;
      font-size: 18px;
      font-weight: 600;
      color: var(--ink);
      letter-spacing: -0.01em;
    }

    .round-meta {
      margin-top: 4px;
      font-size: 13px;
      color: var(--ink-muted);
    }

    .topic-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 14px;
    }

    .topic-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 9999px;
      background: var(--surface);
      border: 1px solid var(--border);
      font-size: 12px;
      color: var(--ink-body);
    }

    /* Dual PDF Cards */
    .pdf-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-top: 18px;
    }

    @media (max-width: 640px) {
      .pdf-grid { grid-template-columns: 1fr; }
    }

    .pdf-card {
      display: flex;
      align-items: center;
      gap: 13px;
      padding: 14px 16px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
      text-decoration: none;
      color: var(--ink);
      transition: background 140ms ease, border-color 140ms ease, box-shadow 140ms ease, transform 120ms ease;
    }

    .pdf-card:hover {
      background: #ffffff;
      border-color: var(--ink);
      box-shadow: var(--shadow-sm);
      transform: translateY(-1px);
    }

    .pdf-icon {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .pdf-icon.questions {
      background: #eef2ff;
      color: #4338ca;
    }

    .pdf-icon.solutions {
      background: #ecfdf5;
      color: #047857;
    }

    .pdf-text {
      flex: 1;
      min-width: 0;
    }

    .pdf-name {
      font-size: 14px;
      font-weight: 600;
      color: var(--ink);
    }

    .pdf-desc {
      font-size: 12px;
      color: var(--ink-muted);
      margin-top: 2px;
    }

    .pdf-arrow {
      color: var(--ink-faint);
      flex-shrink: 0;
    }

    .pdf-card:hover .pdf-arrow {
      color: var(--ink);
    }

    /* Exercise Assessment List */
    .list-head {
      padding: 15px 22px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .list-head-title {
      font-size: 14.5px;
      font-weight: 600;
      color: var(--ink);
    }

    .live-tally {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--ink-muted);
      font-variant-numeric: tabular-nums;
      flex-wrap: wrap;
    }

    .live-tally-sep {
      color: var(--border-strong);
    }

    .locked-banner {
      padding: 10px 22px;
      background: #f0fdf4;
      border-bottom: 1px solid var(--green-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .locked-banner-text {
      font-size: 12.5px;
      color: var(--green-ink);
      font-weight: 500;
    }

    .locked-banner-btn {
      height: 28px;
      padding: 0 12px;
      font-size: 12px;
      border-color: var(--green-border);
      color: var(--green-ink);
    }

    .locked-banner-btn:hover:not(:disabled) {
      background: #dcfce7;
      border-color: var(--green);
    }

    .ex-row {
      padding: 14px 22px;
      border-bottom: 1px solid #f3f4f6;
      transition: background 120ms ease;
    }

    .ex-row:last-child {
      border-bottom: 0;
    }

    .ex-row:hover {
      background: #fcfcfd;
    }

    .ex-main {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }

    @media (max-width: 720px) {
      .ex-main { flex-direction: column; align-items: stretch; }
    }

    .ex-left {
      display: flex;
      align-items: center;
      gap: 9px;
      flex: 1;
      min-width: 0;
      cursor: pointer;
    }

    .ex-num {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--ink);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      min-width: 44px;
    }

    .ex-type {
      font-size: 11px;
      font-weight: 500;
      padding: 2px 7px;
      border-radius: 6px;
      background: #f3f4f6;
      color: var(--ink-muted);
      white-space: nowrap;
      flex-shrink: 0;
    }

    .ex-preview {
      font-size: 13px;
      color: var(--ink-body);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex: 1;
      min-width: 0;
    }

    .ex-left:hover .ex-preview {
      color: var(--ink);
    }

    .ex-expand-icon {
      color: var(--ink-faint);
      transition: transform 150ms ease;
      flex-shrink: 0;
    }

    .ex-row.expanded .ex-expand-icon {
      transform: rotate(180deg);
      color: var(--ink);
    }

    .ex-controls {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .outcome-group {
      display: inline-flex;
      align-items: center;
      background: #f3f4f6;
      padding: 2px;
      border-radius: 9999px;
      gap: 2px;
    }

    .outcome-btn {
      border: 0;
      background: transparent;
      color: var(--ink-muted);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      padding: 4px 10px;
      border-radius: 9999px;
      cursor: pointer;
      transition: background 120ms ease, color 120ms ease, box-shadow 120ms ease;
      white-space: nowrap;
    }

    .outcome-btn:hover:not(:disabled) {
      color: var(--ink);
    }

    .ex-controls.is-locked {
      cursor: not-allowed;
    }

    .ex-controls.is-locked button:disabled {
      pointer-events: none;
    }

    .outcome-group.is-locked {
      opacity: 0.78;
      cursor: not-allowed;
    }

    .outcome-btn:disabled {
      cursor: not-allowed;
      opacity: 0.52;
    }

    .outcome-btn:disabled.active-correct,
    .outcome-btn:disabled.active-partial,
    .outcome-btn:disabled.active-incorrect,
    .outcome-btn:disabled.active-skipped {
      opacity: 0.94;
    }

    .outcome-btn.active-correct {
      background: #ffffff;
      color: var(--green-ink);
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(22, 163, 74, 0.16);
    }

    .outcome-btn.active-partial {
      background: #ffffff;
      color: var(--yellow-ink);
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(217, 119, 6, 0.18);
    }

    .outcome-btn.active-incorrect {
      background: #ffffff;
      color: var(--red-ink);
      font-weight: 600;
      box-shadow: 0 1px 2px rgba(220, 38, 38, 0.18);
    }

    .outcome-btn.active-skipped {
      background: #ffffff;
      color: var(--ink-body);
      font-weight: 600;
      box-shadow: var(--shadow-xs);
    }

    .hint-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      border: 1px solid var(--border);
      background: #ffffff;
      color: var(--ink-muted);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 500;
      padding: 4px 9px;
      border-radius: 9999px;
      cursor: pointer;
      transition: all 120ms ease;
      white-space: nowrap;
    }

    .hint-btn:hover:not(:disabled) {
      border-color: var(--border-strong);
      color: var(--ink);
    }

    .hint-btn.active {
      background: #eef2ff;
      border-color: #c7d2fe;
      color: #4338ca;
    }

    .hint-btn:disabled {
      cursor: not-allowed;
      opacity: 0.56;
    }

    .hint-btn:disabled.active {
      opacity: 0.92;
    }

    /* Conditional Error Reason Row */
    .error-row {
      margin-top: 10px;
      padding: 8px 12px;
      border-radius: 10px;
      background: #fafafa;
      border: 1px dashed var(--border);
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .error-row[hidden] { display: none; }

    .error-row-label {
      font-size: 12px;
      color: var(--ink-muted);
      margin-right: 2px;
    }

    .err-pill {
      border: 1px solid var(--border);
      background: #ffffff;
      color: var(--ink-body);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 500;
      padding: 3px 10px;
      border-radius: 9999px;
      cursor: pointer;
      transition: all 120ms ease;
    }

    .err-pill:hover:not(:disabled) {
      border-color: var(--ink-muted);
      color: var(--ink);
    }

    .err-pill.active {
      background: var(--red-bg);
      border-color: var(--red-border);
      color: var(--red-ink);
      font-weight: 600;
    }

    .error-row.is-locked {
      cursor: not-allowed;
      opacity: 0.78;
    }

    .error-row.is-locked button:disabled {
      pointer-events: none;
    }

    .err-pill:disabled {
      cursor: not-allowed;
      opacity: 0.56;
    }

    .err-pill:disabled.active {
      opacity: 0.94;
    }

    /* Expanded Exercise Detail */
    .ex-detail {
      margin-top: 12px;
      padding: 14px 16px;
      border-radius: 12px;
      background: var(--surface);
      border: 1px solid #eef0f4;
      display: none;
      flex-direction: column;
      gap: 10px;
      font-size: 13px;
      color: var(--ink-body);
    }

    .ex-row.expanded .ex-detail {
      display: flex;
    }

    .ex-full-prompt {
      color: var(--ink);
      line-height: 1.65;
      white-space: pre-wrap;
    }

    .ex-options {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding-left: 4px;
      font-size: 13px;
      color: var(--ink-body);
    }

    .ex-solution-box {
      margin-top: 4px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 12.5px;
      line-height: 1.6;
    }

    .ex-sol-label {
      font-weight: 600;
      color: var(--ink);
      margin-right: 4px;
    }

    /* Reflection & Weak Nodes */
    .card-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
    }

    .card-title {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
      color: var(--ink);
    }

    .opt-tag {
      font-size: 11.5px;
      color: var(--ink-faint);
      background: var(--surface);
      padding: 2px 8px;
      border-radius: 9999px;
      border: 1px solid var(--border);
    }

    .reflection-area {
      width: 100%;
      min-height: 84px;
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      font-family: inherit;
      font-size: 13.5px;
      line-height: 1.6;
      resize: vertical;
      transition: background 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
    }

    .reflection-area::placeholder {
      color: var(--ink-faint);
    }

    .reflection-area:focus {
      outline: none;
      background: #ffffff;
      border-color: var(--ink);
      box-shadow: 0 0 0 3px rgba(17, 24, 39, 0.06);
    }

    .reflection-area:disabled {
      opacity: 0.7;
      cursor: not-allowed;
    }

    .weak-picker-label {
      margin: 16px 0 9px;
      font-size: 13px;
      font-weight: 500;
      color: var(--ink-body);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .weak-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
    }

    .weak-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      border-radius: 9999px;
      border: 1px solid var(--border);
      background: #ffffff;
      color: var(--ink-body);
      font-family: inherit;
      font-size: 12.5px;
      cursor: pointer;
      transition: all 130ms ease;
    }

    .weak-pill:hover:not(:disabled) {
      border-color: var(--border-strong);
      background: var(--surface);
      color: var(--ink);
    }

    .weak-pill.selected {
      background: var(--red-bg);
      border-color: var(--red-border);
      color: var(--red-ink);
      font-weight: 500;
    }

    .weak-pill.in-round {
      border-color: #d1d5db;
    }

    .weak-pill.selected.in-round {
      border-color: var(--red-border);
    }

    .weak-pills.is-locked {
      cursor: not-allowed;
    }

    .weak-pills.is-locked .weak-pill:disabled {
      pointer-events: none;
    }

    .weak-pill:disabled {
      cursor: not-allowed;
      opacity: 0.58;
    }

    .weak-pill:disabled.selected {
      opacity: 0.92;
    }

    .submit-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-top: 20px;
      padding-top: 16px;
      border-top: 1px solid #f3f4f6;
      flex-wrap: wrap;
    }

    .submit-hint {
      font-size: 12.5px;
      color: var(--ink-muted);
    }

    .btn-submit {
      height: 38px;
      padding: 0 20px;
      font-size: 13.5px;
      font-weight: 600;
    }

    /* Diagnosis Feedback Card */
    .diag-card {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 20px 24px;
      box-shadow: var(--shadow-xs);
    }

    .diag-card[hidden] { display: none; }

    .diag-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 14px;
    }

    .diag-deltas {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-bottom: 14px;
    }

    .delta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
      border-radius: 10px;
      background: var(--surface);
      border: 1px solid #f1f5f9;
      flex-wrap: wrap;
    }

    .delta-name {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--ink);
    }

    .delta-flow {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 12px;
      color: var(--ink-muted);
    }

    .delta-score {
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      color: var(--ink-body);
      margin-left: 6px;
    }

    .diag-notes {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .diag-note-item {
      padding: 9px 12px;
      border-radius: 10px;
      background: #f8fafc;
      border: 1px solid #eef2f6;
      font-size: 13px;
      color: var(--ink-body);
      line-height: 1.55;
    }

    .practice-empty {
      background: #ffffff;
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 48px 24px;
      text-align: center;
      color: var(--ink-muted);
    }

    .practice-empty h3 {
      margin: 0 0 8px;
      font-size: 16px;
      color: var(--ink);
    }

    .practice-empty p {
      margin: 0 0 18px;
      font-size: 13.5px;
    }
  </style>
</head>
<body>
  <header class="topbar" aria-label="${escapeHtml(params.title)}">
    <h1 class="sr-only">${escapeHtml(params.title)}</h1>

    <div class="topbar-left">
      <div class="project-select-wrap">
        <select id="project-select" class="project-select" aria-label="切换当前课程"></select>
        <span class="project-select-caret" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
        </span>
      </div>
      <button id="topbar-new-task-btn" class="btn-new-task" type="button" title="开始新的学习专题">+ 新专题</button>
    </div>

    <nav class="segmented-nav" role="tablist" aria-label="页面切换">
      <button id="tab-tasks" class="seg-tab" role="tab" aria-selected="false" type="button">
        <span>我的课程</span>
        <span id="tasks-count-badge" class="tab-badge">0</span>
      </button>
      <button id="tab-graph" class="seg-tab active" role="tab" aria-selected="true" type="button">知识地图</button>
      <button id="tab-practice" class="seg-tab" role="tab" aria-selected="false" type="button">
        <span>做题与对答案</span>
        <span id="practice-pending-dot" class="pending-dot" hidden title="有一套题待完成"></span>
      </button>
    </nav>

    <div class="topbar-right">
      <button id="refresh-btn" class="btn-ghost btn-icon-only" type="button" title="刷新最新进度" aria-label="刷新最新进度">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><polyline points="21 3 21 8 16 8"/></svg>
      </button>
      <button id="send-agent-btn" class="btn-primary" type="button">找老师继续</button>
    </div>
  </header>

  <div id="error-banner" class="error-banner" role="alert" hidden></div>
  <div id="toast" class="toast" role="status" aria-live="polite"></div>

  <main class="stage">
    <!-- VIEW 0: My Courses -->
    <section id="view-tasks" class="view-pane tasks-view" hidden aria-label="我的课程">
      <div class="tasks-inner">
        <div class="tasks-header">
          <div>
            <h2 class="tasks-heading">我的课程</h2>
            <div id="tasks-summary" class="tasks-summary">学习中 0 门 · 准备中 0 门 · 已通关 0 门</div>
          </div>
          <button id="board-new-task-btn" class="btn-primary" type="button">+ 开始新专题</button>
        </div>
        <div id="tasks-grid" class="tasks-grid"></div>
      </div>
    </section>

    <!-- VIEW 1: Interactive Knowledge Map -->
    <section id="view-graph" class="view-pane graph-view" aria-label="知识地图">
      <div id="filter-bar" class="filter-bar" role="group" aria-label="按掌握情况筛选">
        <button class="filter-pill active" data-filter="all" type="button">全部 <span class="count" id="cnt-all">0</span></button>
        <button class="filter-pill" data-filter="red" type="button"><span class="dot dot-red"></span>薄弱 <span class="count" id="cnt-red">0</span></button>
        <button class="filter-pill" data-filter="yellow" type="button"><span class="dot dot-yellow"></span>待巩固 <span class="count" id="cnt-yellow">0</span></button>
        <button class="filter-pill" data-filter="untested" type="button"><span class="dot dot-untested"></span>还没学 <span class="count" id="cnt-untested">0</span></button>
        <button class="filter-pill" data-filter="green" type="button"><span class="dot dot-green"></span>已学会 <span class="count" id="cnt-green">0</span></button>
      </div>

      <svg id="dag-svg" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <filter id="card-shadow" x="-12%" y="-16%" width="124%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#0f172a" flood-opacity="0.06" />
          </filter>
          <marker id="arrow-default" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="#cbd5e1" />
          </marker>
          <marker id="arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="#111827" />
          </marker>
        </defs>
        <g id="dag-viewport">
          <g id="dag-edges-layer"></g>
          <g id="dag-nodes-layer"></g>
        </g>
      </svg>

      <div id="canvas-empty" class="canvas-empty" hidden>
        <h3>还没有知识地图</h3>
        <p>点左上角「+ 新专题」添加你想学的章节，老师会帮你梳理知识地图并讲清核心公式。</p>
      </div>

      <div id="zoom-bar" class="zoom-bar" aria-label="画布缩放控制">
        <button id="zoom-out-btn" class="zoom-btn" type="button" title="缩小">−</button>
        <span id="zoom-label" class="zoom-label">100%</span>
        <button id="zoom-in-btn" class="zoom-btn" type="button" title="放大">+</button>
        <span class="zoom-divider"></span>
        <button id="zoom-fit-btn" class="zoom-btn" type="button" title="居中显示全图">居中显示</button>
      </div>

      <aside id="frontier-card" class="frontier-card" hidden>
        <div class="frontier-head">
          <span class="frontier-title">接下来先攻克</span>
          <span id="frontier-sub" class="frontier-sub">按顺序逐个突破</span>
        </div>
        <div id="frontier-items" class="frontier-items"></div>
        <button id="go-practice-btn" class="frontier-cta" type="button">去做这一套题 →</button>
      </aside>

      <aside id="node-drawer" class="node-drawer" aria-label="考点详情">
        <div class="drawer-head">
          <div>
            <div id="drawer-badges" class="drawer-badges"></div>
            <h2 id="drawer-title" class="drawer-title"></h2>
          </div>
          <button id="drawer-close-btn" class="drawer-close" type="button" aria-label="关闭详情">×</button>
        </div>
        <div id="drawer-body" class="drawer-body"></div>
      </aside>
    </section>

    <!-- VIEW 2: Practice & Answer Check -->
    <section id="view-practice" class="view-pane practice-view" hidden aria-label="做题与对答案">
      <div class="practice-inner">
        <div id="practice-empty" class="practice-empty" hidden>
          <h3>还没有新试卷</h3>
          <p>点下面按钮，老师会根据你的薄弱考点出一套练习卷，包含题目卷和答案解析两份 PDF。</p>
          <button id="empty-agent-btn" class="btn-primary" type="button">让老师出一套题</button>
        </div>

        <div id="practice-content" hidden style="display:flex;flex-direction:column;gap:18px;">
          <!-- Step 1: Download & Practice -->
          <div class="p-card">
            <div class="round-header">
              <div>
                <h2 id="round-title" class="round-title"></h2>
                <div id="round-meta" class="round-meta"></div>
              </div>
              <span id="round-status-pill" class="pill pill-yellow">待完成</span>
            </div>
            <div id="round-topics" class="topic-pills"></div>
            <div class="step-divider">
              <div class="step-head">
                <span class="step-num">1</span>
                <h3 class="step-title">下载试卷并独立完成</h3>
              </div>
              <div id="pdf-grid" class="pdf-grid" style="margin-top:12px;"></div>
            </div>
          </div>

          <!-- Step 2: Check Answers -->
          <div class="p-card-flush">
            <div class="list-head">
              <div class="step-head">
                <span class="step-num">2</span>
                <span class="step-title">点选每题对错</span>
                <span id="practice-locked-badge" class="pill pill-green" hidden>已交卷 · 只读</span>
              </div>
              <span id="live-tally" class="live-tally"></span>
            </div>
            <div id="practice-locked-banner" class="locked-banner" hidden>
              <span id="practice-locked-text" class="locked-banner-text">本套题已交卷并计入知识地图，当前为只读记录。</span>
              <button id="locked-next-round-btn" class="btn-secondary locked-banner-btn" type="button">让老师出下一套题</button>
            </div>
            <div id="exercise-list"></div>
          </div>

          <!-- Step 3: Reflection & One-Click Submit -->
          <div class="p-card">
            <div class="card-title-row">
              <div class="step-head">
                <span class="step-num">3</span>
                <h3 class="step-title">写一句感受并交卷</h3>
              </div>
              <span class="opt-tag">选填</span>
            </div>
            <textarea id="reflection-input" class="reflection-area" placeholder="哪里卡壳了、哪个公式心里没底？随便写两句，不写也可以"></textarea>
            <div class="weak-picker-label">
              <span>觉得这些点还没吃透（可选）</span>
              <span id="weak-selected-count" style="font-size:12px;color:var(--ink-faint);">未选择</span>
            </div>
            <div id="weak-pills" class="weak-pills"></div>
            <div class="submit-bar">
              <span id="submit-hint" class="submit-hint">交卷后会自动更新知识地图，并把成绩发给老师点评</span>
              <div class="submit-actions">
                <button id="save-only-btn" class="btn-secondary" type="button">仅保存成绩</button>
                <button id="submit-round-btn" class="btn-primary btn-submit" type="button">交卷，让老师点评并出下一套题</button>
              </div>
            </div>
          </div>

          <!-- Score & Mastery Feedback Card -->
          <div id="diagnosis-output" class="diag-card" hidden></div>
        </div>
      </div>
    </section>
  </main>

  <!-- Start New Topic Modal -->
  <div id="new-task-modal" class="modal-backdrop" hidden role="dialog" aria-modal="true" aria-labelledby="new-task-modal-title">
    <div class="modal-dialog">
      <div class="modal-head">
        <h2 id="new-task-modal-title" class="modal-title">开始新专题</h2>
        <button id="modal-close-btn" class="drawer-close" type="button" aria-label="关闭弹窗">×</button>
      </div>
      <div class="modal-body">
        <div id="new-task-error" class="form-error" hidden></div>
        <div class="form-field">
          <label class="form-label" for="new-task-subject">科目 <span class="form-req">*</span></label>
          <input id="new-task-subject" class="form-input" type="text" placeholder="例如：高中数学、大学物理" autocomplete="off" />
        </div>
        <div class="form-field">
          <label class="form-label" for="new-task-title">章节或专题 <span class="form-req">*</span></label>
          <input id="new-task-title" class="form-input" type="text" placeholder="例如：导数与单调性、第5章 机械波" autocomplete="off" />
        </div>
        <div class="form-field">
          <label class="form-label" for="new-task-materials">课本或 PPT 路径（选填）</label>
          <textarea id="new-task-materials" class="form-textarea" rows="3" placeholder="例如：D:\\course\\chapter5.pdf&#10;D:\\course\\slides.pptx"></textarea>
          <div class="form-hint">有本地 PDF/PPT 可贴路径，不填也能直接按章节学</div>
        </div>
      </div>
      <div class="modal-footer">
        <button id="modal-create-only-btn" class="btn-text-link" type="button">先加入课程列表</button>
        <button id="modal-create-agent-btn" class="btn-primary" type="button">开始学习</button>
      </div>
    </div>
  </div>

  <script>
    (function () {
      const API_PREFIX = ${safeJsonForScript(cleanPrefix)};
      let currentProjectId = ${safeJsonForScript(initialProjectId)};
      let projectsList = [];
      let workspaceDataDir = '';
      let currentPayload = null;
      let lastSubmitResult = null;
      let activeView = 'graph';
      let hasExplicitHash = false;
      let activeFilter = 'all';
      let selectedNodeId = null;
      let hoveredNodeId = null;
      let confirmDeleteId = null;
      let confirmDeleteTimer = null;

      // Per-round interactive form state
      let exerciseState = {};
      let selectedWeakNodes = new Set();

      // Graph layout & transform state
      const CARD_W = 224;
      const CARD_H = 80;
      const COL_GAP = 80;
      const ROW_GAP = 18;
      let graphModel = null;
      let transform = { x: 40, y: 40, scale: 1 };
      let isDragging = false;
      let dragMoved = false;
      let dragStart = { x: 0, y: 0, tx: 0, ty: 0 };

      const STATUS_META = {
        green: { label: '已学会', color: '#16a34a', pillClass: 'pill-green' },
        yellow: { label: '待巩固', color: '#d97706', pillClass: 'pill-yellow' },
        red: { label: '薄弱', color: '#dc2626', pillClass: 'pill-red' },
        untested: { label: '还没学', color: '#94a3b8', pillClass: 'pill-untested' },
      };

      const KIND_LABELS = {
        concept: '概念',
        theorem: '定理',
        method: '方法',
        pattern: '题型',
      };

      const QTYPE_LABELS = {
        single_choice: '单选',
        multi_choice: '多选',
        fill_blank: '填空',
        short_answer: '简答',
        calculation: '计算',
        proof: '证明',
      };

      const OUTCOME_OPTIONS = [
        { value: 'correct', label: '做对了' },
        { value: 'partial', label: '半对' },
        { value: 'incorrect', label: '做错了' },
        { value: 'skipped', label: '没做' },
      ];

      const ERROR_OPTIONS = [
        { value: 'concept_gap', label: '概念没懂' },
        { value: 'method_choice', label: '不会下手' },
        { value: 'calculation', label: '算错了' },
        { value: 'careless', label: '粗心看错' },
        { value: 'time_limit', label: '时间不够' },
      ];

      function esc(value) {
        return String(value == null ? '' : value)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      // DOM refs
      const projectSelect = document.getElementById('project-select');
      const errorBanner = document.getElementById('error-banner');
      const toastEl = document.getElementById('toast');
      const tabTasks = document.getElementById('tab-tasks');
      const tasksCountBadge = document.getElementById('tasks-count-badge');
      const tabGraph = document.getElementById('tab-graph');
      const tabPractice = document.getElementById('tab-practice');
      const practicePendingDot = document.getElementById('practice-pending-dot');
      const viewTasks = document.getElementById('view-tasks');
      const viewGraph = document.getElementById('view-graph');
      const viewPractice = document.getElementById('view-practice');
      const tasksSummaryEl = document.getElementById('tasks-summary');
      const tasksGridEl = document.getElementById('tasks-grid');
      const topbarNewTaskBtn = document.getElementById('topbar-new-task-btn');
      const boardNewTaskBtn = document.getElementById('board-new-task-btn');
      const newTaskModal = document.getElementById('new-task-modal');
      const modalCloseBtn = document.getElementById('modal-close-btn');
      const newTaskError = document.getElementById('new-task-error');
      const newTaskSubject = document.getElementById('new-task-subject');
      const newTaskTitle = document.getElementById('new-task-title');
      const newTaskMaterials = document.getElementById('new-task-materials');
      const modalCreateOnlyBtn = document.getElementById('modal-create-only-btn');
      const modalCreateAgentBtn = document.getElementById('modal-create-agent-btn');

      const filterBar = document.getElementById('filter-bar');
      const zoomBar = document.getElementById('zoom-bar');
      const dagSvg = document.getElementById('dag-svg');
      const dagViewport = document.getElementById('dag-viewport');
      const dagEdgesLayer = document.getElementById('dag-edges-layer');
      const dagNodesLayer = document.getElementById('dag-nodes-layer');
      const canvasEmpty = document.getElementById('canvas-empty');
      const zoomLabel = document.getElementById('zoom-label');
      const frontierCard = document.getElementById('frontier-card');
      const frontierItems = document.getElementById('frontier-items');
      const frontierSub = document.getElementById('frontier-sub');
      const goPracticeBtn = document.getElementById('go-practice-btn');
      const nodeDrawer = document.getElementById('node-drawer');
      const drawerBadges = document.getElementById('drawer-badges');
      const drawerTitle = document.getElementById('drawer-title');
      const drawerBody = document.getElementById('drawer-body');

      const practiceEmpty = document.getElementById('practice-empty');
      const practiceContent = document.getElementById('practice-content');
      const roundTitleEl = document.getElementById('round-title');
      const roundMetaEl = document.getElementById('round-meta');
      const roundStatusPill = document.getElementById('round-status-pill');
      const roundTopicsEl = document.getElementById('round-topics');
      const pdfGridEl = document.getElementById('pdf-grid');
      const liveTallyEl = document.getElementById('live-tally');
      const practiceLockedBadge = document.getElementById('practice-locked-badge');
      const practiceLockedBanner = document.getElementById('practice-locked-banner');
      const practiceLockedText = document.getElementById('practice-locked-text');
      const lockedNextRoundBtn = document.getElementById('locked-next-round-btn');
      const exerciseListEl = document.getElementById('exercise-list');
      const reflectionInput = document.getElementById('reflection-input');
      const weakPillsEl = document.getElementById('weak-pills');
      const weakSelectedCountEl = document.getElementById('weak-selected-count');
      const saveOnlyBtn = document.getElementById('save-only-btn');
      const submitRoundBtn = document.getElementById('submit-round-btn');
      const submitHintEl = document.getElementById('submit-hint');
      const diagnosisOutput = document.getElementById('diagnosis-output');
      const sendAgentBtn = document.getElementById('send-agent-btn');
      const emptyAgentBtn = document.getElementById('empty-agent-btn');

      let toastTimer = null;
      function showToast(msg) {
        toastEl.textContent = msg;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
      }

      function showError(message) {
        errorBanner.textContent = message;
        errorBanner.hidden = false;
      }

      function clearError() {
        errorBanner.textContent = '';
        errorBanner.hidden = true;
      }

      function setView(viewName, syncHash) {
        if (viewName === 'tasks' || viewName === 'practice' || viewName === 'graph') {
          activeView = viewName;
        } else {
          activeView = 'graph';
        }
        const isTasks = activeView === 'tasks';
        const isGraph = activeView === 'graph';
        const isPractice = activeView === 'practice';

        viewTasks.hidden = !isTasks;
        viewGraph.hidden = !isGraph;
        viewPractice.hidden = !isPractice;

        tabTasks.classList.toggle('active', isTasks);
        tabTasks.setAttribute('aria-selected', String(isTasks));
        tabGraph.classList.toggle('active', isGraph);
        tabGraph.setAttribute('aria-selected', String(isGraph));
        tabPractice.classList.toggle('active', isPractice);
        tabPractice.setAttribute('aria-selected', String(isPractice));

        if (syncHash !== false && typeof history !== 'undefined' && history.replaceState) {
          const targetHash = isTasks ? '#tasks' : (isPractice ? '#practice' : '#graph');
          if (window.location.hash !== targetHash) {
            history.replaceState(null, '', targetHash);
          }
        }
        if (isGraph && graphModel) {
          requestAnimationFrame(() => fitToView());
        }
      }

      function initViewFromHash() {
        const h = (window.location.hash || '').toLowerCase();
        if (h === '#tasks' || h === '#board') {
          hasExplicitHash = true;
          setView('tasks', false);
        } else if (h === '#practice' || h === '#exercises') {
          hasExplicitHash = true;
          setView('practice', false);
        } else if (h === '#graph') {
          hasExplicitHash = true;
          setView('graph', false);
        } else {
          hasExplicitHash = false;
          setView('graph', false);
        }
      }

      function formatTimeShort(iso) {
        if (!iso) return '刚刚';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16).replace('T', ' ');
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        return y + '-' + m + '-' + day + ' ' + hh + ':' + mm;
      }

      function buildInitAgentPrompt(task) {
        const pid = task.projectId || currentProjectId || '';
        const subject = task.subject || '未指定学科';
        const title = task.title || pid;
        const paths = Array.isArray(task.materialPaths) ? task.materialPaths.filter(Boolean) : [];
        const dirHint = task.projectDir || (workspaceDataDir ? (workspaceDataDir + '/' + pid) : pid);
        const lines = [
          '请为我启动一个新的 WHK-DAG 学习任务，并严格按照 whk-dag-tutor 技能执行完整导学流程：',
          '- 任务 ID（projectId）：' + pid,
          '- 数据存放目录：' + dirHint,
          '- 学科：' + subject,
          '- 专题/章节：' + title,
        ];
        if (paths.length > 0) {
          lines.push('- 学习材料路径：');
          for (const p of paths) {
            lines.push('  - ' + p);
          }
        } else {
          lines.push('- 学习材料路径：暂未指定本地文件（如有需要请先向我确认教材或讲义范围，或按该专题标准教学大纲建图）。');
        }
        lines.push(
          '',
          '请依次完成：',
          '1. 预处理学习材料并构建知识点/做题方法 DAG，调用 whk_save_dag 保存至上述 projectId 并生成可视化视图；',
          '2. 在进入做题前，先按拓扑序为我精讲本次 DAG 的重要定义与核心公式（说明适用条件、符号含义、直观理解与易错点）；',
          '3. 确认我理解后，调用 whk_topo_next 与 whk_create_round 出第 1 轮约 10 题，生成试题卷与解析卷双 PDF 供我作答。'
        );
        return lines.join('\\n');
      }

      function renderInitGuideCardHtml(taskMeta) {
        const subject = (taskMeta && taskMeta.subject) || '新专题';
        const title = (taskMeta && taskMeta.title) || '未命名专题';
        const paths = (taskMeta && Array.isArray(taskMeta.materialPaths)) ? taskMeta.materialPaths.filter(Boolean) : [];
        const materialsHtml = paths.length > 0
          ? '<div class="init-guide-materials">' +
              '<div class="init-guide-materials-label">已添加的课本 / PPT（' + paths.length + '）</div>' +
              paths.map((p) => '<div class="init-guide-material-item">' + esc(p) + '</div>').join('') +
            '</div>'
          : '<div class="init-guide-materials"><div class="init-guide-materials-label">学习材料</div><div style="font-size:12.5px;color:var(--ink-muted);">未添加本地文件，老师会直接按这一章的标准考点带你学。</div></div>';

        return (
          '<div class="init-guide-card">' +
            '<div class="init-guide-badges">' +
              '<span class="pill pill-untested"><span class="dot dot-untested"></span>准备中</span>' +
              '<span class="pill pill-neutral">' + esc(subject) + '</span>' +
            '</div>' +
            '<h3 class="init-guide-title">' + esc(title) + '</h3>' +
            '<p class="init-guide-desc">这个专题已经建好啦，还没有生成知识地图。点下面按钮，老师会先帮你梳理知识点、精讲核心定义和公式，再出第一套练习题。</p>' +
            materialsHtml +
            '<div class="init-guide-actions">' +
              '<button type="button" class="btn-primary" data-init-agent-trigger="1">开始学习</button>' +
              '<button type="button" class="btn-secondary" data-goto-tasks="1">返回我的课程</button>' +
            '</div>' +
          '</div>'
        );
      }

      function renderTasksBoard() {
        tasksCountBadge.textContent = String(projectsList.length);
        let inProgressCount = 0;
        let initCount = 0;
        let allGreenCount = 0;
        for (const p of projectsList) {
          const st = p.status || (p.hasDag === false ? 'initializing' : (p.progress && p.progress.allGreen && p.progress.total > 0 ? 'all_green' : 'in_progress'));
          if (st === 'initializing') initCount += 1;
          else if (st === 'all_green') allGreenCount += 1;
          else inProgressCount += 1;
        }
        tasksSummaryEl.textContent =
          '学习中 ' + inProgressCount + ' 门 · 准备中 ' + initCount + ' 门 · 已通关 ' + allGreenCount + ' 门';

        const cardsHtml = projectsList.map((p) => {
          const isActive = p.projectId === currentProjectId;
          const status = p.status || (p.hasDag === false ? 'initializing' : (p.progress && p.progress.allGreen && p.progress.total > 0 ? 'all_green' : 'in_progress'));
          const prog = p.progress || { total: 0, green: 0, yellow: 0, red: 0, untested: 0 };
          const total = Math.max(1, prog.total || 0);
          const statusPillHtml = status === 'all_green'
            ? '<span class="pill pill-green"><span class="dot dot-green"></span>已通关</span>'
            : (status === 'initializing'
              ? '<span class="pill pill-untested"><span class="dot dot-untested"></span>准备中</span>'
              : '<span class="pill pill-yellow"><span class="dot dot-yellow"></span>学习中</span>');

          const progressHtml = status === 'initializing'
            ? '<div class="task-progress-wrap">' +
                '<div class="task-progress-bar"><span class="micro-seg seg-untested" style="width:100%"></span></div>' +
                '<div class="task-progress-meta"><span>点「开始学习」让老师带你梳理知识点</span></div>' +
              '</div>'
            : '<div class="task-progress-wrap">' +
                '<div class="task-progress-bar">' +
                  '<span class="micro-seg seg-green" style="width:' + ((prog.green || 0) / total * 100).toFixed(1) + '%"></span>' +
                  '<span class="micro-seg seg-yellow" style="width:' + ((prog.yellow || 0) / total * 100).toFixed(1) + '%"></span>' +
                  '<span class="micro-seg seg-red" style="width:' + ((prog.red || 0) / total * 100).toFixed(1) + '%"></span>' +
                  '<span class="micro-seg seg-untested" style="width:' + ((prog.untested || 0) / total * 100).toFixed(1) + '%"></span>' +
                '</div>' +
                '<div class="task-progress-meta"><span>已学会 ' + (prog.green || 0) + ' / ' + (prog.total || 0) + ' 个考点 · 已练 ' + (p.roundCount || 0) + ' 轮</span></div>' +
              '</div>';

          const isConfirmingDel = confirmDeleteId === p.projectId;
          const leftActionsHtml = status === 'initializing'
            ? '<button type="button" class="task-btn task-btn-primary" data-task-action="init-agent" data-pid="' + esc(p.projectId) + '">开始学习</button>'
            : '<button type="button" class="task-btn task-btn-primary" data-task-action="practice" data-pid="' + esc(p.projectId) + '">做题</button>' +
              '<button type="button" class="task-btn" data-task-action="graph" data-pid="' + esc(p.projectId) + '">看地图</button>';

          return (
            '<article class="task-card' + (isActive ? ' active' : '') + '" data-task-card="' + esc(p.projectId) + '">' +
              '<div class="task-card-top">' +
                '<span class="pill pill-neutral">' + esc(p.subject || '未分类') + '</span>' +
                statusPillHtml +
              '</div>' +
              '<div>' +
                '<h3 class="task-card-title">' + esc(p.title || '未命名专题') + '</h3>' +
              '</div>' +
              progressHtml +
              '<div class="task-card-actions">' +
                '<div class="task-card-actions-left">' + leftActionsHtml + '</div>' +
                '<button type="button" class="task-btn task-btn-danger' + (isConfirmingDel ? ' confirming' : '') + '" data-task-action="delete" data-pid="' + esc(p.projectId) + '">' + (isConfirmingDel ? '确认删除' : '删除') + '</button>' +
              '</div>' +
            '</article>'
          );
        }).join('');

        const newCardHtml =
          '<button type="button" class="task-card-new" data-task-action="open-new-modal">' +
            '<span class="task-card-new-icon">+</span>' +
            '<span class="task-card-new-title">开始新专题</span>' +
            '<span class="task-card-new-desc">添加一门新的科目或章节</span>' +
          '</button>';

        tasksGridEl.innerHTML = cardsHtml + newCardHtml;
      }

      function updateFilterCounts(prog, isInitializing) {
        if (isInitializing || !prog) {
          document.getElementById('cnt-all').textContent = '0';
          document.getElementById('cnt-red').textContent = '0';
          document.getElementById('cnt-yellow').textContent = '0';
          document.getElementById('cnt-untested').textContent = '0';
          document.getElementById('cnt-green').textContent = '0';
          return;
        }
        document.getElementById('cnt-all').textContent = String(prog.total || 0);
        document.getElementById('cnt-red').textContent = String(prog.red || 0);
        document.getElementById('cnt-yellow').textContent = String(prog.yellow || 0);
        document.getElementById('cnt-untested').textContent = String(prog.untested || 0);
        document.getElementById('cnt-green').textContent = String(prog.green || 0);
      }

      function wrapTitle(text, maxUnits, maxLines) {
        const chars = Array.from(String(text || ''));
        const lines = [];
        let cur = '';
        let units = 0;
        for (let i = 0; i < chars.length; i += 1) {
          const ch = chars[i];
          const w = ch.charCodeAt(0) > 127 ? 1 : 0.56;
          if (units + w > maxUnits && cur.length > 0) {
            if (lines.length + 1 >= maxLines) {
              lines.push(cur.slice(0, Math.max(1, cur.length - 1)) + '…');
              return lines;
            }
            lines.push(cur);
            cur = ch;
            units = w;
          } else {
            cur += ch;
            units += w;
          }
        }
        if (cur) lines.push(cur);
        return lines;
      }

      function buildGraphLayout(dag, nextNodes) {
        const nodes = (dag && Array.isArray(dag.nodes)) ? dag.nodes : [];
        const edges = (dag && Array.isArray(dag.edges)) ? dag.edges : [];
        const nodeMap = new Map();
        const parentsMap = new Map();
        const childrenMap = new Map();
        const inDeg = new Map();

        for (const n of nodes) {
          nodeMap.set(n.id, n);
          parentsMap.set(n.id, []);
          childrenMap.set(n.id, []);
          inDeg.set(n.id, 0);
        }

        const validEdges = [];
        for (const e of edges) {
          if (!nodeMap.has(e.from) || !nodeMap.has(e.to)) continue;
          validEdges.push(e);
          childrenMap.get(e.from).push(e.to);
          parentsMap.get(e.to).push(e.from);
          inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1);
        }

        // Longest-path topological layering
        const layerMap = new Map();
        const queue = [];
        for (const n of nodes) {
          if ((inDeg.get(n.id) || 0) === 0) {
            layerMap.set(n.id, 0);
            queue.push(n.id);
          }
        }
        const remainingIn = new Map(inDeg);
        let head = 0;
        while (head < queue.length) {
          const u = queue[head++];
          const uLayer = layerMap.get(u) || 0;
          for (const v of childrenMap.get(u) || []) {
            const nextL = Math.max(layerMap.get(v) || 0, uLayer + 1);
            layerMap.set(v, nextL);
            const deg = (remainingIn.get(v) || 1) - 1;
            remainingIn.set(v, deg);
            if (deg === 0) queue.push(v);
          }
        }
        for (const n of nodes) {
          if (!layerMap.has(n.id)) layerMap.set(n.id, 0);
        }

        const layers = [];
        for (const n of nodes) {
          const l = layerMap.get(n.id) || 0;
          while (layers.length <= l) layers.push([]);
          layers[l].push(n);
        }

        // Barycenter ordering to minimize edge crossings
        const orderIndex = new Map();
        if (layers[0]) {
          layers[0].forEach((n, idx) => orderIndex.set(n.id, idx));
        }
        for (let l = 1; l < layers.length; l += 1) {
          layers[l].sort((a, b) => {
            const pa = parentsMap.get(a.id) || [];
            const pb = parentsMap.get(b.id) || [];
            const avgA = pa.length ? pa.reduce((s, id) => s + (orderIndex.get(id) || 0), 0) / pa.length : 0;
            const avgB = pb.length ? pb.reduce((s, id) => s + (orderIndex.get(id) || 0), 0) / pb.length : 0;
            return avgA - avgB;
          });
          layers[l].forEach((n, idx) => orderIndex.set(n.id, idx));
        }

        const maxColCount = layers.reduce((m, col) => Math.max(m, col.length), 1);
        const totalHeight = maxColCount * CARD_H + Math.max(0, maxColCount - 1) * ROW_GAP;
        const posMap = new Map();
        const padX = 28;
        const padY = 20;

        layers.forEach((col, colIdx) => {
          const colHeight = col.length * CARD_H + Math.max(0, col.length - 1) * ROW_GAP;
          const startY = padY + (totalHeight - colHeight) / 2;
          const x = padX + colIdx * (CARD_W + COL_GAP);
          col.forEach((n, rowIdx) => {
            const y = startY + rowIdx * (CARD_H + ROW_GAP);
            posMap.set(n.id, { x, y, cx: x + CARD_W / 2, cy: y + CARD_H / 2 });
          });
        });

        const totalWidth = padX * 2 + layers.length * CARD_W + Math.max(0, layers.length - 1) * COL_GAP;
        const frontierSet = new Set(((nextNodes && nextNodes.selected) || []).map((item) => item.nodeId));

        return {
          nodes,
          edges: validEdges,
          nodeMap,
          parentsMap,
          childrenMap,
          posMap,
          frontierSet,
          width: totalWidth,
          height: padY * 2 + totalHeight,
        };
      }

      function renderGraph() {
        const isInit = Boolean(currentPayload && currentPayload.hasDag === false && currentPayload.taskMeta);
        if (isInit) {
          dagEdgesLayer.innerHTML = '';
          dagNodesLayer.innerHTML = '';
          filterBar.hidden = true;
          zoomBar.hidden = true;
          frontierCard.hidden = true;
          canvasEmpty.innerHTML = renderInitGuideCardHtml(currentPayload.taskMeta);
          canvasEmpty.hidden = false;
          graphModel = null;
          return;
        }
        if (!currentPayload || !currentPayload.dag || !currentPayload.dag.nodes || currentPayload.dag.nodes.length === 0) {
          dagEdgesLayer.innerHTML = '';
          dagNodesLayer.innerHTML = '';
          filterBar.hidden = true;
          zoomBar.hidden = true;
          canvasEmpty.innerHTML =
            '<h3>还没有知识地图</h3>' +
            '<p>点左上角「+ 新专题」添加你想学的章节，老师会帮你梳理知识地图并讲清核心公式。</p>' +
            '<button type="button" class="btn-primary" style="margin-top:6px;" data-open-new-modal="1">+ 开始新专题</button>';
          canvasEmpty.hidden = false;
          frontierCard.hidden = true;
          graphModel = null;
          return;
        }
        filterBar.hidden = false;
        zoomBar.hidden = false;
        canvasEmpty.hidden = true;
        graphModel = buildGraphLayout(currentPayload.dag, currentPayload.nextNodes);

        const edgeParts = [];
        for (const e of graphModel.edges) {
          const p1 = graphModel.posMap.get(e.from);
          const p2 = graphModel.posMap.get(e.to);
          if (!p1 || !p2) continue;
          const x1 = p1.x + CARD_W;
          const y1 = p1.y + CARD_H / 2;
          const x2 = p2.x;
          const y2 = p2.y + CARD_H / 2;
          const dx = Math.max(36, (x2 - x1) * 0.5);
          const d = 'M ' + x1 + ' ' + y1 + ' C ' + (x1 + dx) + ' ' + y1 + ', ' + (x2 - dx) + ' ' + y2 + ', ' + (x2 - 3) + ' ' + y2;
          edgeParts.push(
            '<path class="dag-edge" data-from="' + esc(e.from) + '" data-to="' + esc(e.to) + '" d="' + d + '" marker-end="url(#arrow-default)" />'
          );
        }
        dagEdgesLayer.innerHTML = edgeParts.join('');

        const nodeParts = [];
        for (const n of graphModel.nodes) {
          const pos = graphModel.posMap.get(n.id);
          const status = (n.mastery && n.mastery.status) || 'untested';
          const sm = STATUS_META[status] || STATUS_META.untested;
          const kindLabel = KIND_LABELS[n.kind] || '知识';
          const scorePct = Math.round(((n.mastery && n.mastery.score) || 0) * 100);
          const isFrontier = graphModel.frontierSet.has(n.id);
          const lines = wrapTitle(n.title, 13.5, 2);
          const titleY = lines.length === 1 ? 31 : 24;
          const barW = CARD_W - 32;
          const fillW = status === 'untested' ? 0 : Math.max(6, Math.round(barW * Math.min(1, Math.max(0, (n.mastery && n.mastery.score) || 0))));
          const rightMeta = status === 'untested' ? '还没学' : (scorePct + '%');

          let textHtml = '<text x="22" y="' + titleY + '" font-size="13" font-weight="600" fill="#111827">';
          lines.forEach((line, idx) => {
            if (idx === 0) {
              textHtml += '<tspan x="22" dy="0">' + esc(line) + '</tspan>';
            } else {
              textHtml += '<tspan x="22" dy="16.5">' + esc(line) + '</tspan>';
            }
          });
          textHtml += '</text>';

          const frontierBadge = isFrontier
            ? '<rect x="' + (CARD_W - 54) + '" y="-8" width="46" height="17" rx="8.5" fill="#111827" />' +
              '<text x="' + (CARD_W - 31) + '" y="3.5" text-anchor="middle" font-size="9.5" font-weight="500" fill="#ffffff">优先学</text>'
            : '';

          nodeParts.push(
            '<g class="dag-node' + (isFrontier ? ' frontier-node' : '') + '" data-node-id="' + esc(n.id) + '" data-status="' + esc(status) + '" transform="translate(' + pos.x + ',' + pos.y + ')">' +
              '<rect class="dag-node-bg" x="0" y="0" width="' + CARD_W + '" height="' + CARD_H + '" rx="12" filter="url(#card-shadow)" />' +
              '<rect x="8" y="12" width="4" height="' + (CARD_H - 24) + '" rx="2" fill="' + sm.color + '" />' +
              frontierBadge +
              textHtml +
              '<rect x="22" y="53" width="34" height="16" rx="5" fill="#f3f4f6" />' +
              '<text x="39" y="64.5" text-anchor="middle" font-size="10.5" font-weight="500" fill="#6b7280">' + esc(kindLabel) + '</text>' +
              '<text x="' + (CARD_W - 14) + '" y="64.5" text-anchor="end" font-size="11" font-weight="500" fill="' + (status === 'untested' ? '#94a3b8' : sm.color) + '">' + esc(rightMeta) + '</text>' +
              '<rect x="22" y="73" width="' + barW + '" height="3" rx="1.5" fill="#f1f5f9" />' +
              (fillW > 0 ? '<rect x="22" y="73" width="' + fillW + '" height="3" rx="1.5" fill="' + sm.color + '" />' : '') +
            '</g>'
          );
        }
        dagNodesLayer.innerHTML = nodeParts.join('');

        // Bind node hover & click
        dagNodesLayer.querySelectorAll('.dag-node').forEach((el) => {
          const nid = el.getAttribute('data-node-id');
          el.addEventListener('mouseenter', () => {
            hoveredNodeId = nid;
            applyGraphHighlight();
          });
          el.addEventListener('mouseleave', () => {
            if (hoveredNodeId === nid) hoveredNodeId = null;
            applyGraphHighlight();
          });
          el.addEventListener('click', (ev) => {
            ev.stopPropagation();
            selectNode(nid);
          });
        });

        applyGraphHighlight();
        fitToView();
      }

      function collectLineage(focusId) {
        const upNodes = new Set();
        const downNodes = new Set();
        const upEdges = new Set();
        const downEdges = new Set();
        if (!graphModel || !focusId) return { upNodes, downNodes, upEdges, downEdges };

        const qUp = [focusId];
        while (qUp.length) {
          const cur = qUp.shift();
          for (const p of graphModel.parentsMap.get(cur) || []) {
            upEdges.add(p + '->' + cur);
            if (!upNodes.has(p)) {
              upNodes.add(p);
              qUp.push(p);
            }
          }
        }
        const qDown = [focusId];
        while (qDown.length) {
          const cur = qDown.shift();
          for (const c of graphModel.childrenMap.get(cur) || []) {
            downEdges.add(cur + '->' + c);
            if (!downNodes.has(c)) {
              downNodes.add(c);
              qDown.push(c);
            }
          }
        }
        return { upNodes, downNodes, upEdges, downEdges };
      }

      function applyGraphHighlight() {
        if (!graphModel) return;
        const focusId = hoveredNodeId || selectedNodeId;
        const lineage = collectLineage(focusId);

        dagNodesLayer.querySelectorAll('.dag-node').forEach((el) => {
          const nid = el.getAttribute('data-node-id');
          const st = el.getAttribute('data-status');
          el.classList.toggle('selected', nid === selectedNodeId);

          let dimmed = false;
          if (activeFilter !== 'all' && st !== activeFilter) {
            dimmed = true;
          }
          if (focusId) {
            const inLineage = nid === focusId || lineage.upNodes.has(nid) || lineage.downNodes.has(nid);
            if (!inLineage) dimmed = true;
          }
          el.classList.toggle('dimmed', dimmed);
        });

        dagEdgesLayer.querySelectorAll('.dag-edge').forEach((el) => {
          const key = el.getAttribute('data-from') + '->' + el.getAttribute('data-to');
          el.classList.remove('highlighted-up', 'highlighted-down', 'dimmed');
          el.setAttribute('marker-end', 'url(#arrow-default)');
          if (focusId) {
            if (lineage.upEdges.has(key)) {
              el.classList.add('highlighted-up');
              el.setAttribute('marker-end', 'url(#arrow-active)');
            } else if (lineage.downEdges.has(key)) {
              el.classList.add('highlighted-down');
              el.setAttribute('marker-end', 'url(#arrow-active)');
            } else {
              el.classList.add('dimmed');
            }
          } else if (activeFilter !== 'all') {
            el.classList.add('dimmed');
          }
        });
      }

      function applyTransform() {
        dagViewport.setAttribute(
          'transform',
          'translate(' + transform.x.toFixed(1) + ',' + transform.y.toFixed(1) + ') scale(' + transform.scale.toFixed(3) + ')'
        );
        zoomLabel.textContent = Math.round(transform.scale * 100) + '%';
      }

      function fitToView() {
        if (!graphModel) return;
        const rect = viewGraph.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const padTop = 64;
        const reserveBottom = !frontierCard.hidden ? 236 : 64;
        const padX = 28;
        const availW = Math.max(200, rect.width - padX * 2);
        const availH = Math.max(240, rect.height - padTop - reserveBottom);
        const scale = Math.min(availW / graphModel.width, availH / graphModel.height, 1.0);
        const clamped = Math.max(0.42, scale);
        transform.scale = clamped;
        transform.x = (rect.width - graphModel.width * clamped) / 2;
        transform.y = padTop + Math.max(0, (availH - graphModel.height * clamped) / 2);
        applyTransform();
      }

      function zoomBy(factor, cx, cy) {
        const rect = viewGraph.getBoundingClientRect();
        const originX = cx != null ? cx : rect.width / 2;
        const originY = cy != null ? cy : rect.height / 2;
        const nextScale = Math.min(2.2, Math.max(0.35, transform.scale * factor));
        const ratio = nextScale / transform.scale;
        transform.x = originX - (originX - transform.x) * ratio;
        transform.y = originY - (originY - transform.y) * ratio;
        transform.scale = nextScale;
        applyTransform();
      }

      function selectNode(nodeId) {
        if (!graphModel || !graphModel.nodeMap.has(nodeId)) {
          closeDrawer();
          return;
        }
        selectedNodeId = nodeId;
        const n = graphModel.nodeMap.get(nodeId);
        const m = n.mastery || {};
        const sm = STATUS_META[m.status] || STATUS_META.untested;
        const kindLabel = KIND_LABELS[n.kind] || '知识点';

        drawerBadges.innerHTML =
          '<span class="pill pill-neutral">' + esc(kindLabel) + '</span>' +
          '<span class="pill ' + sm.pillClass + '"><span class="dot dot-' + esc(m.status || 'untested') + '"></span>' + esc(sm.label) + '</span>' +
          (graphModel.frontierSet.has(n.id) ? '<span class="pill" style="background:#111827;color:#fff;">优先学</span>' : '');
        drawerTitle.textContent = n.title;

        const parents = (graphModel.parentsMap.get(n.id) || []).map((id) => graphModel.nodeMap.get(id)).filter(Boolean);
        const children = (graphModel.childrenMap.get(n.id) || []).map((id) => graphModel.nodeMap.get(id)).filter(Boolean);

        let html = '';
        if (n.description) {
          html += '<p class="drawer-desc">' + esc(n.description) + '</p>';
        }
        html +=
          '<div class="metric-grid">' +
            '<div class="metric-box"><div class="metric-val">' + Math.round((m.score || 0) * 100) + '%</div><div class="metric-lbl">掌握程度</div></div>' +
            '<div class="metric-box"><div class="metric-val">' + Math.round((m.confidence || 0) * 100) + '%</div><div class="metric-lbl">稳定度</div></div>' +
            '<div class="metric-box"><div class="metric-val">' + (m.attempts || 0) + ' 次</div><div class="metric-lbl">练过次数</div></div>' +
          '</div>';

        if (m.lastDiagnosis) {
          html +=
            '<div><div class="drawer-section-title">老师点评</div>' +
            '<div class="diag-quote">' + esc(m.lastDiagnosis) + '</div></div>';
        }

        if (Array.isArray(n.keyPoints) && n.keyPoints.length > 0) {
          html +=
            '<div><div class="drawer-section-title">核心要点</div>' +
            '<ul class="drawer-list">' +
            n.keyPoints.map((kp) => '<li>' + esc(kp) + '</li>').join('') +
            '</ul></div>';
        }

        if (Array.isArray(n.commonTraps) && n.commonTraps.length > 0) {
          html +=
            '<div><div class="drawer-section-title">常见易错坑</div>' +
            '<div class="trap-list">' +
            n.commonTraps.map((t) => '<div class="trap-item">' + esc(t) + '</div>').join('') +
            '</div></div>';
        }

        if (parents.length > 0) {
          html +=
            '<div><div class="drawer-section-title">前置基础（' + parents.length + '）</div>' +
            '<div class="rel-chips">' +
            parents.map((p) => '<button type="button" class="rel-chip" data-jump-node="' + esc(p.id) + '"><span class="dot dot-' + esc((p.mastery && p.mastery.status) || 'untested') + '"></span>' + esc(p.title) + '</button>').join('') +
            '</div></div>';
        }

        if (children.length > 0) {
          html +=
            '<div><div class="drawer-section-title">后续进阶（' + children.length + '）</div>' +
            '<div class="rel-chips">' +
            children.map((c) => '<button type="button" class="rel-chip" data-jump-node="' + esc(c.id) + '"><span class="dot dot-' + esc((c.mastery && c.mastery.status) || 'untested') + '"></span>' + esc(c.title) + '</button>').join('') +
            '</div></div>';
        }

        drawerBody.innerHTML = html;
        drawerBody.querySelectorAll('[data-jump-node]').forEach((btn) => {
          btn.addEventListener('click', () => selectNode(btn.getAttribute('data-jump-node')));
        });

        nodeDrawer.classList.add('open');
        frontierCard.classList.add('drawer-open');
        applyGraphHighlight();
      }

      function closeDrawer() {
        selectedNodeId = null;
        nodeDrawer.classList.remove('open');
        frontierCard.classList.remove('drawer-open');
        applyGraphHighlight();
      }

      function renderFrontierCard(nextNodes) {
        if (!nextNodes) {
          frontierCard.hidden = true;
          return;
        }
        frontierCard.hidden = false;
        if (nextNodes.allGreen) {
          frontierSub.textContent = '全部考点已通关';
          frontierItems.innerHTML =
            '<div style="padding:10px 12px;border-radius:10px;background:var(--green-bg);color:var(--green-ink);font-size:12.5px;">这一章的考点都已学会，点右上角「找老师继续」可以生成学习总结。</div>';
          goPracticeBtn.textContent = '查看最近做题记录 →';
          return;
        }
        const selected = (nextNodes.selected || []).slice(0, 4);
        frontierSub.textContent = '建议先学这 ' + selected.length + ' 个考点';
        frontierItems.innerHTML = selected.map((item) => (
          '<button type="button" class="frontier-item" data-focus-node="' + esc(item.nodeId) + '">' +
            '<div class="frontier-item-top">' +
              '<span class="frontier-item-name"><span class="dot dot-' + esc(item.status || 'untested') + '"></span><span>' + esc(item.title) + '</span></span>' +
              (item.suggestedQuestionCount ? '<span class="frontier-item-q">约 ' + item.suggestedQuestionCount + ' 题</span>' : '') +
            '</div>' +
            '<div class="frontier-item-reason">' + esc(item.reason || '') + '</div>' +
          '</button>'
        )).join('');
        frontierItems.querySelectorAll('[data-focus-node]').forEach((btn) => {
          btn.addEventListener('click', () => selectNode(btn.getAttribute('data-focus-node')));
        });
        goPracticeBtn.textContent = '去做这一套题 →';
      }

      function getOriginElement(target) {
        return target instanceof Element ? target : (target && target.parentElement ? target.parentElement : null);
      }

      function getExerciseKey(ex, idx) {
        return String((ex && ex.exerciseId != null && ex.exerciseId !== '') ? ex.exerciseId : ('ex_' + (idx + 1)));
      }

      function isRoundSubmitted(round) {
        return Boolean(
          round &&
          round.submission &&
          Array.isArray(round.submission.results) &&
          round.submission.results.length > 0
        );
      }

      // ===== VIEW 2: Practice & Assessment =====
      function renderPracticeView(latestRound) {
        const isInit = Boolean(currentPayload && currentPayload.hasDag === false && currentPayload.taskMeta);
        const hasRound = Boolean(!isInit && latestRound && Array.isArray(latestRound.exercises) && latestRound.exercises.length > 0);
        const alreadySubmitted = Boolean(hasRound && isRoundSubmitted(latestRound));
        practicePendingDot.hidden = !(hasRound && !alreadySubmitted);

        if (isInit) {
          practiceEmpty.innerHTML =
            '<div style="display:flex;justify-content:center;">' +
              renderInitGuideCardHtml(currentPayload.taskMeta) +
            '</div>';
          practiceEmpty.style.background = 'transparent';
          practiceEmpty.style.border = '0';
          practiceEmpty.style.padding = '12px 0';
          practiceEmpty.hidden = false;
          practiceContent.hidden = true;
          practiceContent.style.display = 'none';
          return;
        }

        practiceEmpty.style.background = '';
        practiceEmpty.style.border = '';
        practiceEmpty.style.padding = '';

        if (!hasRound) {
          practiceEmpty.innerHTML =
            '<h3>还没有新试卷</h3>' +
            '<p>点下面按钮，老师会根据你的薄弱考点出一套练习卷，包含题目卷和答案解析两份 PDF。</p>' +
            '<button id="empty-agent-btn" class="btn-primary" type="button" data-practice-agent-trigger="1">让老师出一套题</button>';
          practiceEmpty.hidden = false;
          practiceContent.hidden = true;
          practiceContent.style.display = 'none';
          return;
        }

        practiceEmpty.hidden = true;
        practiceContent.hidden = false;
        practiceContent.style.display = 'flex';

        const meta = latestRound.paperMeta || {};
        const roundDisplayTitle = meta.title || ('本轮专练 · 共 ' + latestRound.exercises.length + ' 题');
        roundTitleEl.textContent = roundDisplayTitle;

        const metaBits = ['共 ' + latestRound.exercises.length + ' 题'];
        if (meta.suggestedMinutes) metaBits.push('建议 ' + meta.suggestedMinutes + ' 分钟');
        if (meta.totalScore) metaBits.push('满分 ' + meta.totalScore + ' 分');
        roundMetaEl.textContent = metaBits.join(' · ');

        if (alreadySubmitted) {
          roundStatusPill.className = 'pill pill-green';
          roundStatusPill.textContent = '已交卷';
          practiceLockedBadge.hidden = false;
          practiceLockedBanner.hidden = false;
          const subTime = latestRound.submission && latestRound.submission.submittedAt
            ? formatTimeShort(latestRound.submission.submittedAt)
            : '';
          practiceLockedText.textContent = subTime
            ? ('本套题已于 ' + subTime + ' 交卷并计入知识地图，当前为只读记录，无法再修改对错。')
            : '本套题已交卷并计入知识地图，当前为只读记录，无法再修改对错。';
        } else {
          roundStatusPill.className = 'pill pill-yellow';
          roundStatusPill.textContent = '待完成';
          practiceLockedBadge.hidden = true;
          practiceLockedBanner.hidden = true;
        }

        // Covered knowledge points (Chinese titles only)
        const nodeMap = new Map(((currentPayload && currentPayload.dag && currentPayload.dag.nodes) || []).map((n) => [n.id, n]));
        const topicIds = new Set(latestRound.targetNodeIds || []);
        for (const ex of latestRound.exercises) {
          for (const nid of ex.nodeIds || []) topicIds.add(nid);
        }
        roundTopicsEl.innerHTML = Array.from(topicIds)
          .map((id) => nodeMap.get(id))
          .filter(Boolean)
          .map((n) => '<span class="topic-pill"><span class="dot dot-' + esc((n.mastery && n.mastery.status) || 'untested') + '"></span>' + esc(n.title) + '</span>')
          .join('');

        // Dual PDF links
        const pdfBase = API_PREFIX + '/projects/' + encodeURIComponent(currentProjectId) + '/rounds/' + encodeURIComponent(latestRound.roundId);
        pdfGridEl.innerHTML =
          '<a class="pdf-card" target="_blank" rel="noopener" href="' + esc(pdfBase + '/questions.pdf') + '">' +
            '<div class="pdf-icon questions"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></div>' +
            '<div class="pdf-text"><div class="pdf-name">下载题目卷 (PDF)</div><div class="pdf-desc">无答案，先自己独立做完</div></div>' +
            '<span class="pdf-arrow"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg></span>' +
          '</a>' +
          '<a class="pdf-card" target="_blank" rel="noopener" href="' + esc(pdfBase + '/solutions.pdf') + '">' +
            '<div class="pdf-icon solutions"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 15l2 2 4-4"/></svg></div>' +
            '<div class="pdf-text"><div class="pdf-name">下载答案与解析 (PDF)</div><div class="pdf-desc">做完对答案、看解题思路</div></div>' +
            '<span class="pdf-arrow"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg></span>' +
          '</a>';

        // Initialize interactive state for this round
        const submittedMap = new Map(
          ((latestRound.submission && latestRound.submission.results) || []).map((r) => [String(r.exerciseId), r])
        );
        exerciseState = {};
        latestRound.exercises.forEach((ex, idx) => {
          const exKey = getExerciseKey(ex, idx);
          const prev = submittedMap.get(exKey);
          exerciseState[exKey] = {
            outcome: prev ? prev.outcome : 'correct',
            errorType: prev && prev.errorType ? prev.errorType : 'none',
            usedHint: Boolean(prev && prev.usedHint),
          };
        });

        // Reflection & weak nodes state
        const prevRef = (latestRound.submission && latestRound.submission.reflection) || null;
        reflectionInput.value = prevRef && prevRef.summary ? prevRef.summary : '';
        reflectionInput.disabled = alreadySubmitted;
        selectedWeakNodes = new Set((prevRef && prevRef.selfReportedWeakNodes) || []);

        saveOnlyBtn.hidden = alreadySubmitted;
        saveOnlyBtn.disabled = alreadySubmitted;
        submitRoundBtn.disabled = alreadySubmitted;
        submitRoundBtn.textContent = alreadySubmitted ? '本套题已交卷' : '交卷，让老师点评并出下一套题';
        submitHintEl.textContent = alreadySubmitted
          ? '这套题已经交卷并更新了知识地图，点右上角「找老师继续」就能开始下一套题'
          : '交卷后会自动更新知识地图，并把成绩发给老师点评';

        renderExerciseRows(latestRound, alreadySubmitted);
        renderWeakNodePills(topicIds, alreadySubmitted);
        updateLiveTally();

        if (lastSubmitResult && lastSubmitResult.roundId === latestRound.roundId) {
          renderDiagnosisCard(lastSubmitResult);
        } else if (alreadySubmitted) {
          renderSubmittedSummaryCard(latestRound, nodeMap);
        } else {
          diagnosisOutput.hidden = true;
        }
      }

      function renderExerciseRows(latestRound, disabled) {
        const disAttr = disabled ? ' disabled' : '';
        const lockedCls = disabled ? ' is-locked' : '';
        exerciseListEl.innerHTML = latestRound.exercises.map((ex, idx) => {
          const exKey = getExerciseKey(ex, idx);
          const st = exerciseState[exKey];
          const qType = QTYPE_LABELS[ex.questionType] || '综合';
          const needsError = st.outcome === 'partial' || st.outcome === 'incorrect';
          const outcomeBtns = OUTCOME_OPTIONS.map((opt) => {
            const isSel = st.outcome === opt.value;
            const cls = isSel ? (' active-' + opt.value) : '';
            return '<button type="button" class="outcome-btn' + cls + '" data-action="outcome" data-ex="' + esc(exKey) + '" data-val="' + opt.value + '" aria-pressed="' + String(isSel) + '"' + disAttr + '>' + opt.label + '</button>';
          }).join('');

          const errBtns = ERROR_OPTIONS.map((opt) => {
            const isSel = st.errorType === opt.value;
            const cls = isSel ? ' active' : '';
            return '<button type="button" class="err-pill' + cls + '" data-action="error" data-ex="' + esc(exKey) + '" data-val="' + opt.value + '" aria-pressed="' + String(isSel) + '"' + disAttr + '>' + opt.label + '</button>';
          }).join('');

          const optionsHtml = Array.isArray(ex.options) && ex.options.length > 0
            ? '<div class="ex-options">' + ex.options.map((o) => '<div>' + esc(o) + '</div>').join('') + '</div>'
            : '';

          return (
            '<div class="ex-row" data-exercise-id="' + esc(exKey) + '">' +
              '<div class="ex-main">' +
                '<div class="ex-left" data-action="toggle-detail" data-ex="' + esc(exKey) + '" title="点击展开完整题干与解析">' +
                  '<span class="ex-num">第 ' + (idx + 1) + ' 题</span>' +
                  '<span class="ex-type">' + esc(qType) + '</span>' +
                  '<span class="ex-preview">' + esc(ex.prompt) + '</span>' +
                  '<span class="ex-expand-icon"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg></span>' +
                '</div>' +
                '<div class="ex-controls' + lockedCls + '">' +
                  '<div class="outcome-group' + lockedCls + '">' + outcomeBtns + '</div>' +
                  '<button type="button" class="hint-btn' + (st.usedHint ? ' active' : '') + '" data-action="hint" data-ex="' + esc(exKey) + '" aria-pressed="' + String(Boolean(st.usedHint)) + '"' + disAttr + '>看了提示</button>' +
                '</div>' +
              '</div>' +
              '<div class="error-row' + lockedCls + '" data-error-row="' + esc(exKey) + '"' + (needsError ? '' : ' hidden') + '>' +
                '<span class="error-row-label">哪里卡住了：</span>' + errBtns +
              '</div>' +
              '<div class="ex-detail">' +
                '<div class="ex-full-prompt">' + esc(ex.prompt) + '</div>' +
                optionsHtml +
                '<div class="ex-solution-box">' +
                  '<div><span class="ex-sol-label">标准答案：</span>' + esc(ex.answer) + '</div>' +
                  (ex.approach ? '<div><span class="ex-sol-label">解题思路：</span>' + esc(ex.approach) + '</div>' : '') +
                  '<div><span class="ex-sol-label">分步解析：</span>' + esc(ex.solution) + '</div>' +
                  (Array.isArray(ex.techniques) && ex.techniques.length > 0 ? '<div><span class="ex-sol-label">做题技巧：</span>' + esc(ex.techniques.join('；')) + '</div>' : '') +
                '</div>' +
              '</div>' +
            '</div>'
          );
        }).join('');
      }

      function renderWeakNodePills(roundTopicIds, disabled) {
        const allNodes = (currentPayload && currentPayload.dag && currentPayload.dag.nodes) || [];
        // Put current round nodes first, then the rest
        const sorted = allNodes.slice().sort((a, b) => {
          const aIn = roundTopicIds.has(a.id) ? 0 : 1;
          const bIn = roundTopicIds.has(b.id) ? 0 : 1;
          return aIn - bIn;
        });
        const disAttr = disabled ? ' disabled' : '';
        weakPillsEl.classList.toggle('is-locked', Boolean(disabled));
        weakPillsEl.innerHTML = sorted.map((n) => {
          const isSel = selectedWeakNodes.has(n.id);
          const inRound = roundTopicIds.has(n.id);
          return (
            '<button type="button" class="weak-pill' + (isSel ? ' selected' : '') + (inRound ? ' in-round' : '') + '" data-weak-id="' + esc(n.id) + '" aria-pressed="' + String(isSel) + '"' + disAttr + '>' +
              '<span class="dot dot-' + esc((n.mastery && n.mastery.status) || 'untested') + '"></span>' +
              '<span>' + esc(n.title) + '</span>' +
            '</button>'
          );
        }).join('');
        updateWeakCount();
      }

      function updateWeakCount() {
        weakSelectedCountEl.textContent = selectedWeakNodes.size > 0
          ? ('已选 ' + selectedWeakNodes.size + ' 项')
          : '未选择';
      }

      function updateLiveTally() {
        const counts = { correct: 0, partial: 0, incorrect: 0, skipped: 0 };
        for (const k of Object.keys(exerciseState)) {
          const o = exerciseState[k].outcome;
          if (counts[o] !== undefined) counts[o] += 1;
        }
        liveTallyEl.innerHTML =
          '<span style="color:var(--green-ink);">做对了 ' + counts.correct + '</span>' +
          '<span class="live-tally-sep" aria-hidden="true">·</span>' +
          '<span style="color:var(--yellow-ink);">半对 ' + counts.partial + '</span>' +
          '<span class="live-tally-sep" aria-hidden="true">·</span>' +
          '<span style="color:var(--red-ink);">做错了 ' + counts.incorrect + '</span>' +
          '<span class="live-tally-sep" aria-hidden="true">·</span>' +
          '<span>没做 ' + counts.skipped + '</span>';
      }

      function renderDiagnosisCard(data) {
        diagnosisOutput.hidden = false;
        const deltasHtml = (data.nodeDeltas || []).map((d) => {
          const bMeta = STATUS_META[d.beforeStatus] || STATUS_META.untested;
          const aMeta = STATUS_META[d.afterStatus] || STATUS_META.untested;
          const bPct = Math.round((d.beforeScore || 0) * 100);
          const aPct = Math.round((d.afterScore || 0) * 100);
          return (
            '<div class="delta-row">' +
              '<span class="delta-name">' + esc(d.title) + '</span>' +
              '<span class="delta-flow">' +
                '<span class="pill ' + bMeta.pillClass + '">' + esc(bMeta.label) + '</span>' +
                '<span>→</span>' +
                '<span class="pill ' + aMeta.pillClass + '">' + esc(aMeta.label) + '</span>' +
                '<span class="delta-score">' + bPct + '% → ' + aPct + '%</span>' +
              '</span>' +
            '</div>'
          );
        }).join('');

        const notesHtml = (data.diagnosticNotes || []).map((note) => (
          '<div class="diag-note-item">' + esc(note) + '</div>'
        )).join('');

        diagnosisOutput.innerHTML =
          '<div class="diag-head">' +
            '<h3 class="card-title">本套题掌握情况变化</h3>' +
            '<span class="pill ' + (data.allGreen ? 'pill-green' : 'pill-neutral') + '">' + (data.allGreen ? '全部考点已学会' : '知识地图已更新') + '</span>' +
          '</div>' +
          (deltasHtml ? '<div class="diag-deltas">' + deltasHtml + '</div>' : '') +
          (notesHtml ? '<div class="diag-notes">' + notesHtml + '</div>' : '');
      }

      function renderSubmittedSummaryCard(latestRound, nodeMap) {
        diagnosisOutput.hidden = false;
        const results = (latestRound.submission && latestRound.submission.results) || [];
        const c = results.filter((r) => r.outcome === 'correct').length;
        const p = results.filter((r) => r.outcome === 'partial').length;
        const w = results.filter((r) => r.outcome === 'incorrect').length;
        const targetNodes = (latestRound.targetNodeIds || []).map((id) => nodeMap.get(id)).filter(Boolean);
        const rows = targetNodes.map((n) => {
          const sm = STATUS_META[(n.mastery && n.mastery.status) || 'untested'] || STATUS_META.untested;
          return (
            '<div class="delta-row">' +
              '<span class="delta-name">' + esc(n.title) + '</span>' +
              '<span class="delta-flow">' +
                '<span class="pill ' + sm.pillClass + '">' + esc(sm.label) + '</span>' +
                '<span class="delta-score">' + Math.round(((n.mastery && n.mastery.score) || 0) * 100) + '%</span>' +
              '</span>' +
            '</div>'
          );
        }).join('');

        diagnosisOutput.innerHTML =
          '<div class="diag-head">' +
            '<h3 class="card-title">本套题成绩记录</h3>' +
            '<span class="pill pill-green">做对了 ' + c + ' · 半对 ' + p + ' · 做错了 ' + w + '</span>' +
          '</div>' +
          (rows ? '<div class="diag-deltas">' + rows + '</div>' : '');
      }

      // ===== API Calls =====
      async function loadProjects() {
        clearError();
        try {
          const res = await fetch(API_PREFIX + '/projects');
          if (!res.ok) {
            let detail = 'HTTP ' + res.status;
            try {
              const errData = await res.json();
              if (errData && errData.error) detail += '：' + errData.error;
            } catch {}
            showError('加载项目列表失败（' + detail + '）。');
            return;
          }
          const data = await res.json();
          projectsList = Array.isArray(data.projects) ? data.projects : [];
          if (typeof data.dataDir === 'string') {
            workspaceDataDir = data.dataDir;
          }
          projectSelect.innerHTML = '';
          if (projectsList.length === 0) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = '还没有课程';
            projectSelect.appendChild(opt);
            currentProjectId = '';
            updateFilterCounts(null, false);
            currentPayload = null;
            renderTasksBoard();
            renderGraph();
            renderPracticeView(null);
            if (!hasExplicitHash) {
              setView('tasks', false);
            }
            return;
          }
          for (const p of projectsList) {
            const opt = document.createElement('option');
            opt.value = p.projectId;
            const suffix = p.status === 'initializing' ? '（准备中）' : '';
            opt.textContent = p.subject + ' · ' + p.title + suffix;
            projectSelect.appendChild(opt);
          }
          if (!currentProjectId || !projectsList.some((p) => p.projectId === currentProjectId)) {
            currentProjectId = projectsList[0].projectId;
          }
          projectSelect.value = currentProjectId;
          renderTasksBoard();
          await loadProjectDetail(currentProjectId);
        } catch (err) {
          showError('暂时连不上课程服务：' + (err && err.message ? err.message : String(err)));
        }
      }

      async function loadProjectDetail(projectId) {
        if (!projectId) return;
        currentProjectId = projectId;
        if (projectSelect.value !== projectId) {
          projectSelect.value = projectId;
        }
        renderTasksBoard();
        clearError();
        try {
          const res = await fetch(API_PREFIX + '/projects/' + encodeURIComponent(projectId) + '/dag');
          if (!res.ok) {
            showError('加载课程详情失败（HTTP ' + res.status + '）。');
            return;
          }
          currentPayload = await res.json();
          const isInit = currentPayload.hasDag === false;
          updateFilterCounts(
            currentPayload.progress || { total: 0, green: 0, yellow: 0, red: 0, untested: 0 },
            isInit
          );
          closeDrawer();
          renderFrontierCard(isInit ? null : currentPayload.nextNodes);
          renderGraph();
          renderPracticeView(isInit ? null : currentPayload.latestRound);
        } catch (err) {
          showError('加载课程详情出错：' + (err && err.message ? err.message : String(err)));
        }
      }

      async function deleteTaskById(projectId) {
        clearError();
        const targetProj = projectsList.find((p) => p.projectId === projectId);
        const targetLabel = targetProj ? (targetProj.title || targetProj.subject || '该专题') : '该专题';
        try {
          const res = await fetch(API_PREFIX + '/projects/' + encodeURIComponent(projectId), {
            method: 'DELETE',
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            showError('删除课程失败：' + (data.error || ('HTTP ' + res.status)));
            return;
          }
          confirmDeleteId = null;
          if (currentProjectId === projectId) {
            currentProjectId = '';
            currentPayload = null;
            lastSubmitResult = null;
          }
          showToast('已删除：' + targetLabel);
          await loadProjects();
        } catch (err) {
          showError('删除课程出错：' + (err && err.message ? err.message : String(err)));
        }
      }

      // ===== New Topic Modal =====
      function openNewTaskModal() {
        newTaskError.hidden = true;
        newTaskError.textContent = '';
        newTaskSubject.value = '';
        newTaskTitle.value = '';
        newTaskMaterials.value = '';
        modalCreateOnlyBtn.disabled = false;
        modalCreateAgentBtn.disabled = false;
        modalCreateOnlyBtn.textContent = '先加入课程列表';
        modalCreateAgentBtn.textContent = '开始学习';
        newTaskModal.hidden = false;
        setTimeout(() => newTaskSubject.focus(), 30);
      }

      function closeNewTaskModal() {
        newTaskModal.hidden = true;
      }

      async function handleCreateTask(triggerAgent) {
        const subject = newTaskSubject.value.trim();
        const title = newTaskTitle.value.trim();
        const materialPaths = newTaskMaterials.value
          .split(/\\r?\\n/)
          .map((s) => s.trim())
          .filter(Boolean);

        if (!subject) {
          newTaskError.textContent = '请填写科目（例如：高中数学、大学物理）。';
          newTaskError.hidden = false;
          newTaskSubject.focus();
          return;
        }
        if (!title) {
          newTaskError.textContent = '请填写章节或专题（例如：导数与单调性、第5章 机械波）。';
          newTaskError.hidden = false;
          newTaskTitle.focus();
          return;
        }

        newTaskError.hidden = true;
        modalCreateOnlyBtn.disabled = true;
        modalCreateAgentBtn.disabled = true;
        if (triggerAgent) {
          modalCreateAgentBtn.textContent = '正在准备…';
        } else {
          modalCreateOnlyBtn.textContent = '正在保存…';
        }

        try {
          const payload = {
            subject,
            title,
            ...(materialPaths.length > 0 ? { materialPaths } : {}),
          };
          const res = await fetch(API_PREFIX + '/projects', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            newTaskError.textContent = data.error || ('创建失败（HTTP ' + res.status + '）');
            newTaskError.hidden = false;
            modalCreateOnlyBtn.disabled = false;
            modalCreateAgentBtn.disabled = false;
            modalCreateOnlyBtn.textContent = '先加入课程列表';
            modalCreateAgentBtn.textContent = '开始学习';
            return;
          }

          const created = data.project || data;
          currentProjectId = created.projectId;
          closeNewTaskModal();
          await loadProjects();
          setView('tasks');

          if (triggerAgent) {
            const promptMsg = buildInitAgentPrompt({
              projectId: created.projectId,
              projectDir: data.projectDir,
              subject: created.subject,
              title: created.title,
              materialPaths: created.materialPaths || materialPaths,
            });
            showToast('专题已建好，正在找老师开始讲解…');
            sendToAgentWithMessage(created.projectId, promptMsg);
          } else {
            showToast('已加入课程列表：' + created.subject + ' · ' + created.title);
          }
        } catch (err) {
          newTaskError.textContent = '创建请求出错：' + (err && err.message ? err.message : String(err));
          newTaskError.hidden = false;
          modalCreateOnlyBtn.disabled = false;
          modalCreateAgentBtn.disabled = false;
          modalCreateOnlyBtn.textContent = '先加入课程列表';
          modalCreateAgentBtn.textContent = '开始学习';
        }
      }

      function buildRoundResultMessage(projectId, submitData, summaryText) {
        const roundId = (submitData && submitData.roundId) || '';
        const allGreen = Boolean(submitData && submitData.allGreen);
        const lines = [
          '我刚刚交卷完成了项目 ' + projectId + ' 的本轮练习（roundId=' + roundId + '，allGreen=' + allGreen + '）。',
        ];
        if (summaryText) {
          lines.push('我的做题感受：' + summaryText);
        }
        lines.push('请结合我最新的知识地图掌握度帮我点评薄弱点，并继续出下一套练习题。');
        return lines.join('\\n');
      }

      async function submitCurrentRound(notifyAgent) {
        if (!currentProjectId || !currentPayload || !currentPayload.latestRound) {
          showToast('当前还没有可提交的试卷');
          return;
        }
        if (isRoundSubmitted(currentPayload.latestRound)) {
          showToast('这套题已经交卷啦，点右上角「找老师继续」即可');
          return;
        }

        const results = currentPayload.latestRound.exercises.map((ex, idx) => {
          const exKey = getExerciseKey(ex, idx);
          const st = exerciseState[exKey] || { outcome: 'correct', errorType: 'none', usedHint: false };
          return {
            exerciseId: exKey,
            outcome: st.outcome,
            errorType: (st.outcome === 'partial' || st.outcome === 'incorrect') ? st.errorType : 'none',
            usedHint: Boolean(st.usedHint),
          };
        });

        const summary = reflectionInput.value.trim();
        const weakNodes = Array.from(selectedWeakNodes);

        const body = {
          roundId: currentPayload.latestRound.roundId,
          exercises: currentPayload.latestRound.exercises,
          targetNodeIds: currentPayload.latestRound.targetNodeIds,
          submission: {
            submittedAt: new Date().toISOString(),
            results,
            ...(summary || weakNodes.length > 0
              ? {
                  reflection: {
                    ...(summary ? { summary } : {}),
                    ...(weakNodes.length > 0 ? { selfReportedWeakNodes: weakNodes } : {}),
                  },
                }
              : {}),
          },
        };

        submitRoundBtn.disabled = true;
        saveOnlyBtn.disabled = true;
        if (notifyAgent) {
          submitRoundBtn.textContent = '正在交卷并通知老师…';
        } else {
          saveOnlyBtn.textContent = '正在保存…';
        }

        try {
          const res = await fetch(
            API_PREFIX + '/projects/' + encodeURIComponent(currentProjectId) + '/submit',
            {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body),
            }
          );
          const data = await res.json();
          if (!res.ok) {
            showError('交卷失败：' + (data.error || ('HTTP ' + res.status)));
            submitRoundBtn.disabled = false;
            saveOnlyBtn.disabled = false;
            submitRoundBtn.textContent = '交卷，让老师点评并出下一套题';
            saveOnlyBtn.textContent = '仅保存成绩';
            return;
          }
          lastSubmitResult = data;
          saveOnlyBtn.textContent = '仅保存成绩';
          await loadProjectDetail(currentProjectId);
          renderDiagnosisCard(data);
          diagnosisOutput.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

          if (notifyAgent) {
            showToast('已更新知识地图，正在把成绩发给老师…');
            const msg = buildRoundResultMessage(currentProjectId, data, summary);
            sendToAgentWithMessage(currentProjectId, msg);
          } else {
            showToast('成绩已保存，知识地图已更新');
          }
        } catch (err) {
          showError('交卷请求出错：' + (err && err.message ? err.message : String(err)));
          submitRoundBtn.disabled = false;
          saveOnlyBtn.disabled = false;
          submitRoundBtn.textContent = '交卷，让老师点评并出下一套题';
          saveOnlyBtn.textContent = '仅保存成绩';
        }
      }

      let sendingToAgent = false;
      let sendAgentTimeout = null;

      function setSendAgentPending(pending) {
        sendingToAgent = Boolean(pending);
        if (sendAgentBtn) {
          sendAgentBtn.disabled = sendingToAgent;
          sendAgentBtn.textContent = sendingToAgent ? '正在联系老师…' : '找老师继续';
        }
        if (lockedNextRoundBtn) {
          lockedNextRoundBtn.disabled = sendingToAgent;
          lockedNextRoundBtn.textContent = sendingToAgent ? '正在联系老师…' : '让老师出下一套题';
        }
        const dynamicEmptyBtn = document.getElementById('empty-agent-btn');
        if (dynamicEmptyBtn) {
          dynamicEmptyBtn.disabled = sendingToAgent;
          dynamicEmptyBtn.textContent = sendingToAgent ? '正在联系老师…' : '让老师出一套题';
        }
      }

      function sendToAgentWithMessage(projectId, msg) {
        if (sendingToAgent) return;
        clearError();
        if (window.parent && window.parent !== window) {
          setSendAgentPending(true);
          clearTimeout(sendAgentTimeout);
          sendAgentTimeout = setTimeout(() => {
            if (!sendingToAgent) return;
            setSendAgentPending(false);
            showError('联系老师超时，请回到对话窗口确认连接正常后再试。');
          }, 15000);
          window.parent.postMessage({ type: 'whk-dag:send-to-agent', projectId: projectId || currentProjectId, message: msg }, '*');
          return;
        }
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(msg).catch(() => {});
        }
        showError('已把成绩消息复制到剪贴板，切回对话窗口粘贴发给老师即可。');
      }

      function sendToAgent() {
        if (currentPayload && currentPayload.hasDag === false && currentPayload.taskMeta) {
          const initMsg = buildInitAgentPrompt({
            projectId: currentPayload.projectId,
            projectDir: currentPayload.projectDir,
            subject: currentPayload.taskMeta.subject,
            title: currentPayload.taskMeta.title,
            materialPaths: currentPayload.taskMeta.materialPaths,
          });
          sendToAgentWithMessage(currentPayload.projectId, initMsg);
          return;
        }
        const msg = lastSubmitResult
          ? buildRoundResultMessage(currentProjectId, lastSubmitResult, '')
          : '请针对项目 ' + (currentProjectId || '当前项目') + ' 调用 whk_topo_next，按拓扑序为我出下一套练习题并附解析与做题技巧。';
        sendToAgentWithMessage(currentProjectId, msg);
      }

      window.addEventListener('message', (event) => {
        if (event.origin && event.origin !== window.location.origin) {
          return;
        }
        const data = event && event.data;
        if (!data || data.type !== 'whk-dag:send-to-agent-result') {
          return;
        }
        clearTimeout(sendAgentTimeout);
        setSendAgentPending(false);
        if (data.ok) {
          clearError();
          showToast('已发给老师，正在回到对话窗口…');
        } else {
          const rawErr = typeof data.error === 'string' && data.error.trim()
            ? data.error.trim()
            : '发送给老师失败';
          const displayErr = data.copiedToClipboard && !rawErr.includes('剪贴板')
            ? rawErr + '（消息已复制到剪贴板，切回对话窗口粘贴发送即可）'
            : rawErr;
          showError(displayErr);
        }
      });

      // ===== Event Bindings =====
      tabTasks.addEventListener('click', () => { hasExplicitHash = true; setView('tasks'); });
      tabGraph.addEventListener('click', () => { hasExplicitHash = true; setView('graph'); });
      tabPractice.addEventListener('click', () => { hasExplicitHash = true; setView('practice'); });
      goPracticeBtn.addEventListener('click', () => { hasExplicitHash = true; setView('practice'); });
      window.addEventListener('hashchange', initViewFromHash);

      topbarNewTaskBtn.addEventListener('click', openNewTaskModal);
      boardNewTaskBtn.addEventListener('click', openNewTaskModal);
      modalCloseBtn.addEventListener('click', closeNewTaskModal);
      newTaskModal.addEventListener('click', (ev) => {
        if (ev.target === newTaskModal) closeNewTaskModal();
      });
      modalCreateOnlyBtn.addEventListener('click', () => handleCreateTask(false));
      modalCreateAgentBtn.addEventListener('click', () => handleCreateTask(true));

      tasksGridEl.addEventListener('click', async (ev) => {
        const btn = ev.target.closest('[data-task-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-task-action');
        if (action === 'open-new-modal') {
          openNewTaskModal();
          return;
        }
        const pid = btn.getAttribute('data-pid');
        if (!pid) return;

        if (action === 'graph') {
          hasExplicitHash = true;
          await loadProjectDetail(pid);
          setView('graph');
        } else if (action === 'practice') {
          hasExplicitHash = true;
          await loadProjectDetail(pid);
          setView('practice');
        } else if (action === 'init-agent') {
          const proj = projectsList.find((p) => p.projectId === pid);
          if (!proj) return;
          currentProjectId = pid;
          const promptMsg = buildInitAgentPrompt({
            projectId: proj.projectId,
            subject: proj.subject,
            title: proj.title,
            materialPaths: proj.materialPaths,
          });
          sendToAgentWithMessage(pid, promptMsg);
        } else if (action === 'delete') {
          if (confirmDeleteId === pid) {
            clearTimeout(confirmDeleteTimer);
            await deleteTaskById(pid);
          } else {
            confirmDeleteId = pid;
            renderTasksBoard();
            clearTimeout(confirmDeleteTimer);
            confirmDeleteTimer = setTimeout(() => {
              if (confirmDeleteId === pid) {
                confirmDeleteId = null;
                renderTasksBoard();
              }
            }, 4000);
          }
        }
      });

      function handleEmptyStateClick(ev) {
        if (ev.target.closest('[data-init-agent-trigger]')) {
          sendToAgent();
        } else if (ev.target.closest('[data-practice-agent-trigger]')) {
          sendToAgent();
        } else if (ev.target.closest('[data-goto-tasks]')) {
          hasExplicitHash = true;
          setView('tasks');
        } else if (ev.target.closest('[data-open-new-modal]')) {
          openNewTaskModal();
        }
      }
      canvasEmpty.addEventListener('click', handleEmptyStateClick);
      practiceEmpty.addEventListener('click', handleEmptyStateClick);

      projectSelect.addEventListener('change', () => loadProjectDetail(projectSelect.value));
      document.getElementById('refresh-btn').addEventListener('click', loadProjects);
      sendAgentBtn.addEventListener('click', sendToAgent);
      if (lockedNextRoundBtn) {
        lockedNextRoundBtn.addEventListener('click', sendToAgent);
      }
      saveOnlyBtn.addEventListener('click', () => submitCurrentRound(false));
      submitRoundBtn.addEventListener('click', () => submitCurrentRound(true));
      document.getElementById('drawer-close-btn').addEventListener('click', closeDrawer);

      // Filter pills
      document.getElementById('filter-bar').addEventListener('click', (ev) => {
        const btn = ev.target.closest('.filter-pill');
        if (!btn) return;
        activeFilter = btn.getAttribute('data-filter') || 'all';
        document.querySelectorAll('.filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
        applyGraphHighlight();
      });

      // Zoom controls
      document.getElementById('zoom-in-btn').addEventListener('click', () => zoomBy(1.18));
      document.getElementById('zoom-out-btn').addEventListener('click', () => zoomBy(0.84));
      document.getElementById('zoom-fit-btn').addEventListener('click', fitToView);

      // Canvas pan & zoom
      dagSvg.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 || ev.target.closest('.dag-node')) return;
        isDragging = true;
        dragMoved = false;
        viewGraph.classList.add('dragging');
        dragStart = { x: ev.clientX, y: ev.clientY, tx: transform.x, ty: transform.y };
        dagSvg.setPointerCapture(ev.pointerId);
      });

      dagSvg.addEventListener('pointermove', (ev) => {
        if (!isDragging) return;
        const dx = ev.clientX - dragStart.x;
        const dy = ev.clientY - dragStart.y;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragMoved = true;
        transform.x = dragStart.tx + dx;
        transform.y = dragStart.ty + dy;
        applyTransform();
      });

      dagSvg.addEventListener('pointerup', (ev) => {
        if (!isDragging) return;
        isDragging = false;
        viewGraph.classList.remove('dragging');
        if (dagSvg.hasPointerCapture(ev.pointerId)) {
          dagSvg.releasePointerCapture(ev.pointerId);
        }
        if (!dragMoved && selectedNodeId) {
          closeDrawer();
        }
      });

      viewGraph.addEventListener('wheel', (ev) => {
        if (ev.target.closest('.node-drawer') || ev.target.closest('.frontier-card')) return;
        ev.preventDefault();
        const rect = viewGraph.getBoundingClientRect();
        const factor = ev.deltaY < 0 ? 1.08 : 0.92;
        zoomBy(factor, ev.clientX - rect.left, ev.clientY - rect.top);
      }, { passive: false });

      window.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') {
          if (!newTaskModal.hidden) {
            closeNewTaskModal();
            return;
          }
          if (selectedNodeId) {
            closeDrawer();
          }
        }
      });

      window.addEventListener('resize', () => {
        if (activeView === 'graph' && graphModel) {
          fitToView();
        }
      });

      // Delegated clicks inside exercise list
      exerciseListEl.addEventListener('click', (ev) => {
        const originEl = getOriginElement(ev.target);
        if (!originEl) return;

        const target = originEl.closest('[data-action]');
        if (!target) {
          if (originEl.closest('.is-locked')) {
            showToast('本套题已交卷锁定，点「找老师继续」即可开始下一套题');
          }
          return;
        }
        const action = target.getAttribute('data-action');
        const exId = target.getAttribute('data-ex');
        if (!exId) return;

        if (action === 'toggle-detail') {
          const row = target.closest('.ex-row');
          if (row) row.classList.toggle('expanded');
          return;
        }

        if (target.disabled || target.closest('.is-locked')) {
          showToast('本套题已交卷锁定，点「找老师继续」即可开始下一套题');
          return;
        }
        if (!exerciseState[exId]) return;
        const row = target.closest('.ex-row');

        if (action === 'outcome') {
          const val = target.getAttribute('data-val');
          exerciseState[exId].outcome = val;
          const needsError = val === 'partial' || val === 'incorrect';
          if (!needsError) {
            exerciseState[exId].errorType = 'none';
          }
          if (row) {
            row.querySelectorAll('[data-action="outcome"]').forEach((b) => {
              const isSel = b.getAttribute('data-val') === val;
              b.className = 'outcome-btn' + (isSel ? (' active-' + val) : '');
              b.setAttribute('aria-pressed', String(isSel));
            });
            const errRow = row.querySelector('[data-error-row]');
            if (errRow) {
              errRow.hidden = !needsError;
              if (!needsError) {
                errRow.querySelectorAll('.err-pill').forEach((b) => {
                  b.classList.remove('active');
                  b.setAttribute('aria-pressed', 'false');
                });
              }
            }
          }
          updateLiveTally();
        } else if (action === 'error') {
          const val = target.getAttribute('data-val');
          const next = exerciseState[exId].errorType === val ? 'none' : val;
          exerciseState[exId].errorType = next;
          if (row) {
            row.querySelectorAll('[data-action="error"]').forEach((b) => {
              const isSel = b.getAttribute('data-val') === next;
              b.classList.toggle('active', isSel);
              b.setAttribute('aria-pressed', String(isSel));
            });
          }
        } else if (action === 'hint') {
          exerciseState[exId].usedHint = !exerciseState[exId].usedHint;
          target.classList.toggle('active', exerciseState[exId].usedHint);
          target.setAttribute('aria-pressed', String(exerciseState[exId].usedHint));
        }
      });

      // Delegated clicks inside weak-node picker
      weakPillsEl.addEventListener('click', (ev) => {
        const originEl = getOriginElement(ev.target);
        if (!originEl) return;
        if (weakPillsEl.classList.contains('is-locked')) {
          showToast('本套题已交卷锁定，点「找老师继续」即可开始下一套题');
          return;
        }
        const btn = originEl.closest('.weak-pill');
        if (!btn || btn.disabled) return;
        const nid = btn.getAttribute('data-weak-id');
        if (!nid) return;
        if (selectedWeakNodes.has(nid)) {
          selectedWeakNodes.delete(nid);
          btn.classList.remove('selected');
          btn.setAttribute('aria-pressed', 'false');
        } else {
          selectedWeakNodes.add(nid);
          btn.classList.add('selected');
          btn.setAttribute('aria-pressed', 'true');
        }
        updateWeakCount();
      });

      initViewFromHash();
      loadProjects();
    })();
  </script>
</body>
</html>
`;
}

export function createWhkDagPanelDefinition(
  options: WhkDagPanelOptions = {},
): DshSidebarRightTabDefinition {
  const apiPrefix = (options.apiPrefix || '/api/plugins/whk-dag').replace(
    /\/+$/,
    '',
  );
  const title = options.panelTitle || 'WHK 知识图谱与刷题诊断台';

  return {
    id: WHK_DAG_PANEL_ID,
    title,
    icon: 'network-graph',
    render(props: DshPanelRenderProps = {}): DshPanelRenderResult {
      const effectivePrefix = (props.apiPrefix || apiPrefix).replace(/\/+$/, '');
      const projectId = props.projectId;
      const encodedId = projectId ? encodeURIComponent(projectId) : ':id';

      return {
        tabId: WHK_DAG_PANEL_ID,
        title,
        projectId,
        apiPrefix: effectivePrefix,
        html: renderWhkDagPanelHtml({
          title,
          apiPrefix: effectivePrefix,
          initialProjectId: projectId,
        }),
        endpoints: {
          projects: `${effectivePrefix}/projects`,
          dag: `${effectivePrefix}/projects/${encodedId}/dag`,
          view: `${effectivePrefix}/projects/${encodedId}/view`,
          submit: `${effectivePrefix}/projects/${encodedId}/submit`,
        },
        actions: [
          'switch-project',
          'view-dag',
          'submit-round',
          'send-to-agent-next-round',
        ],
      };
    },
  };
}
