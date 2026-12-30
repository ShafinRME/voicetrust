// How usable is a recording? Loudness is measured only between 300 and 3400 Hz, where speech is.
// Otherwise the rumble of a fan or a bus looks like loud noise, although it does not hide the voice.
const FS = 16000, WIN = 400, HOP = 160;
export const NEED_SPEECH_S = 2.5; // Day 5: 3-second clips, with 2.4 s of speech, were as good as long ones
export const NEED_SNR_DB = 12;    // reached when the voice is really about 10 dB above the noise
const QUIET_PEAK = 0.003, CLIPPED_SHARE = 0.01;

/** Second-order high-pass at 300 Hz, then low-pass at 3400 Hz. Remembers its state between pieces. */
export class BandFilter {
  constructor(rate) {
    this.stages = [[300, true], [3400, false]].map(([hz, high]) => {
      const k = Math.tan((Math.PI * hz) / rate), norm = 1 / (1 + Math.SQRT2 * k + k * k), b = high ? norm : k * k * norm;
      return { b0: b, b1: high ? -2 * b : 2 * b, b2: b, a1: 2 * (k * k - 1) * norm, a2: (1 - Math.SQRT2 * k + k * k) * norm, s1: 0, s2: 0 };
    });
  }
  run(audio) {
    const out = Float64Array.from(audio);
    for (const f of this.stages) {
      for (let i = 0; i < out.length; i++) {
        const x = out[i], y = f.b0 * x + f.s1;
        f.s1 = f.b1 * x - f.a1 * y + f.s2;
        f.s2 = f.b2 * x - f.a2 * y;
        out[i] = y;
      }
    }
    return out;
  }
}

/** Loudness in the speech range, for every 10 ms, in dB. */
export function levels(audio) {
  const n = audio.length < WIN ? 0 : 1 + Math.floor((audio.length - WIN) / HOP), x = new BandFilter(FS).run(audio);
  return Float64Array.from({ length: n }, (_, f) => {
    let sum = 0;
    for (let i = 0; i < WIN; i++) sum += x[f * HOP + i] ** 2;
    return 10 * Math.log10(sum / WIN + 1e-12);
  });
}

function percentile(values, p) {
  const sorted = Float64Array.from(values).sort(), at = (p / 100) * (sorted.length - 1), low = Math.floor(at);
  return sorted[low] + (at - low) * ((sorted[low + 1] ?? sorted[low]) - sorted[low]);
}

/** Which moments are speech: near the loudest one, and clearly above the background. */
export function isSpeech(level) {
  if (!level.length) return [];
  const limit = Math.max(percentile(level, 100) - 30, percentile(level, 10) + 6, -75);
  return Array.from(level, (v) => v > limit);
}

export function measure(audio) {
  const level = levels(audio);
  if (!level.length) return { speech_s: 0, snr_db: 0 };
  return { speech_s: isSpeech(level).filter(Boolean).length * 0.01, snr_db: percentile(level, 95) - percentile(level, 10) };
}

/** Why this clip cannot be used to enrol, or null if it is fine. */
export function problems(audio) {
  let peak = 0, clipped = 0;
  for (const v of audio) { const a = Math.abs(v); if (a > peak) peak = a; if (a >= 0.99) clipped++; }
  if (audio.length < WIN) return "too_short";
  if (peak < QUIET_PEAK) return "too_quiet";
  if (clipped > CLIPPED_SHARE * audio.length) return "too_loud";
  const q = measure(audio);
  if (q.snr_db < NEED_SNR_DB) return "too_noisy";
  if (q.speech_s < NEED_SPEECH_S) return "too_short";
  return null;
}

/** Cut the silence before and after the speech to 0.3 s. Long silence changes the voiceprint. */
export function trim(audio, keep = 4800) {
  const speech = isSpeech(levels(audio)), first = speech.indexOf(true), last = speech.lastIndexOf(true);
  if (first < 0) return audio;
  return audio.slice(Math.max(0, first * HOP - keep), Math.min(audio.length, last * HOP + WIN + keep));
}

/**
 * Remove 10 ms pieces more than 55 dB below the speech, as python/voicetrust/quality.py does.
 * Some headsets, phones and sound files put perfect silence between words, and the voice
 * model then hears different people as alike. A normal room is never this quiet.
 */
export function withoutDeadAir(audio, below = 55) {
  const n = Math.floor(audio.length / 160);
  if (n < 10) return audio;
  const level = Array.from({ length: n }, (_, i) => {
    let sum = 0;
    for (let k = i * 160; k < (i + 1) * 160; k++) sum += audio[k] * audio[k];
    return 10 * Math.log10(sum / 160 + 1e-12);
  });
  const loud = percentile(level, 95), kept = level.flatMap((v, i) => (v > loud - below ? [i] : []));
  if (kept.length < 10) return audio;
  if (kept.length === n) return audio.subarray(0, n * 160);
  const out = new Float32Array(kept.length * 160);
  kept.forEach((i, k) => out.set(audio.subarray(i * 160, (i + 1) * 160), k * 160));
  return out;
}
