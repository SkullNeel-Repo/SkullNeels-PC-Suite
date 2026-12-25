import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  evaluateLocalTriage,
  validateTriageRequest
} from './src/utils/decisionsTriage.mjs';
import {
  rankLocalSemanticMatches,
  validateSemanticSearchRequest
} from './src/utils/semanticMatch.mjs';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const IS_PROD = process.env.NODE_ENV === 'production';

export function createApiApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mode: 'local-offline',
      apiKeyRequired: false,
      capabilities: {
        decisions: true,
        embeddings: true
      }
    });
  });

  app.post('/api/decisions/triage', async (req, res) => {
    const validation = validateTriageRequest(req.body);
    if (!validation.valid || !validation.value) {
      res.status(400).json({ error: validation.error, code: 'INVALID_INPUT' });
      return;
    }

    const result = evaluateLocalTriage(validation.value, 0.65);
    if (!result.ok) {
      res.status(400).json({ error: result.error, code: 'TRIAGE_ERROR' });
      return;
    }
    res.json(result);
  });

  app.post('/api/search/match', async (req, res) => {
    const validation = validateSemanticSearchRequest(req.body);
    if (!validation.valid || !validation.value) {
      res.status(400).json({ error: validation.error, code: 'INVALID_INPUT' });
      return;
    }

    const { query, imageBase64, imageName, topK } = validation.value;
    const result = rankLocalSemanticMatches({ query, imageName, imageBase64, topK });
    res.json(result);
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.', code: 'ROUTE_NOT_FOUND' });
  });

  return app;
}

async function startServer() {
  const app = createApiApp();
  const rootDir = process.cwd();
  const distDir = path.join(rootDir, 'dist');

  if (!IS_PROD || !fs.existsSync(distDir)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: rootDir,
      server: {
        middlewareMode: true,
        hmr: false
      },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const assetsDir = path.join(distDir, 'assets');
    app.use('/assets', express.static(assetsDir));
    app.use(express.static(distDir));
    app.get('/{*splat}', (req, res, next) => {
      const idx = req.path.indexOf('/assets/');
      if (idx > 0) {
        const assetSubpath = req.path.slice(idx + '/assets/'.length);
        const candidate = path.resolve(assetsDir, assetSubpath);
        if (candidate.startsWith(assetsDir + path.sep) && fs.existsSync(candidate)) {
          res.sendFile(candidate);
          return;
        }
      }
      if (path.extname(req.path)) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`[SkullNeel Suite Server] listening on http://${HOST}:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

const currentFile = fileURLToPath(import.meta.url);
const entryFile = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (entryFile === currentFile) {
  startServer().catch((err) => {
    console.error('[SkullNeel Suite Server] Failed to start:', err);
    process.exit(1);
  });
}
