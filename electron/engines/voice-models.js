/**
 * Verified On-Demand Voice Model Pack Manager (100% user-mode, pure ONNX data files).
 *
 * Security invariants:
 * - Zero executables (.exe/.dll/.sys) ever downloaded to %LOCALAPPDATA% or %APPDATA%.
 * - Strict HTTPS host/path allowlist pinned to k2-fsa/sherpa-onnx official GitHub Releases
 *   across redirects (blocks downgrades, SSRF, private IPs, and unexpected hosts).
 * - Mandatory 64-char lowercase SHA-256 verification via crypto.timingSafeEqual.
 * - Atomic .part -> rename write, with immediate tamper deletion on size/hash mismatch.
 * - User-initiated opt-in only — never downloads silently in the background.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const appPaths = require('./app-paths');

const ALLOWED_REDIRECT_HOSTS = new Set([
  'github.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com'
]);
const ALLOWED_INITIAL_PREFIX = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/';
const MAX_REDIRECTS = 5;
const REQUEST_TIMEOUT_MS = 180_000;
const HEX64_RE = /^[a-f0-9]{64}$/;

const VOICE_MODEL_CATALOG = Object.freeze([
  Object.freeze({
    id: 'dpdfnet2_48khz_hr',
    name: 'DPDFNet2 48 kHz HR Denoiser',
    kind: 'denoiser',
    fileName: 'dpdfnet2_48khz_hr.onnx',
    sizeBytes: 10596848,
    sha256: '0b399f8a58dc4d70d8cd97541f5c39869406145193b957d00a03b66070944928',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speech-enhancement-models/dpdfnet2_48khz_hr.onnx',
    license: 'MIT / Apache-2.0',
    summary: '48 kHz fullband DeepFilterNet-family speech enhancement model (pure ONNX weights).',
    runtimeNote: 'Verified pack executes live in dpdfnet-worker.js via bundled ONNX Runtime Web WASM (auto-falls back to RNNoise WASM if CPU falls behind).'
  }),
  Object.freeze({
    id: 'campplus_voxceleb',
    name: 'CAM++ VoxCeleb Speaker Embedding',
    kind: 'speaker_embedding',
    fileName: '3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx',
    sizeBytes: 29596979,
    sha256: '98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx',
    license: 'Apache-2.0',
    summary: '192-dim neural speaker verification embedding model (pure ONNX weights).',
    runtimeNote: 'Verified pack executes live in campplus-worker.js via bundled ONNX Runtime Web WASM (acoustic local voiceprint remains as offline fallback).'
  })
]);

const CATALOG_BY_ID = new Map(VOICE_MODEL_CATALOG.map((m) => [m.id, m]));

function getVoiceModelsDir(userDataPath) {
  return path.join(appPaths.getCanonicalUserDataDir(userDataPath), 'voice-models');
}

function getModelSpec(modelId) {
  if (typeof modelId !== 'string') return null;
  return CATALOG_BY_ID.get(modelId.trim()) || null;
}

function isAllowedModelUrl(rawUrl, isRedirect = false) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_REDIRECT_HOSTS.has(host)) return false;
  if (!isRedirect) {
    return parsed.href.startsWith(ALLOWED_INITIAL_PREFIX);
  }
  return true;
}

function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
  });
}

function safeTimingEqualHex(actualHex, expectedHex) {
  const a = String(actualHex || '').trim().toLowerCase();
  const e = String(expectedHex || '').trim().toLowerCase();
  if (!HEX64_RE.test(a) || !HEX64_RE.test(e)) return false;
  const ab = Buffer.from(a, 'hex');
  const eb = Buffer.from(e, 'hex');
  return ab.length === eb.length && crypto.timingSafeEqual(ab, eb);
}

async function verifyVoiceModelFile(filePath, spec) {
  if (!filePath || !spec || !fs.existsSync(filePath)) {
    return { valid: false, reason: 'missing', actualSha256: '', actualBytes: 0 };
  }
  let stat;
  try {
    stat = fs.lstatSync(filePath);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      return { valid: false, reason: 'not_regular_file', actualSha256: '', actualBytes: 0 };
    }
  } catch {
    return { valid: false, reason: 'stat_failed', actualSha256: '', actualBytes: 0 };
  }
  if (stat.size !== spec.sizeBytes) {
    return { valid: false, reason: 'size_mismatch', actualSha256: '', actualBytes: stat.size };
  }
  const actualSha256 = await computeFileSha256(filePath);
  const valid = safeTimingEqualHex(actualSha256, spec.sha256);
  return {
    valid,
    reason: valid ? 'ok' : 'sha256_mismatch',
    actualSha256,
    actualBytes: stat.size
  };
}

async function getVoiceModelStatus(opts = {}) {
  const dir = getVoiceModelsDir(opts.userDataPath);
  const models = [];
  for (const spec of VOICE_MODEL_CATALOG) {
    const filePath = path.join(dir, spec.fileName);
    let installed = false;
    let verified = false;
    let status = 'not_installed';
    let detail = 'Not downloaded yet';
    if (fs.existsSync(filePath)) {
      const check = await verifyVoiceModelFile(filePath, spec);
      installed = check.valid;
      verified = check.valid;
      status = check.valid ? 'verified' : 'corrupt';
      detail = check.valid
        ? 'Downloaded & SHA-256 verified locally (ready for ONNX Web Worker runtime)'
        : `Integrity check failed (${check.reason}) — delete and re-download`;
    }
    models.push({
      id: spec.id,
      name: spec.name,
      kind: spec.kind,
      fileName: spec.fileName,
      sizeBytes: spec.sizeBytes,
      sha256: spec.sha256,
      license: spec.license,
      summary: spec.summary,
      runtimeNote: spec.runtimeNote,
      installed,
      verified,
      status,
      detail,
      onnxRuntimeBundled: true
    });
  }
  return {
    ok: true,
    modelsDir: dir,
    onnxRuntimeBundled: true,
    models
  };
}

function safeUnlink(p) {
  try {
    if (p && fs.existsSync(p)) fs.unlinkSync(p);
  } catch {}
}

function downloadStreamToPart({ url, partPath, spec, onProgress, httpsMod, redirects = 0 }) {
  return new Promise((resolve, reject) => {
    const isRedirect = redirects > 0;
    if (!isAllowedModelUrl(url, isRedirect)) {
      return reject(new Error(`Blocked non-allowlisted model URL: ${url}`));
    }

    let settled = false;
    let outStream = null;
    const hash = crypto.createHash('sha256');
    let downloaded = 0;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      if (outStream && !outStream.closed) {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          safeUnlink(partPath);
          reject(err);
        };
        outStream.once('close', finish);
        try { outStream.destroy(); } catch { finish(); }
        return;
      }
      safeUnlink(partPath);
      reject(err);
    };

    const req = httpsMod.get(url, {
      headers: { 'User-Agent': 'SkullNeels-PC-Suite-ModelManager' }
    }, (res) => {
      const code = Number(res.statusCode) || 0;
      if (code >= 300 && code < 400 && res.headers?.location) {
        res.resume();
        if (redirects >= MAX_REDIRECTS) {
          return fail(new Error('Too many redirects while downloading model pack.'));
        }
        let nextUrl;
        try {
          nextUrl = new URL(res.headers.location, url).href;
        } catch {
          return fail(new Error('Invalid redirect location header.'));
        }
        if (!isAllowedModelUrl(nextUrl, true)) {
          return fail(new Error(`Redirect blocked outside HTTPS allowlist: ${nextUrl}`));
        }
        settled = true;
        return downloadStreamToPart({ url: nextUrl, partPath, spec, onProgress, httpsMod, redirects: redirects + 1 })
          .then(resolve, reject);
      }

      if (code !== 200) {
        res.resume();
        return fail(new Error(`Model download failed with HTTP ${code}.`));
      }

      outStream = fs.createWriteStream(partPath);
      outStream.on('error', fail);
      let lastReportAt = 0;

      res.on('data', (chunk) => {
        if (settled) return;
        downloaded += chunk.length;
        if (downloaded > spec.sizeBytes + 4096) {
          res.destroy();
          return fail(new Error('Model pack exceeded expected size — aborted and deleted.'));
        }
        hash.update(chunk);
        outStream.write(chunk);
        const now = Date.now();
        if (typeof onProgress === 'function' && now - lastReportAt >= 150) {
          lastReportAt = now;
          onProgress({
            modelId: spec.id,
            downloadedBytes: downloaded,
            totalBytes: spec.sizeBytes,
            percent: Math.min(99, Math.round((downloaded / spec.sizeBytes) * 100))
          });
        }
      });

      res.on('error', fail);
      res.on('end', () => {
        if (settled) return;
        outStream.end(() => {
          if (settled) return;
          settled = true;
          resolve({ downloaded, actualSha256: hash.digest('hex').toLowerCase() });
        });
      });
    });

    req.setTimeout(REQUEST_TIMEOUT_MS, () => {
      req.destroy(new Error('Model download timed out.'));
    });
    req.on('error', fail);
  });
}

async function downloadVoiceModel(modelId, opts = {}) {
  const spec = getModelSpec(modelId);
  if (!spec) {
    return { ok: false, error: 'Unknown voice model pack ID.' };
  }
  if (!isAllowedModelUrl(spec.url, false)) {
    return { ok: false, error: 'Model URL rejected by HTTPS allowlist.' };
  }

  const dir = getVoiceModelsDir(opts.userDataPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const finalPath = path.join(dir, spec.fileName);
  const partPath = `${finalPath}.part`;
  safeUnlink(partPath);

  const httpsMod = opts.httpsMod || https;
  try {
    const res = await downloadStreamToPart({
      url: spec.url,
      partPath,
      spec,
      onProgress: opts.onProgress,
      httpsMod
    });

    if (res.downloaded !== spec.sizeBytes) {
      safeUnlink(partPath);
      return { ok: false, error: `Size verification failed (${res.downloaded} vs ${spec.sizeBytes} bytes) — file deleted.` };
    }
    if (!safeTimingEqualHex(res.actualSha256, spec.sha256)) {
      safeUnlink(partPath);
      return { ok: false, error: 'SHA-256 checksum mismatch — downloaded file deleted immediately.' };
    }

    fs.renameSync(partPath, finalPath);
    if (typeof opts.onProgress === 'function') {
      opts.onProgress({
        modelId: spec.id,
        downloadedBytes: spec.sizeBytes,
        totalBytes: spec.sizeBytes,
        percent: 100
      });
    }
    return {
      ok: true,
      modelId: spec.id,
      fileName: spec.fileName,
      sizeBytes: spec.sizeBytes,
      sha256: res.actualSha256,
      verified: true
    };
  } catch (err) {
    safeUnlink(partPath);
    return { ok: false, error: err?.message || 'Could not download voice model pack.' };
  }
}

async function deleteVoiceModel(modelId, opts = {}) {
  const spec = getModelSpec(modelId);
  if (!spec) {
    return { ok: false, error: 'Unknown voice model pack ID.' };
  }
  const dir = getVoiceModelsDir(opts.userDataPath);
  const finalPath = path.join(dir, spec.fileName);
  const partPath = `${finalPath}.part`;
  safeUnlink(partPath);
  safeUnlink(finalPath);
  return { ok: true, modelId: spec.id };
}

module.exports = {
  VOICE_MODEL_CATALOG,
  getModelSpec,
  isAllowedModelUrl,
  getVoiceModelsDir,
  verifyVoiceModelFile,
  getVoiceModelStatus,
  downloadVoiceModel,
  deleteVoiceModel
};
