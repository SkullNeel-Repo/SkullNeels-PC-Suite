import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import {
  buildTriageQuestions,
  validateQuestionsMap,
  validateTriageRequest,
  normalizeDecisionResponse
} from './src/utils/decisionsTriage.mjs';
import {
  SUITE_KNOWLEDGE_CORPUS,
  rankCandidatesByEmbedding,
  validateSemanticSearchRequest
} from './src/utils/semanticMatch.mjs';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

let cachedCorpusEmbeddings: Array<{
  id: string;
  title: string;
  category: string;
  route: string;
  subTab: string | null;
  description: string;
  embedding: number[];
}> | null = null;
let corpusPromise: Promise<typeof cachedCorpusEmbeddings> | null = null;

function getApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

function createDecisionsClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

function createEmbeddingClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

function mapGeminiError(err: unknown): { status: number; code: string; message: string; hint?: string } {
  const anyErr = err as { status?: number; statusCode?: number; code?: string | number; message?: string };
  const rawMessage = typeof anyErr?.message === 'string' ? anyErr.message : 'Unexpected Gemini API error.';
  const numericStatus = Number(anyErr?.status || anyErr?.statusCode || 0);

  if (numericStatus === 400 || /INVALID_ARGUMENT|API_KEY_INVALID|safety|prohibited_content|content_blocked/i.test(rawMessage)) {
    const isKeyInvalid = /API_KEY_INVALID/i.test(rawMessage);
    return {
      status: 400,
      code: isKeyInvalid ? 'API_KEY_INVALID' : 'BAD_REQUEST',
      message: isKeyInvalid
        ? 'The configured GEMINI_API_KEY was rejected by the Gemini API.'
        : 'The request was rejected by the Gemini API (invalid input or safety filter).',
      hint: isKeyInvalid ? 'Verify GEMINI_API_KEY in Settings > Secrets.' : undefined
    };
  }
  if (numericStatus === 403 || /PERMISSION_DENIED/i.test(rawMessage)) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'Permission denied by the Gemini API for this key.',
      hint: 'Check GEMINI_API_KEY in Settings > Secrets.'
    };
  }
  if (numericStatus === 404 || /NOT_FOUND/i.test(rawMessage)) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message: 'Requested Gemini model or endpoint was not found.'
    };
  }
  if (numericStatus === 429 || /RESOURCE_EXHAUSTED/i.test(rawMessage)) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: 'Gemini API rate limit or quota exceeded.',
      hint: 'Wait briefly and retry, or check quota in Settings > Secrets.'
    };
  }
  return {
    status: numericStatus >= 400 && numericStatus < 600 ? numericStatus : 502,
    code: 'UPSTREAM_ERROR',
    message: rawMessage.slice(0, 320)
  };
}

async function ensureCorpusEmbeddings(embedAi: GoogleGenAI) {
  if (cachedCorpusEmbeddings) return cachedCorpusEmbeddings;
  if (corpusPromise) return corpusPromise;

  corpusPromise = (async () => {
    const response = await embedAi.models.embedContent({
      model: 'gemini-embedding-2',
      contents: SUITE_KNOWLEDGE_CORPUS.map(
        (item) => `${item.title} (${item.category}): ${item.description} ${item.embedText}`
      )
    });

    const vectors = response.embeddings || [];
    if (vectors.length !== SUITE_KNOWLEDGE_CORPUS.length) {
      throw new Error(`Expected ${SUITE_KNOWLEDGE_CORPUS.length} corpus embeddings, received ${vectors.length}.`);
    }

    const mapped = SUITE_KNOWLEDGE_CORPUS.map((item, idx) => ({
      id: item.id,
      title: item.title,
      category: item.category,
      route: item.route,
      subTab: item.subTab,
      description: item.description,
      embedding: vectors[idx]?.values || []
    }));

    cachedCorpusEmbeddings = mapped;
    return mapped;
  })();

  try {
    return await corpusPromise;
  } finally {
    corpusPromise = null;
  }
}

