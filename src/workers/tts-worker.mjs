// Local AI voice (Kokoro-82M, Apache-2.0) running in a worker thread so the UI never freezes.
// Model: https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX  (downloaded once, ~90 MB)
import { parentPort, workerData } from 'node:worker_threads';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
let tts = null;
let loading = null;

function encodeWav(samples, sampleRate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

async function load() {
  if (tts) return tts;
  if (!loading) {
    loading = (async () => {
      const tf = await import('@huggingface/transformers');
      if (workerData?.cacheDir) tf.env.cacheDir = workerData.cacheDir;
      const { KokoroTTS } = await import('kokoro-js');
      tts = await KokoroTTS.from_pretrained(MODEL_ID, {
        dtype: 'q8',
        device: 'cpu',
        progress_callback: (p) => parentPort.postMessage({ type: 'progress', status: p.status, file: p.file, progress: p.progress }),
      });
      return tts;
    })().catch((e) => { loading = null; throw e; });
  }
  return loading;
}

parentPort.on('message', async (msg) => {
  try {
    if (msg.type === 'voices') {
      const t = await load();
      const voices = Object.entries(t.voices).map(([id, v]) => ({ id, ...v }));
      parentPort.postMessage({ id: msg.id, ok: true, voices });
    } else if (msg.type === 'speak') {
      const t = await load();
      const audio = await t.generate(msg.text, { voice: msg.voice, speed: msg.speed || 1 });
      const wav = encodeWav(audio.audio, audio.sampling_rate);
      parentPort.postMessage({ id: msg.id, ok: true, wav }, [wav.buffer]);
    }
  } catch (e) {
    parentPort.postMessage({ id: msg.id, ok: false, error: String(e?.message || e) });
  }
});
