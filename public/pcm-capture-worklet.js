/**
 * Zero-compression mono Float32 PCM capture AudioWorkletProcessor (48 kHz, 100% user-mode).
 * Captures bit-exact Raw & Enhanced takes locally for loudness-matched A/B and WAV export
 * with zero Opus codec artifacts and zero main-thread stutter during recording.
 */

class PcmCaptureWorkletProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.capturing = false;
    this.maxSamples = 48000 * 30;
    this.written = 0;
    this.chunkBuf = new Float32Array(2048);
    this.chunkPos = 0;

    this.port.onmessage = (event) => {
      const msg = event?.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'start') {
        const rawMax = Number(msg.maxSamples);
        const curSr = typeof sampleRate === 'number' && Number.isFinite(sampleRate) && sampleRate >= 8000
          ? Math.min(192000, Math.round(sampleRate))
          : 48000;
        this.maxSamples = Math.max(4800, Math.min(192000 * 30, Number.isFinite(rawMax) && rawMax > 0 ? Math.floor(rawMax) : curSr * 30));
        this.written = 0;
        this.chunkPos = 0;
        this.capturing = true;
      } else if (msg.type === 'stop') {
        if (!this.capturing) return;
        this._flushFinal();
        this.capturing = false;
        this.port.postMessage({ type: 'done', samples: this.written });
      }
    };
  }

  _flushFinal() {
    if (this.chunkPos > 0) {
      const copy = new Float32Array(this.chunkPos);
      copy.set(this.chunkBuf.subarray(0, this.chunkPos));
      this.port.postMessage({ type: 'chunk', data: copy }, [copy.buffer]);
      this.chunkPos = 0;
    }
  }

  process(inputs) {
    if (!this.capturing) return true;
    const input = inputs[0]?.[0];
    if (!input) return true;

    for (let i = 0; i < input.length; i += 1) {
      if (this.written >= this.maxSamples) {
        this._flushFinal();
        this.capturing = false;
        this.port.postMessage({ type: 'done', samples: this.written });
        break;
      }
      this.chunkBuf[this.chunkPos] = input[i];
      this.chunkPos += 1;
      this.written += 1;
      if (this.chunkPos >= this.chunkBuf.length) {
        const copy = new Float32Array(this.chunkBuf.length);
        copy.set(this.chunkBuf);
        this.port.postMessage({ type: 'chunk', data: copy }, [copy.buffer]);
        this.chunkPos = 0;
      }
    }
    return true;
  }
}

registerProcessor('pcm-capture-worklet', PcmCaptureWorkletProcessor);