export function createApiApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    const hasKey = Boolean(getApiKey());
    res.json({
      ok: true,
      capabilities: {
        decisions: hasKey,
        embeddings: hasKey
      }
    });
  });

  app.post('/api/decisions/triage', async (req, res) => {
    const validation = validateTriageRequest(req.body);
    if (!validation.valid || !validation.value) {
      res.status(400).json({ error: validation.error, code: 'INVALID_INPUT' });
      return;
    }

    const apiKey = getApiKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        code: 'API_KEY_MISSING',
        hint: 'Configure GEMINI_API_KEY in Settings > Secrets.'
      });
      return;
    }

    const { targetType, itemTitle, diagnosticText } = validation.value;
    const questions = buildTriageQuestions(targetType);
    const qCheck = validateQuestionsMap(questions);
    if (!qCheck.valid) {
      res.status(500).json({ error: qCheck.error, code: 'QUESTION_SCHEMA_ERROR' });
      return;
    }

    try {
      const decisionsAi = createDecisionsClient(apiKey);
      const structuredInput = {
        target_type: targetType,
        item_title: itemTitle,
        diagnostic_report: diagnosticText
      };

      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-1',
        input: [{ type: 'text', text: JSON.stringify(structuredInput) }],
        questions: questions as Record<string, any>
      });

      const normalized = normalizeDecisionResponse(result, questions, 0.65);
      if (!normalized.ok) {
        res.status(400).json({
          error: normalized.error,
          code: normalized.blocked ? 'CONTENT_BLOCKED' : 'EMPTY_DECISION_RESPONSE',
          promptFeedback: normalized.promptFeedback || null
        });
        return;
      }

      res.json({
        ok: true,
        targetType,
        itemTitle,
        model: normalized.model,
        usage: normalized.usage,
        answers: normalized.answers
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({
        error: mapped.message,
        code: mapped.code,
        hint: mapped.hint
      });
    }
  });

  app.post('/api/search/match', async (req, res) => {
    const validation = validateSemanticSearchRequest(req.body);
    if (!validation.valid || !validation.value) {
      res.status(400).json({ error: validation.error, code: 'INVALID_INPUT' });
      return;
    }

    const apiKey = getApiKey();
    if (!apiKey) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        code: 'API_KEY_MISSING',
        hint: 'Configure GEMINI_API_KEY in Settings > Secrets.'
      });
      return;
    }

    const { query, imageBase64, imageMimeType, topK } = validation.value;

    try {
      const embedAi = createEmbeddingClient(apiKey);
      const corpus = await ensureCorpusEmbeddings(embedAi);
      if (!corpus) {
        res.status(502).json({ error: 'Unable to build semantic index embeddings.', code: 'INDEX_ERROR' });
        return;
      }

      const queryParts: Array<string | { inlineData: { data: string; mimeType: string } }> = [];
      if (query) queryParts.push(query);
      if (imageBase64) {
        queryParts.push({
          inlineData: {
            data: imageBase64,
            mimeType: imageMimeType
          }
        });
      }

      const queryEmbeddingRes = await embedAi.models.embedContent({
        model: 'gemini-embedding-2',
        contents: queryParts.length === 1 ? queryParts[0] : queryParts
      });

      const queryVector = queryEmbeddingRes.embeddings?.[0]?.values || [];
      if (queryVector.length === 0) {
        res.status(502).json({ error: 'Embedding model returned an empty vector.', code: 'EMPTY_EMBEDDING' });
        return;
      }

      const matches = rankCandidatesByEmbedding(queryVector, corpus, topK);
      res.json({
        ok: true,
        model: 'gemini-embedding-2',
        mode: query && imageBase64 ? 'multimodal' : imageBase64 ? 'image' : 'text',
        dimensions: queryVector.length,
        matches
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({
        error: mapped.message,
        code: mapped.code,
        hint: mapped.hint
      });
    }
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

  if (!IS_PROD) {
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
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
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
