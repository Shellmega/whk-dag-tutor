(function () {
  if (typeof window === 'undefined' || !window.__ModuleLoader__ || typeof window.__ModuleLoader__.load !== 'function') {
    return;
  }

  window.__ModuleLoader__.load({
    id: 'dsh-plugin-whk-dag',
    factory: (require) => {
      const module = { exports: {} };
      const React = require('react');

      const PLUGIN_ID = 'dsh-plugin-whk-dag';
      const STYLE_CSS_ID = 'dsh-plugin-whk-dag/client.css';
      const PANEL_ID = 'whk-dag';

      const LOCALES = {
        'zh-CN': {
          panel: 'WHK 刷题诊断',
          title: 'WHK 知识图谱与刷题诊断台',
        },
        'en-US': {
          panel: 'WHK DAG Tutor',
          title: 'WHK DAG Tutor Studio',
        },
      };

      const PLUGIN_CSS = [
        '.whk-dag-page {',
        '  position: relative;',
        '  display: flex;',
        '  flex-direction: column;',
        '  width: 100%;',
        '  height: 100%;',
        '  min-height: calc(100vh - var(--dsh-frame-top-clearance, 0px));',
        '  background: #ffffff;',
        '  overflow: hidden;',
        '}',
        '.whk-dag-iframe {',
        '  flex: 1 1 auto;',
        '  width: 100%;',
        '  height: 100%;',
        '  min-height: calc(100vh - var(--dsh-frame-top-clearance, 0px));',
        '  border: 0;',
        '  display: block;',
        '  background: #ffffff;',
        '}',
        '.whk-dag-fallback {',
        '  position: absolute;',
        '  inset: 24px;',
        '  display: flex;',
        '  flex-direction: column;',
        '  align-items: center;',
        '  justify-content: center;',
        '  gap: 12px;',
        '  padding: 24px;',
        '  border-radius: 16px;',
        '  border: 1px solid #e5e7eb;',
        '  background: rgba(255, 255, 255, 0.96);',
        '  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);',
        '  color: #111827;',
        '  text-align: center;',
        '  font-size: 13px;',
        '  z-index: 5;',
        '}',
        '.whk-dag-fallback button {',
        '  padding: 7px 18px;',
        '  border-radius: 9999px;',
        '  border: 1px solid #111827;',
        '  background: #111827;',
        '  color: #ffffff;',
        '  font-size: 13px;',
        '  font-weight: 500;',
        '  cursor: pointer;',
        '}',
        '.whk-dag-icon {',
        '  display: inline-flex;',
        '  align-items: center;',
        '  justify-content: center;',
        '  width: 18px;',
        '  height: 18px;',
        '}',
      ].join('\n');

      function toDisposable(handle) {
        if (typeof handle === 'function') {
          return handle;
        }
        if (handle && typeof handle === 'object' && typeof handle.dispose === 'function') {
          return () => handle.dispose();
        }
        return () => {};
      }

      function mountOwnedStyle() {
        if (typeof document === 'undefined' || !document.head) {
          return () => {};
        }
        const selector = `style[data-plugin="${PLUGIN_ID}"][data-plugin-css="${STYLE_CSS_ID}"]`;
        let styleEl = document.head.querySelector(selector);
        if (!styleEl) {
          styleEl = document.createElement('style');
          styleEl.setAttribute('data-plugin', PLUGIN_ID);
          styleEl.setAttribute('data-plugin-css', STYLE_CSS_ID);
          styleEl.textContent = PLUGIN_CSS;
          document.head.appendChild(styleEl);
        }
        return () => {
          if (styleEl && styleEl.parentNode) {
            styleEl.parentNode.removeChild(styleEl);
          }
        };
      }

      module.exports.name = PLUGIN_ID;
      module.exports.inject = ['sessions', 'slots', 'locale', 'layout'];

      module.exports.apply = function apply(ctx, config) {
        const disposables = [];
        const mountPrefix =
          config && typeof config.mountPrefix === 'string' && config.mountPrefix.trim()
            ? config.mountPrefix.trim().replace(/\/+$/, '') || '/whk-dag'
            : '/whk-dag';
        const iframeSrc = `${mountPrefix}/`;

        // Register locale entries when host supports ctx.locale.define
        if (ctx.locale && typeof ctx.locale.define === 'function') {
          try {
            ctx.locale.define('zh-CN', { [PLUGIN_ID]: LOCALES['zh-CN'] });
            ctx.locale.define('en-US', { [PLUGIN_ID]: LOCALES['en-US'] });
          } catch {
            // Fall back to local resolver below if host locale API differs.
          }
        }

        function resolveLang() {
          try {
            const raw =
              (ctx.locale && (ctx.locale.language || ctx.locale.lang || ctx.locale.current)) ||
              (ctx.locale && typeof ctx.locale.getLanguage === 'function'
                ? ctx.locale.getLanguage()
                : '') ||
              (typeof navigator !== 'undefined' ? navigator.language : 'zh-CN');
            return String(raw || 'zh-CN').toLowerCase();
          } catch {
            return 'zh-cn';
          }
        }

        function t(key) {
          const dict = resolveLang().startsWith('zh') ? LOCALES['zh-CN'] : LOCALES['en-US'];
          return dict[key] || key;
        }

        function getCurrentSessionId() {
          try {
            const snapshot = ctx.sessions?.list?.getSnapshot?.();
            return snapshot && snapshot.current ? String(snapshot.current) : null;
          } catch {
            return null;
          }
        }

        function replyToIframe(source, payload) {
          try {
            if (source && typeof source.postMessage === 'function') {
              const targetOrigin =
                typeof window !== 'undefined' && window.location && window.location.origin
                  ? window.location.origin
                  : '*';
              source.postMessage(payload, targetOrigin);
            }
          } catch {
            // Ignore postMessage failure if iframe was detached.
          }
        }

        async function copyToClipboard(text) {
          if (
            typeof navigator !== 'undefined' &&
            navigator.clipboard &&
            typeof navigator.clipboard.writeText === 'function'
          ) {
            try {
              await navigator.clipboard.writeText(text);
              return true;
            } catch {
              return false;
            }
          }
          return false;
        }

        // Owned <style> element prevented from host CSS pruning and cleaned up on unload
        const disposeStyle = mountOwnedStyle();
        disposables.push(disposeStyle);

        function PanelIcon() {
          return React.createElement(
            'span',
            { className: 'whk-dag-icon', 'aria-hidden': 'true' },
            React.createElement(
              'svg',
              {
                width: 18,
                height: 18,
                viewBox: '0 0 24 24',
                fill: 'none',
                stroke: 'currentColor',
                strokeWidth: 1.8,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
              },
              React.createElement('circle', { cx: 6, cy: 6, r: 2.5 }),
              React.createElement('circle', { cx: 18, cy: 6, r: 2.5 }),
              React.createElement('circle', { cx: 12, cy: 18, r: 2.5 }),
              React.createElement('path', { d: 'M8.2 7.2L10.8 15.6' }),
              React.createElement('path', { d: 'M15.8 7.2L13.2 15.6' }),
              React.createElement('path', { d: 'M8.5 6H15.5' }),
            ),
          );
        }

        function PanelPage() {
          const statePair =
            typeof React.useState === 'function'
              ? React.useState('')
              : ['', () => {}];
          const loadError = statePair[0];
          const setLoadError = statePair[1];
          const reloadPair =
            typeof React.useState === 'function'
              ? React.useState(0)
              : [0, () => {}];
          const reloadTick = reloadPair[0];
          const setReloadTick = reloadPair[1];

          React.useEffect(() => {
            async function handleMessage(event) {
              if (typeof window !== 'undefined' && event.origin && event.origin !== window.location.origin) {
                return;
              }
              const data = event && event.data;
              if (!data || data.type !== 'whk-dag:send-to-agent') {
                return;
              }
              const message = typeof data.message === 'string' ? data.message.trim() : '';
              if (!message) {
                replyToIframe(event.source, {
                  type: 'whk-dag:send-to-agent-result',
                  ok: false,
                  error: '回传消息内容不能为空。',
                  copiedToClipboard: false,
                });
                return;
              }

              const sessionId = getCurrentSessionId();
              if (!sessionId) {
                await copyToClipboard(message);
                replyToIframe(event.source, {
                  type: 'whk-dag:send-to-agent-result',
                  ok: false,
                  error: '当前未打开任何对话，内容已复制到剪贴板，请先新建或选中一个会话再粘贴发送。',
                  copiedToClipboard: true,
                });
                return;
              }

              const fetchFn =
                typeof fetch === 'function'
                  ? fetch
                  : typeof window !== 'undefined' && typeof window.fetch === 'function'
                    ? window.fetch.bind(window)
                    : null;
              if (!fetchFn) {
                await copyToClipboard(message);
                replyToIframe(event.source, {
                  type: 'whk-dag:send-to-agent-result',
                  ok: false,
                  error: '当前浏览器环境不支持 fetch，内容已复制到剪贴板，请手动粘贴发送。',
                  copiedToClipboard: true,
                });
                return;
              }

              try {
                const res = await fetchFn(`${mountPrefix}/api/send-to-agent`, {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ sessionId, message, mode: 'queue' }),
                });
                let resBody = null;
                try {
                  resBody = typeof res.json === 'function' ? await res.json() : null;
                } catch {
                  resBody = null;
                }
                if (!res.ok || (resBody && resBody.ok === false)) {
                  const errMsg =
                    (resBody && typeof resBody.error === 'string' && resBody.error) ||
                    `消息投递失败（HTTP ${res.status}）`;
                  await copyToClipboard(message);
                  replyToIframe(event.source, {
                    type: 'whk-dag:send-to-agent-result',
                    ok: false,
                    error: errMsg,
                    copiedToClipboard: true,
                  });
                  return;
                }

                if (
                  typeof window !== 'undefined' &&
                  typeof window.dispatchEvent === 'function' &&
                  typeof CustomEvent === 'function'
                ) {
                  window.dispatchEvent(
                    new CustomEvent('whk-dag:send-to-agent', { detail: { ...data, sessionId } }),
                  );
                }
                if (ctx.layout && typeof ctx.layout.selectPanel === 'function') {
                  ctx.layout.selectPanel(null);
                }
                replyToIframe(event.source, {
                  type: 'whk-dag:send-to-agent-result',
                  ok: true,
                  sessionId,
                });
              } catch (err) {
                await copyToClipboard(message);
                replyToIframe(event.source, {
                  type: 'whk-dag:send-to-agent-result',
                  ok: false,
                  error: err && err.message ? err.message : String(err),
                  copiedToClipboard: true,
                });
              }
            }

            window.addEventListener('message', handleMessage);
            return () => {
              window.removeEventListener('message', handleMessage);
            };
          }, []);

          const activeSrc = reloadTick > 0 ? `${iframeSrc}?reload=${reloadTick}` : iframeSrc;

          return React.createElement(
            'div',
            { className: 'whk-dag-page', 'data-plugin': PLUGIN_ID },
            React.createElement('iframe', {
              key: reloadTick,
              className: 'whk-dag-iframe',
              src: activeSrc,
              title: t('title'),
              onLoad: () => {
                if (loadError) setLoadError('');
              },
              onError: () => {
                setLoadError(`无法加载 WHK 工作台页面（${iframeSrc}），请确认插件后端路由已成功挂载。`);
              },
            }),
            loadError
              ? React.createElement(
                  'div',
                  { className: 'whk-dag-fallback', role: 'alert' },
                  React.createElement('strong', null, t('title')),
                  React.createElement('div', null, loadError),
                  React.createElement(
                    'button',
                    {
                      type: 'button',
                      onClick: () => {
                        setLoadError('');
                        setReloadTick((n) => n + 1);
                      },
                    },
                    '重新加载',
                  ),
                )
              : null,
          );
        }

        if (ctx.slots && typeof ctx.slots.inject === 'function' && typeof ctx.slots.register === 'function') {
          disposables.push(
            toDisposable(
              ctx.slots.inject('sidebar.panellist', () =>
                ctx.slots.register(
                  {
                    name: 'sidebar.panellist',
                    id: PANEL_ID,
                    order: 35,
                    locale: PLUGIN_ID,
                    label: () => t('panel'),
                  },
                  PanelIcon,
                ),
              ),
            ),
          );

          disposables.push(
            toDisposable(
              ctx.slots.inject('main', () =>
                ctx.slots.register(
                  {
                    name: 'main',
                    key: PANEL_ID,
                    locale: PLUGIN_ID,
                    inject: () => ({}),
                  },
                  PanelPage,
                ),
              ),
            ),
          );
        }

        let disposed = false;
        const cleanup = () => {
          if (disposed) return;
          disposed = true;
          while (disposables.length > 0) {
            const fn = disposables.pop();
            if (typeof fn === 'function') fn();
          }
        };

        if (typeof ctx.effect === 'function') {
          ctx.effect(() => cleanup);
        }

        return cleanup;
      };

      return module.exports;
    },
  });
})();
