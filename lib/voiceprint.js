// The voiceprint: 192 numbers that describe a voice. Kept in this browser only.
const KEY = "voicetrust.voice";
export const MODEL = "ecapa512";

export function combine(vectors) {
  const sum = vectors[0].map((_, i) => vectors.reduce((s, v) => s + v[i], 0));
  const size = Math.hypot(...sum);
  return sum.map((v) => v / size);
}

export const similarity = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const probability = (score, rule) => 1 / (1 + Math.exp(-(rule.slope * score + rule.offset)));

/** Which clip does not sound like the others? -1 when all of them agree. */
export function oddOneOut(vectors, rule, sure = 0.9) {
  const pairs = vectors.map((a, i) => vectors.filter((_, j) => j !== i).map((b) => probability(similarity(a, b), rule)));
  if (pairs.flat().every((p) => p >= sure)) return -1;
  const total = pairs.map((p) => p.reduce((s, v) => s + v, 0));
  return total.indexOf(Math.min(...total));
}

// Some browsers block storage; even naming localStorage can then fail.
const browser = { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v), removeItem: (k) => localStorage.removeItem(k) };

/** Returns false if this browser does not allow saving. */
export function save(vector, storage = browser) {
  try {
    storage.setItem(KEY, JSON.stringify({ model: MODEL, saved: new Date().toISOString(), vector: Array.from(vector) }));
    return true;
  } catch { return false; }
}

export function load(storage = browser) {
  try {
    const v = JSON.parse(storage.getItem(KEY));
    return v?.model === MODEL && v.vector?.length ? v : null;
  } catch { return null; }
}

export function forget(storage = browser) {
  try { storage.removeItem(KEY); } catch { /* nothing was saved */ }
}
