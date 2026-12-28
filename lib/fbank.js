// Voice features for the speaker model: the same as python/voicetrust/fbank.py.
const FS = 16000, WIN = 400, HOP = 160, NFFT = 512, BANDS = 80;
const mel = (hz) => 1127 * Math.log(1 + hz / 700);

const WINDOW = Float64Array.from({ length: WIN }, (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (WIN - 1)));

// For every band: its first frequency bin and the weights from there on.
const FILTERS = Array.from({ length: BANDS }, (_, b) => {
  const low = mel(20), step = (mel(8000) - low) / (BANDS + 1);
  const [left, centre, right] = [0, 1, 2].map((k) => low + (b + k) * step);
  const weights = [];
  let first = -1;
  for (let bin = 0; bin < NFFT / 2; bin++) {
    const m = mel((bin * FS) / NFFT);
    const w = Math.min((m - left) / (centre - left), (right - m) / (right - centre));
    if (w > 0) { if (first < 0) first = bin; weights.push(w); }
  }
  return { first: Math.max(first, 0), weights };
});

const COS = Float64Array.from({ length: NFFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / NFFT));
const SIN = Float64Array.from({ length: NFFT / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / NFFT));
const REVERSED = Uint16Array.from({ length: NFFT }, (_, i) => {
  let r = 0;
  for (let bit = 1, v = i; bit < NFFT; bit <<= 1, v >>= 1) r = (r << 1) | (v & 1);
  return r;
});

function fft(re, im) {
  for (let i = 0; i < NFFT; i++) {
    const j = REVERSED[i];
    if (j > i) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let size = 2; size <= NFFT; size *= 2) {
    const half = size / 2, stride = NFFT / size;
    for (let start = 0; start < NFFT; start += size) {
      for (let k = 0; k < half; k++) {
        const a = start + k, b = a + half, c = COS[k * stride], s = SIN[k * stride];
        const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y;
        re[a] += x; im[a] += y;
      }
    }
  }
}

/** audio: 16 kHz mono, -1 to 1. Returns frames x 80 numbers, one frame after another. */
export function fbank(audio) {
  if (audio.length < WIN) throw new Error("audio is too short");
  const frames = 1 + Math.floor((audio.length - WIN) / HOP);
  const out = new Float32Array(frames * BANDS);
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  for (let f = 0; f < frames; f++) {
    let mean = 0;
    for (let i = 0; i < WIN; i++) mean += audio[f * HOP + i];
    mean /= WIN;
    re.fill(0); im.fill(0);
    let before = (audio[f * HOP] - mean) * 32768;
    for (let i = 0; i < WIN; i++) {
      const now = (audio[f * HOP + i] - mean) * 32768;
      re[i] = (now - 0.97 * before) * WINDOW[i];
      before = now;
    }
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      const { first, weights } = FILTERS[b];
      let sum = 0;
      for (let k = 0; k < weights.length; k++) {
        const bin = first + k;
        sum += weights[k] * (re[bin] * re[bin] + im[bin] * im[bin]);
      }
      out[f * BANDS + b] = Math.log(Math.max(sum, 1.1920929e-7));
    }
  }
  return out;
}

/** Subtract each band's average, which removes the constant effect of the microphone. */
export function centred(features) {
  const frames = features.length / BANDS, out = new Float32Array(features.length);
  for (let b = 0; b < BANDS; b++) {
    let mean = 0;
    for (let f = 0; f < frames; f++) mean += features[f * BANDS + b];
    mean /= frames;
    for (let f = 0; f < frames; f++) out[f * BANDS + b] = features[f * BANDS + b] - mean;
  }
  return out;
}
