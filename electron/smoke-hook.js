const crypto = require('crypto');
const http = require('http');

function tokensEqual(expectedHex, provided) {
  if (typeof expectedHex !== 'string' || typeof provided !== 'string') return false;
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(provided.trim(), 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function createSmokeController({
  app,
  BrowserWindow,
  session,
  screen,
  smokeToken,
  getMainWindow,
  onRequestQuit
}) {
  const traps = {
    consoleErrors: [],
    cspViolations: [],
    didFailLoads: [],
    failedAssets: [],
    renderProcessGone: [],
    mainExceptions: [],
    pageErrors: []
  };

  let mainReady = false;
  let server = null;
  let readyPrinted = false;
  const attachedWebContents = new WeakSet();

  const attachProcessTraps = () => {
    process.on('uncaughtException', (err) => {
      traps.mainExceptions.push(err?.stack || err?.message || String(err));
    });
    process.on('unhandledRejection', (reason) => {
      traps.mainExceptions.push(reason?.stack || reason?.message || String(reason));
    });
  };

  const attachWebContentsTraps = (wc) => {
    if (!wc || attachedWebContents.has(wc)) return;
    attachedWebContents.add(wc);

    wc.on('console-message', (details, legacyLevel, legacyMessage, legacyLine, legacySourceId) => {
      const message = String(details?.message ?? legacyMessage ?? '');
      const level = details?.level ?? legacyLevel;
      const sourceId = String(details?.sourceId ?? legacySourceId ?? '');
      const line = Number(details?.lineNumber ?? legacyLine ?? 0);

      if (message.startsWith('[SMOKE_TRAP:CSP]')) {
        traps.cspViolations.push({ message, sourceId, line });
        return;
      }
      if (message.startsWith('[SMOKE_TRAP:ASSET]')) {
        traps.failedAssets.push({ url: message, sourceId, line });
        return;
      }
      if (message.startsWith('[SMOKE_TRAP:PAGE_ERROR]') || message.startsWith('[SMOKE_TRAP:UNHANDLED_REJECTION]')) {
        traps.pageErrors.push({ message, sourceId, line });
        return;
      }

      if (/Content Security Policy|CSP|securitypolicyviolation|Refused to (?:load|execute|connect|apply|frame)/i.test(message)) {
        traps.cspViolations.push({ message, sourceId, line });
        return;
      }

      const isErr = level === 'error' || level === 3;
      if (isErr) {
        traps.consoleErrors.push({ message, sourceId, line });
      }
    });

    wc.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
      traps.didFailLoads.push({ errorCode, errorDescription, validatedURL, isMainFrame });
    });

    wc.on('did-fail-provisional-load', (_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
      traps.didFailLoads.push({ errorCode, errorDescription, validatedURL, isMainFrame, provisional: true });
    });

    wc.on('render-process-gone', (_e, details) => {
      traps.renderProcessGone.push({ reason: details?.reason || 'unknown', exitCode: details?.exitCode ?? null });
    });

    wc.on('preload-error', (_e, preloadPath, error) => {
      traps.mainExceptions.push(`Preload error (${preloadPath}): ${error?.message || String(error)}`);
    });

    wc.on('dom-ready', () => {
      wc.executeJavaScript(`
        (() => {
          if (window.__snSmokeTrapsInstalled) return;
          window.__snSmokeTrapsInstalled = true;
          document.addEventListener('securitypolicyviolation', (e) => {
            console.error('[SMOKE_TRAP:CSP]', e.violatedDirective || '', e.blockedURI || '(inline)');
          });
          window.addEventListener('error', (e) => {
            const t = e && e.target;
            if (t && t !== window && (t.tagName === 'IMG' || t.tagName === 'SCRIPT' || t.tagName === 'LINK')) {
              console.error('[SMOKE_TRAP:ASSET]', t.tagName, t.src || t.href || 'unknown');
            } else if (e && e.message) {
              console.error('[SMOKE_TRAP:PAGE_ERROR]', e.message);
            }
          }, true);
          window.addEventListener('unhandledrejection', (e) => {
            const msg = e && e.reason ? (e.reason.message || String(e.reason)) : 'Unknown rejection';
            console.error('[SMOKE_TRAP:UNHANDLED_REJECTION]', msg);
          });
        })();
      `).catch(() => {});
    });
  };

  const attachAppTraps = () => {
    app.on('web-contents-created', (_event, wc) => {
      attachWebContentsTraps(wc);
    });

    try {
      const ses = session?.defaultSession;
      if (ses && ses.webRequest) {
        ses.webRequest.onErrorOccurred((details) => {
          if (details?.url?.startsWith('file://')) {
            traps.failedAssets.push({ url: details.url, error: details.error || 'ERR_FAILED' });
          }
        });
        ses.webRequest.onCompleted((details) => {
          if (details?.url?.startsWith('file://') && Number(details.statusCode) >= 400) {
            traps.failedAssets.push({ url: details.url, error: `HTTP_${details.statusCode}` });
          }
        });
      }
    } catch {}
  };

  const getHudBoundsSnapshot = () => {
    const wins = BrowserWindow.getAllWindows();
    const result = {
      statsHud: { exists: false, visible: false, bounds: null },
      netHud: { exists: false, visible: false, bounds: null },
      mainWindow: { exists: false, visible: false, bounds: null }
    };
    for (const win of wins) {
      if (!win || win.isDestroyed()) continue;
      let url = '';
      try { url = win.webContents.getURL(); } catch {}
      const info = {
        exists: true,
        visible: win.isVisible(),
        bounds: win.getBounds()
      };
      if (url.includes('overlay.html')) {
        result.statsHud = info;
      } else if (url.includes('tray-widget.html')) {
        result.netHud = info;
      } else if (win === getMainWindow()) {
        result.mainWindow = info;
      }
    }
    return result;
  };

  const inspectHudWindow = async (win) => {
    if (!win || win.isDestroyed()) {
      return { exists: false, visible: false, bounds: null, dom: null, pixels: null };
    }
    const bounds = win.getBounds();
    const visible = win.isVisible();
    let dom = null;
    try {
      dom = await win.webContents.executeJavaScript(`(() => {
        const root = document.getElementById('hudRoot') || document.getElementById('deckRoot');
        if (!root) {
          return {
            hasBridge: Boolean(window.hudBridge),
            hasRoot: false,
            text: '',
            rect: null,
            style: null
          };
        }
        const r = root.getBoundingClientRect();
        const cs = window.getComputedStyle(root);
        return {
          hasBridge: Boolean(window.hudBridge),
          hasRoot: true,
          text: (root.innerText || root.textContent || '').replace(/\\s+/g, ' ').trim(),
          rect: { x: r.x, y: r.y, width: r.width, height: r.height },
          style: { display: cs.display, visibility: cs.visibility, opacity: cs.opacity }
        };
      })()`, true);
    } catch (err) {
      dom = { error: err?.message || String(err) };
    }

    let pixels = null;
    try {
      const img = await win.capturePage();
      const empty = img.isEmpty();
      const size = img.getSize();
      const buf = img.toBitmap();
      let nonTransparentPixels = 0;
      let coloredPixels = 0;
      for (let i = 0; i + 3 < buf.length; i += 4) {
        const b = buf[i];
        const g = buf[i + 1];
        const r = buf[i + 2];
        const a = buf[i + 3];
        if (a > 0) {
          nonTransparentPixels += 1;
          if (r > 0 || g > 0 || b > 0) {
            coloredPixels += 1;
          }
        }
      }
      pixels = {
        empty,
        width: size.width,
        height: size.height,
        totalPixels: Math.floor(buf.length / 4),
        nonTransparentPixels,
        coloredPixels
      };
    } catch (err) {
      pixels = { error: err?.message || String(err) };
    }

    return { exists: true, visible, bounds, dom, pixels };
  };

  const inspectAllHuds = async () => {
    const wins = BrowserWindow.getAllWindows();
    let statsWin = null;
    let netWin = null;
    for (const win of wins) {
      if (!win || win.isDestroyed()) continue;
      let url = '';
      try { url = win.webContents.getURL(); } catch {}
      if (url.includes('overlay.html')) statsWin = win;
      else if (url.includes('tray-widget.html')) netWin = win;
    }
    const [statsHud, netHud] = await Promise.all([
      inspectHudWindow(statsWin),
      inspectHudWindow(netWin)
    ]);
    return { statsHud, netHud };
  };

  const emitReadyIfPossible = () => {
    if (readyPrinted || !mainReady || !server) return;
    const addr = server.address();
    if (!addr || !addr.port) return;
    readyPrinted = true;
    process.stdout.write(`SN_SMOKE_READY=${JSON.stringify({ port: addr.port, pid: process.pid })}\n`);
  };

  const startControlServer = () => {
    if (server) return;
    server = http.createServer(async (req, res) => {
      const provided = req.headers['x-smoke-token'];
      if (!tokensEqual(smokeToken, provided)) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Unauthorized smoke token' }));
        return;
      }

      const urlPath = (req.url || '/').split('?')[0];

      const sendJson = (code, data) => {
        res.writeHead(code, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
      };

      const readBody = () => new Promise((resolve) => {
        const chunks = [];
        req.on('data', c => chunks.push(c));
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      });

      try {
        if (req.method === 'GET' && urlPath === '/status') {
          sendJson(200, {
            ok: true,
            ready: mainReady,
            pid: process.pid,
            traps,
            windows: getHudBoundsSnapshot()
          });
          return;
        }

        if (req.method === 'GET' && urlPath === '/hud-bounds') {
          sendJson(200, { ok: true, ...getHudBoundsSnapshot() });
          return;
        }

        if (req.method === 'GET' && urlPath === '/hud-inspect') {
          const huds = await inspectAllHuds();
          const primaryDisplay = screen && typeof screen.getPrimaryDisplay === 'function'
            ? screen.getPrimaryDisplay()
            : null;
          sendJson(200, {
            ok: true,
            primaryDisplay: primaryDisplay ? { bounds: primaryDisplay.bounds, workArea: primaryDisplay.workArea, scaleFactor: primaryDisplay.scaleFactor } : null,
            ...huds
          });
          return;
        }

        if (req.method === 'POST' && urlPath === '/ctrl-k') {
          const win = getMainWindow();
          if (!win || win.isDestroyed()) {
            sendJson(500, { ok: false, error: 'Main window unavailable' });
            return;
          }
          win.focus();
          win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] });
          win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'K', modifiers: ['control'] });
          sendJson(200, { ok: true });
          return;
        }

        if (req.method === 'POST' && urlPath === '/eval') {
          const raw = await readBody();
          const { code } = JSON.parse(raw || '{}');
          const win = getMainWindow();
          if (!win || win.isDestroyed()) {
            sendJson(500, { ok: false, error: 'Main window unavailable' });
            return;
          }
          const result = await win.webContents.executeJavaScript(String(code || ''), true);
          sendJson(200, { ok: true, result });
          return;
        }

        if (req.method === 'POST' && urlPath === '/quit') {
          sendJson(200, { ok: true });
          setImmediate(() => {
            try { close(); } catch {}
            onRequestQuit?.();
          });
          return;
        }

        sendJson(404, { ok: false, error: 'Not found' });
      } catch (err) {
        sendJson(500, { ok: false, error: err?.message || String(err) });
      }
    });

    server.listen(0, '127.0.0.1', () => {
      emitReadyIfPossible();
    });
  };

  const markMainWindowReady = (win) => {
    if (!win || win.isDestroyed()) return;
    attachWebContentsTraps(win.webContents);
    win.webContents.once('did-finish-load', () => {
      mainReady = true;
      emitReadyIfPossible();
    });
  };

  const close = () => {
    if (server) {
      try { server.close(); } catch {}
      server = null;
    }
  };

  attachProcessTraps();

  return {
    traps,
    attachAppTraps,
    attachWebContentsTraps,
    startControlServer,
    markMainWindowReady,
    close
  };
}

module.exports = {
  createSmokeController
};
