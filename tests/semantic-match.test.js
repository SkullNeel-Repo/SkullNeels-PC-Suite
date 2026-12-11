const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let mod;

test.before(async () => {
  const url = pathToFileURL(path.join(__dirname, '..', 'src', 'utils', 'semanticMatch.mjs')).href;
  mod = await import(url);
});

test('cosineSimilarity computes exact similarity for identical, orthogonal, opposite, and edge vectors', () => {
  assert.ok(Math.abs(mod.cosineSimilarity([1, 2, 3], [1, 2, 3]) - 1) < 1e-9);
  assert.ok(Math.abs(mod.cosineSimilarity([1, 0, 0], [0, 1, 0]) - 0) < 1e-9);
  assert.ok(Math.abs(mod.cosineSimilarity([2, -1], [-2, 1]) - (-1)) < 1e-9);
  assert.equal(mod.cosineSimilarity([0, 0, 0], [1, 2, 3]), 0);
  assert.equal(mod.cosineSimilarity([1, 2], [1, 2, 3]), 0);
  assert.equal(mod.cosineSimilarity([], []), 0);
});

test('rankCandidatesByEmbedding sorts descending with deterministic tie-breaking and topK limit', () => {
  const queryVec = [1, 0, 0];
  const candidates = [
    { id: 'c', title: 'Low match', category: 'Test', route: 'overview', description: 'Low', embedding: [0.1, 0.9, 0] },
    { id: 'b', title: 'Tie match B', category: 'Test', route: 'overview', description: 'B', embedding: [1, 0, 0] },
    { id: 'a', title: 'Tie match A', category: 'Test', route: 'overview', description: 'A', embedding: [1, 0, 0] },
    { id: 'd', title: 'Mid match', category: 'Test', route: 'overview', description: 'Mid', embedding: [0.7, 0.7, 0] }
  ];

  const ranked = mod.rankCandidatesByEmbedding(queryVec, candidates, 3);
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].id, 'a');
  assert.equal(ranked[1].id, 'b');
  assert.equal(ranked[2].id, 'd');
  assert.ok(ranked[0].similarity >= ranked[1].similarity);
  assert.ok(ranked[1].similarity > ranked[2].similarity);
});

test('validateSemanticSearchRequest validates text-only, multimodal image, and rejects invalid requests', () => {
  const empty = mod.validateSemanticSearchRequest({ query: '   ' });
  assert.equal(empty.valid, false);

  const textOk = mod.validateSemanticSearchRequest({ query: '  high ping latency spikes  ', topK: 4 });
  assert.equal(textOk.valid, true);
  assert.equal(textOk.value.query, 'high ping latency spikes');
  assert.equal(textOk.value.topK, 4);

  const validPngBase64 = Buffer.from('fake-png-bytes').toString('base64');
  const imgOk = mod.validateSemanticSearchRequest({
    query: '',
    imageBase64: validPngBase64,
    imageMimeType: 'image/png'
  });
  assert.equal(imgOk.valid, true);
  assert.equal(imgOk.value.imageMimeType, 'image/png');

  const badMime = mod.validateSemanticSearchRequest({
    query: 'error',
    imageBase64: validPngBase64,
    imageMimeType: 'image/svg+xml'
  });
  assert.equal(badMime.valid, false);
});

test('SUITE_KNOWLEDGE_CORPUS has unique ids and excludes removed 3D Rig Studio', () => {
  assert.ok(Array.isArray(mod.SUITE_KNOWLEDGE_CORPUS));
  assert.ok(mod.SUITE_KNOWLEDGE_CORPUS.length >= 10);
  const ids = new Set(mod.SUITE_KNOWLEDGE_CORPUS.map((c) => c.id));
  assert.equal(ids.size, mod.SUITE_KNOWLEDGE_CORPUS.length);
  assert.ok(!ids.has('hardware-studio-3d'));
  assert.ok(ids.has('gaming-ultra-mode'));
});
