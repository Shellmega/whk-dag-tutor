import { getProgressSummary, selectNextNodes, topologicalSort } from './dag.ts';
import type {
  EdgeRelation,
  MasteryStatus,
  NodeKind,
  RenderHtmlOptions,
  WhkDag,
} from './types.ts';

const STATUS_COLORS: Record<MasteryStatus, string> = {
  green: '#16a34a',
  yellow: '#d97706',
  red: '#dc2626',
  untested: '#64748b',
};

const STATUS_BG: Record<MasteryStatus, string> = {
  green: '#f0fdf4',
  yellow: '#fffbeb',
  red: '#fef2f2',
  untested: '#f8fafc',
};

const STATUS_LABELS: Record<MasteryStatus, string> = {
  green: '已掌握',
  yellow: '待巩固',
  red: '薄弱',
  untested: '未测',
};

const KIND_LABELS: Record<NodeKind, string> = {
  concept: '概念',
  method: '方法',
  pattern: '题型',
  theorem: '定理',
};

const RELATION_LABELS: Record<EdgeRelation, string> = {
  prerequisite: '前置依赖',
  applies_to: '方法应用',
  extends: '拓展延伸',
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function renderDagHtml(
  dag: WhkDag,
  options: RenderHtmlOptions = {},
): string {
  const topo = topologicalSort(dag);
  const progress = getProgressSummary(dag);
  const nextNodes = selectNextNodes(dag, { maxNodes: options.maxNextNodes ?? 3 });

  const nodeWidth = 220;
  const nodeHeight = 86;
  const colGap = 110;
  const rowGap = 36;
  const padX = 56;
  const padY = 64;

  const maxNodesInLayer = Math.max(
    1,
    ...topo.nodesByLayer.map((ids) => ids.length),
  );
  const canvasWidth =
    padX * 2 +
    (topo.maxLayer + 1) * nodeWidth +
    Math.max(0, topo.maxLayer) * colGap;
  const canvasHeight = Math.max(
    420,
    padY * 2 +
      maxNodesInLayer * nodeHeight +
      Math.max(0, maxNodesInLayer - 1) * rowGap,
  );

  const positions: Record<string, { x: number; y: number; layer: number }> = {};
  topo.nodesByLayer.forEach((layerIds, layerIdx) => {
    const layerHeight =
      layerIds.length * nodeHeight + Math.max(0, layerIds.length - 1) * rowGap;
    const startY = Math.max(padY, (canvasHeight - layerHeight) / 2);
    const x = padX + layerIdx * (nodeWidth + colGap);
    layerIds.forEach((id, rowIdx) => {
      positions[id] = {
        x,
        y: startY + rowIdx * (nodeHeight + rowGap),
        layer: layerIdx,
      };
    });
  });

  const payload = {
    dag,
    topo,
    progress,
    nextNodes,
    positions,
    layout: {
      nodeWidth,
      nodeHeight,
      canvasWidth,
      canvasHeight,
      padX,
      colGap,
    },
    meta: {
      statusColors: STATUS_COLORS,
      statusBg: STATUS_BG,
      statusLabels: STATUS_LABELS,
      kindLabels: KIND_LABELS,
      relationLabels: RELATION_LABELS,
      generatedAt: options.generatedAt ?? new Date().toISOString(),
    },
  };

  const pageTitle = escapeHtml(options.title ?? `${dag.title} · 知识点与方法 DAG`);
  const pct = Math.round(progress.greenRatio * 100);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${pageTitle}</title>
  <style>
    :root {
      --green: #16a34a;
      --yellow: #d97706;
      --red: #dc2626;
      --untested: #64748b;
      --bg: #f1f5f9;
      --card: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #475569;
      --accent: #2563eb;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      background: var(--bg);
      color: var(--text);
      height: 100vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    header {
      background: var(--card);
      border-bottom: 1px solid var(--border);
      padding: 12px 20px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      flex-shrink: 0;
    }
    .header-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .title-group h1 {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .subject-pill {
      font-size: 12px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      background: #eff6ff;
      color: var(--accent);
    }
    .progress-box {
      min-width: 280px;
      flex: 0 1 380px;
    }
    .progress-meta {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      color: var(--muted);
      margin-bottom: 4px;
    }
    .progress-track {
      height: 10px;
      background: #e2e8f0;
      border-radius: 999px;
      overflow: hidden;
    }
    .progress-fill {
      height: 100%;
      background: linear-gradient(90deg, #16a34a, #22c55e);
      transition: width 0.25s ease;
    }
    .next-strip {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 12px;
      color: var(--muted);
    }
    .next-chip {
      border: 1px solid var(--border);
      background: #f8fafc;
      border-radius: 999px;
      padding: 3px 10px;
      font-size: 12px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--text);
    }
    .next-chip:hover {
      border-color: var(--accent);
      background: #eff6ff;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      display: inline-block;
    }
    .toolbar {
      background: var(--card);
      border-bottom: 1px solid var(--border);
      padding: 8px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      flex-shrink: 0;
    }
    .toolbar-left, .toolbar-right {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .filter-btn, .zoom-btn {
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--text);
      padding: 5px 10px;
      border-radius: 6px;
      font-size: 12px;
      cursor: pointer;
    }
    .filter-btn.active {
      background: var(--text);
      color: #ffffff;
      border-color: var(--text);
    }
    .search-input {
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 5px 10px;
      font-size: 12px;
      width: 210px;
      outline: none;
    }
    .search-input:focus {
      border-color: var(--accent);
    }
    .legend {
      display: flex;
      align-items: center;
      gap: 12px;
      font-size: 11px;
      color: var(--muted);
    }
    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    main {
      flex: 1;
      display: flex;
      min-height: 0;
      position: relative;
    }
    .canvas-wrap {
      flex: 1;
      position: relative;
      overflow: hidden;
      background: radial-gradient(#cbd5e1 1px, transparent 1px);
      background-size: 20px 20px;
      cursor: grab;
    }
    .canvas-wrap.dragging {
      cursor: grabbing;
    }
    svg#dag-svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .node-group {
      cursor: pointer;
      transition: opacity 0.2s ease;
    }
    .node-group.dimmed {
      opacity: 0.22;
    }
    .node-group.selected rect.node-card {
      stroke-width: 3;
      filter: drop-shadow(0 4px 10px rgba(37, 99, 235, 0.25));
    }
    .edge-path {
      fill: none;
      transition: opacity 0.2s ease;
    }
    .edge-path.dimmed {
      opacity: 0.14;
    }
    aside.drawer {
      width: 360px;
      max-width: 42vw;
      background: var(--card);
      border-left: 1px solid var(--border);
      padding: 16px 18px;
      overflow-y: auto;
      flex-shrink: 0;
    }
    .drawer-empty {
      color: var(--muted);
      font-size: 13px;
      line-height: 1.6;
      padding-top: 24px;
    }
    .drawer h2 {
      margin: 0 0 6px;
      font-size: 17px;
      line-height: 1.35;
    }
    .meta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 12px;
    }
    .badge {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      background: #f1f5f9;
      color: var(--muted);
    }
    .stat-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-bottom: 14px;
    }
    .stat-card {
      background: #f8fafc;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px;
      text-align: center;
    }
    .stat-val {
      font-size: 16px;
      font-weight: 700;
    }
    .stat-lbl {
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
    }
    .section {
      margin-bottom: 14px;
    }
    .section h3 {
      margin: 0 0 6px;
      font-size: 12px;
      font-weight: 700;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .section p {
      margin: 0;
      font-size: 13px;
      line-height: 1.6;
    }
    .section ul {
      margin: 0;
      padding-left: 18px;
      font-size: 13px;
      line-height: 1.55;
    }
    .tag-list {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .weak-tag {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 999px;
      background: #fef2f2;
      color: #b91c1c;
      border: 1px solid #fecaca;
    }
    .link-chip {
      border: 1px solid var(--border);
      background: #f8fafc;
      border-radius: 6px;
      padding: 3px 8px;
      font-size: 12px;
      cursor: pointer;
      color: var(--text);
    }
    .link-chip:hover {
      border-color: var(--accent);
      color: var(--accent);
    }
  </style>
</head>
<body>
  <header>
    <div class="header-top">
      <div class="title-group">
        <h1>
          <span>${escapeHtml(dag.title)}</span>
          <span class="subject-pill">${escapeHtml(dag.subject)}</span>
        </h1>
      </div>
      <div class="progress-box">
        <div class="progress-meta">
          <span>全绿进度：<strong>${progress.green} / ${progress.total}</strong>（${pct}%）</span>
          <span>绿 ${progress.green} · 黄 ${progress.yellow} · 红 ${progress.red} · 灰 ${progress.untested}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width: ${pct}%"></div>
        </div>
      </div>
    </div>
    <div class="next-strip" id="next-strip"></div>
  </header>

  <div class="toolbar">
    <div class="toolbar-left">
      <button class="filter-btn active" data-filter="all">全部 (${progress.total})</button>
      <button class="filter-btn" data-filter="red">薄弱 (${progress.red})</button>
      <button class="filter-btn" data-filter="yellow">待巩固 (${progress.yellow})</button>
      <button class="filter-btn" data-filter="untested">未测 (${progress.untested})</button>
      <button class="filter-btn" data-filter="green">已掌握 (${progress.green})</button>
      <input id="search-input" class="search-input" type="search" placeholder="搜索节点标题、说明或标签..." />
    </div>
    <div class="toolbar-right">
      <div class="legend">
        <span class="legend-item"><svg width="24" height="10"><line x1="0" y1="5" x2="24" y2="5" stroke="#475569" stroke-width="2"/></svg>前置依赖</span>
        <span class="legend-item"><svg width="24" height="10"><line x1="0" y1="5" x2="24" y2="5" stroke="#4f46e5" stroke-width="2" stroke-dasharray="5,3"/></svg>方法应用</span>
        <span class="legend-item"><svg width="24" height="10"><line x1="0" y1="5" x2="24" y2="5" stroke="#0d9488" stroke-width="2" stroke-dasharray="2,3"/></svg>拓展延伸</span>
      </div>
      <button class="zoom-btn" id="zoom-in">放大 +</button>
      <button class="zoom-btn" id="zoom-out">缩小 -</button>
      <button class="zoom-btn" id="zoom-reset">重置视图</button>
    </div>
  </div>

  <main>
    <div class="canvas-wrap" id="canvas-wrap">
      <svg id="dag-svg" aria-label="知识点与做题方法拓扑 DAG 图"></svg>
    </div>
    <aside class="drawer" id="detail-drawer">
      <div class="drawer-empty">
        点击左侧 DAG 中的任意节点，查看知识点说明、常见坑、来源引用、掌握度评分、置信度、薄弱标签与最近诊断。
      </div>
    </aside>
  </main>

  <script id="whk-dag-data" type="application/json">${safeJsonForScript(payload)}</script>
  <script>
    (function () {
      const data = JSON.parse(document.getElementById('whk-dag-data').textContent);
      const { dag, topo, nextNodes, positions, layout, meta } = data;
      const nodeMap = new Map(dag.nodes.map((n) => [n.id, n]));
      const parentsMap = new Map(dag.nodes.map((n) => [n.id, []]));
      const childrenMap = new Map(dag.nodes.map((n) => [n.id, []]));
      dag.edges.forEach((e) => {
        if (parentsMap.has(e.to)) parentsMap.get(e.to).push(e);
        if (childrenMap.has(e.from)) childrenMap.get(e.from).push(e);
      });

      const state = {
        filter: 'all',
        query: '',
        selectedId: nextNodes.selected[0]?.nodeId || dag.nodes[0]?.id || null,
        scale: 1,
        tx: 20,
        ty: 20,
      };

      function esc(s) {
        return String(s ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function truncate(s, maxLen) {
        return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s;
      }

      // Render next-round recommendations strip
      const nextStrip = document.getElementById('next-strip');
      if (nextNodes.allGreen) {
        nextStrip.innerHTML = '<strong style="color:#16a34a;">🎉 整个 DAG 已全绿，所有知识点与做题方法均已掌握！</strong>';
      } else {
        const chips = nextNodes.selected
          .map((item) => {
            const color = meta.statusColors[item.status] || '#64748b';
            return '<button class="next-chip" data-select="' + esc(item.nodeId) + '">' +
              '<span class="dot" style="background:' + color + '"></span>' +
              '<span>L' + item.layer + ' · ' + esc(item.title) + '</span>' +
              '<span style="color:#64748b;">(' + item.suggestedQuestionCount + '题)</span>' +
              '</button>';
          })
          .join('');
        nextStrip.innerHTML = '<span>下一轮拓扑推荐：</span>' + chips;
        nextStrip.querySelectorAll('[data-select]').forEach((btn) => {
          btn.addEventListener('click', () => selectNode(btn.getAttribute('data-select')));
        });
      }

      // Render SVG
      const svg = document.getElementById('dag-svg');
      const NS = 'http://www.w3.org/2000/svg';

      function createSvgEl(tag, attrs) {
        const el = document.createElementNS(NS, tag);
        Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, String(v)));
        return el;
      }

      const defs = createSvgEl('defs');
      const markerDefs = [
        { id: 'arrow-prerequisite', color: '#475569' },
        { id: 'arrow-applies_to', color: '#4f46e5' },
        { id: 'arrow-extends', color: '#0d9488' },
      ];
      markerDefs.forEach((m) => {
        const marker = createSvgEl('marker', {
          id: m.id,
          viewBox: '0 0 10 10',
          refX: '9',
          refY: '5',
          markerWidth: '7',
          markerHeight: '7',
          orient: 'auto-start-reverse',
        });
        marker.appendChild(createSvgEl('path', { d: 'M 0 1 L 10 5 L 0 9 z', fill: m.color }));
        defs.appendChild(marker);
      });
      svg.appendChild(defs);

      const viewport = createSvgEl('g', { id: 'viewport' });
      svg.appendChild(viewport);

      // Layer column headers
      topo.nodesByLayer.forEach((_, layerIdx) => {
        const x = layout.padX + layerIdx * (layout.nodeWidth + layout.colGap);
        const label = createSvgEl('text', {
          x: x + layout.nodeWidth / 2,
          y: 28,
          'text-anchor': 'middle',
          fill: '#64748b',
          'font-size': '12',
          'font-weight': '600',
        });
        label.textContent = 'Layer ' + layerIdx;
        viewport.appendChild(label);
      });

      const edgeLayer = createSvgEl('g', { id: 'edge-layer' });
      const nodeLayer = createSvgEl('g', { id: 'node-layer' });
      viewport.appendChild(edgeLayer);
      viewport.appendChild(nodeLayer);

      const edgeElements = [];
      dag.edges.forEach((edge) => {
        const fromPos = positions[edge.from];
        const toPos = positions[edge.to];
        if (!fromPos || !toPos) return;
        const x1 = fromPos.x + layout.nodeWidth;
        const y1 = fromPos.y + layout.nodeHeight / 2;
        const x2 = toPos.x;
        const y2 = toPos.y + layout.nodeHeight / 2;
        const dx = Math.max(40, (x2 - x1) * 0.45);
        const d = 'M ' + x1 + ' ' + y1 + ' C ' + (x1 + dx) + ' ' + y1 + ', ' + (x2 - dx) + ' ' + y2 + ', ' + x2 + ' ' + y2;

        const stroke =
          edge.relation === 'applies_to'
            ? '#4f46e5'
            : edge.relation === 'extends'
              ? '#0d9488'
              : '#475569';
        const dash =
          edge.relation === 'applies_to'
            ? '6,4'
            : edge.relation === 'extends'
              ? '2,4'
              : '';

        const path = createSvgEl('path', {
          d,
          class: 'edge-path',
          stroke,
          'stroke-width': edge.weight ? String(1.5 + edge.weight * 1.2) : '2',
          'marker-end': 'url(#arrow-' + edge.relation + ')',
        });
        if (dash) path.setAttribute('stroke-dasharray', dash);
        edgeLayer.appendChild(path);
        edgeElements.push({ edge, el: path });
      });

      const nodeElements = new Map();
      dag.nodes.forEach((node) => {
        const pos = positions[node.id];
        if (!pos) return;
        const color = meta.statusColors[node.mastery.status] || '#64748b';
        const bg = meta.statusBg[node.mastery.status] || '#f8fafc';
        const g = createSvgEl('g', {
          class: 'node-group',
          'data-node-id': node.id,
          transform: 'translate(' + pos.x + ',' + pos.y + ')',
        });

        g.appendChild(
          createSvgEl('rect', {
            class: 'node-card',
            width: layout.nodeWidth,
            height: layout.nodeHeight,
            rx: 10,
            ry: 10,
            fill: bg,
            stroke: color,
            'stroke-width': 2,
          }),
        );

        g.appendChild(
          createSvgEl('rect', {
            x: 0,
            y: 0,
            width: 8,
            height: layout.nodeHeight,
            rx: 4,
            fill: color,
          }),
        );

        const kindText = createSvgEl('text', {
          x: 18,
          y: 22,
          fill: color,
          'font-size': '11',
          'font-weight': '700',
        });
        kindText.textContent = (meta.kindLabels[node.kind] || node.kind) + ' · ' + (meta.statusLabels[node.mastery.status] || node.mastery.status);
        g.appendChild(kindText);

        const scoreText = createSvgEl('text', {
          x: layout.nodeWidth - 12,
          y: 22,
          'text-anchor': 'end',
          fill: color,
          'font-size': '12',
          'font-weight': '700',
        });
        scoreText.textContent =
          node.mastery.attempts > 0 ? Math.round(node.mastery.score * 100) + '%' : '未测';
        g.appendChild(scoreText);

        const titleText = createSvgEl('text', {
          x: 18,
          y: 47,
          fill: '#0f172a',
          'font-size': '13.5',
          'font-weight': '700',
        });
        titleText.textContent = truncate(node.title, 15);
        g.appendChild(titleText);

        const subText = createSvgEl('text', {
          x: 18,
          y: 68,
          fill: '#64748b',
          'font-size': '11',
        });
        subText.textContent =
          'ID: ' + node.id + ' · 难度 ' + '★'.repeat(node.difficulty) + ' · ' + node.mastery.attempts + '次';
        g.appendChild(subText);

        g.addEventListener('click', (ev) => {
          ev.stopPropagation();
          selectNode(node.id);
        });

        nodeLayer.appendChild(g);
        nodeElements.set(node.id, g);
      });

      function updateTransform() {
        viewport.setAttribute(
          'transform',
          'translate(' + state.tx + ',' + state.ty + ') scale(' + state.scale + ')',
        );
      }

      function matchesFilter(node) {
        if (state.filter !== 'all' && node.mastery.status !== state.filter) {
          return false;
        }
        if (state.query) {
          const q = state.query.toLowerCase();
          const haystack = [
            node.id,
            node.title,
            node.description || '',
            ...(node.keyPoints || []),
            ...(node.commonTraps || []),
            ...(node.mastery.weakTags || []),
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      }

      function applyVisibility() {
        const visibleIds = new Set();
        dag.nodes.forEach((node) => {
          const ok = matchesFilter(node);
          if (ok) visibleIds.add(node.id);
          const el = nodeElements.get(node.id);
          if (el) {
            el.classList.toggle('dimmed', !ok);
            el.classList.toggle('selected', node.id === state.selectedId);
          }
        });
        edgeElements.forEach(({ edge, el }) => {
          const ok = visibleIds.has(edge.from) && visibleIds.has(edge.to);
          el.classList.toggle('dimmed', !ok);
        });
      }

      function selectNode(nodeId) {
        state.selectedId = nodeId;
        applyVisibility();
        renderDrawer(nodeId);
      }

      function renderDrawer(nodeId) {
        const drawer = document.getElementById('detail-drawer');
        const node = nodeMap.get(nodeId);
        if (!node) {
          drawer.innerHTML = '<div class="drawer-empty">未找到节点详情。</div>';
          return;
        }
        const color = meta.statusColors[node.mastery.status] || '#64748b';
        const parents = parentsMap.get(node.id) || [];
        const children = childrenMap.get(node.id) || [];
        const weakTags = node.mastery.weakTags || [];

        drawer.innerHTML =
          '<h2>' + esc(node.title) + '</h2>' +
          '<div class="meta-row">' +
            '<span class="badge" style="background:' + color + ';color:#fff;">' + esc(meta.statusLabels[node.mastery.status]) + '</span>' +
            '<span class="badge">' + esc(meta.kindLabels[node.kind] || node.kind) + '</span>' +
            '<span class="badge">Layer ' + (topo.layers[node.id] ?? 0) + '</span>' +
            '<span class="badge">难度 ' + node.difficulty + '/5</span>' +
            '<span class="badge">ID: ' + esc(node.id) + '</span>' +
          '</div>' +
          '<div class="stat-grid">' +
            '<div class="stat-card"><div class="stat-val" style="color:' + color + '">' + Math.round(node.mastery.score * 100) + '%</div><div class="stat-lbl">掌握度</div></div>' +
            '<div class="stat-card"><div class="stat-val">' + Math.round(node.mastery.confidence * 100) + '%</div><div class="stat-lbl">置信度</div></div>' +
            '<div class="stat-card"><div class="stat-val">' + node.mastery.attempts + '</div><div class="stat-lbl">检验次数</div></div>' +
          '</div>' +
          (node.description ? '<div class="section"><h3>知识点 / 方法说明</h3><p>' + esc(node.description) + '</p></div>' : '') +
          (node.keyPoints && node.keyPoints.length ? '<div class="section"><h3>核心要点</h3><ul>' + node.keyPoints.map((k) => '<li>' + esc(k) + '</li>').join('') + '</ul></div>' : '') +
          (node.commonTraps && node.commonTraps.length ? '<div class="section"><h3>常见坑与易错点</h3><ul>' + node.commonTraps.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul></div>' : '') +
          (weakTags.length ? '<div class="section"><h3>薄弱标签</h3><div class="tag-list">' + weakTags.map((t) => '<span class="weak-tag">' + esc(t) + '</span>').join('') + '</div></div>' : '') +
          (node.mastery.lastDiagnosis ? '<div class="section"><h3>最近诊断</h3><p>' + esc(node.mastery.lastDiagnosis) + '</p></div>' : '') +
          (node.sourceRefs && node.sourceRefs.length ? '<div class="section"><h3>来源引用</h3><ul>' + node.sourceRefs.map((r) => '<li>' + esc(r) + '</li>').join('') + '</ul></div>' : '') +
          '<div class="section"><h3>前置节点 (' + parents.length + ')</h3><div class="tag-list">' +
            (parents.length ? parents.map((e) => {
              const p = nodeMap.get(e.from);
              return '<button class="link-chip" data-jump="' + esc(e.from) + '">' + esc(p ? p.title : e.from) + ' (' + esc(meta.relationLabels[e.relation] || e.relation) + ')</button>';
            }).join('') : '<span style="font-size:12px;color:#64748b;">无前置节点（基础层）</span>') +
          '</div></div>' +
          '<div class="section"><h3>后续节点 (' + children.length + ')</h3><div class="tag-list">' +
            (children.length ? children.map((e) => {
              const c = nodeMap.get(e.to);
              return '<button class="link-chip" data-jump="' + esc(e.to) + '">' + esc(c ? c.title : e.to) + ' (' + esc(meta.relationLabels[e.relation] || e.relation) + ')</button>';
            }).join('') : '<span style="font-size:12px;color:#64748b;">无后续节点（顶层目标）</span>') +
          '</div></div>';

        drawer.querySelectorAll('[data-jump]').forEach((btn) => {
          btn.addEventListener('click', () => selectNode(btn.getAttribute('data-jump')));
        });
      }

      // Filter buttons
      document.querySelectorAll('.filter-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          state.filter = btn.getAttribute('data-filter') || 'all';
          applyVisibility();
        });
      });

      // Search input
      document.getElementById('search-input').addEventListener('input', (ev) => {
        state.query = ev.target.value.trim();
        applyVisibility();
      });

      // Zoom & Pan controls
      const wrap = document.getElementById('canvas-wrap');
      function resetView() {
        const rect = wrap.getBoundingClientRect();
        const scaleX = (rect.width - 40) / layout.canvasWidth;
        const scaleY = (rect.height - 40) / layout.canvasHeight;
        state.scale = Math.max(0.4, Math.min(1.1, Math.min(scaleX, scaleY)));
        state.tx = Math.max(16, (rect.width - layout.canvasWidth * state.scale) / 2);
        state.ty = Math.max(16, (rect.height - layout.canvasHeight * state.scale) / 2);
        updateTransform();
      }

      document.getElementById('zoom-in').addEventListener('click', () => {
        state.scale = Math.min(2.2, state.scale * 1.18);
        updateTransform();
      });
      document.getElementById('zoom-out').addEventListener('click', () => {
        state.scale = Math.max(0.3, state.scale / 1.18);
        updateTransform();
      });
      document.getElementById('zoom-reset').addEventListener('click', resetView);

      let dragging = false;
      let startX = 0;
      let startY = 0;
      wrap.addEventListener('mousedown', (ev) => {
        dragging = true;
        startX = ev.clientX - state.tx;
        startY = ev.clientY - state.ty;
        wrap.classList.add('dragging');
      });
      window.addEventListener('mousemove', (ev) => {
        if (!dragging) return;
        state.tx = ev.clientX - startX;
        state.ty = ev.clientY - startY;
        updateTransform();
      });
      window.addEventListener('mouseup', () => {
        dragging = false;
        wrap.classList.remove('dragging');
      });
      wrap.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        const factor = ev.deltaY < 0 ? 1.08 : 1 / 1.08;
        state.scale = Math.max(0.3, Math.min(2.2, state.scale * factor));
        updateTransform();
      }, { passive: false });

      resetView();
      if (state.selectedId) {
        selectNode(state.selectedId);
      } else {
        applyVisibility();
      }
    })();
  </script>
</body>
</html>
`;
}
