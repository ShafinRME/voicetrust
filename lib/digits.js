// Random numbers against replayed recordings. The same rules as python/voicetrust/digits.py.
// Set on tuning speakers; see reports/day11_accent.json. Zero is never asked: it was misheard most.
export const ASKED = 5, LOWEST = 1, LIMIT = -5.9018;
const CLASSES = 22;                  // 0 nothing, 1-10 English 0-9, 11-20 Bangla 0-9, 21 another word

/** A fair random whole number below n, from the browser's secure generator. */
function below(n) {
  const box = new Uint8Array(1), limit = 256 - (256 % n);
  do crypto.getRandomValues(box); while (box[0] >= limit);
  return box[0] % n;
}

/** New digits to say, never close to the last ones. */
export function challenge(last = null) {
  for (;;) {
    const size = 10 - LOWEST, digits = [below(size)];
    while (digits.length < ASKED) digits.push((digits.at(-1) + 1 + below(size - 1)) % size);
    const asked = digits.map((d) => d + LOWEST);
    if (!last || distance(asked, last) > 1) return asked;
  }
}

/** The digits 1 to 9 in random order, to save a voice with. */
export function row() {
  const left = [1, 2, 3, 4, 5, 6, 7, 8, 9], out = [];
  while (left.length) out.push(...left.splice(below(left.length), 1));
  return out;
}

/** The listener's scores -> digits; null is a word that is not a digit. */
export function read(scores) {
  const heard = [];
  for (let at = 0, before = 0; at < scores.length; at += CLASSES) {
    let best = 0;
    for (let k = 1; k < CLASSES; k++) if (scores[at + k] > scores[at + best]) best = k;
    if (best && best !== before) heard.push(best <= 20 ? (best - 1) % 10 : null);
    before = best;
  }
  return heard;
}

/** The fewest digits to change, add or remove. */
export function distance(asked, heard) {
  let row = heard.map((_, j) => j + 1);
  row.unshift(0);
  asked.forEach((a, i) => {
    const next = [i + 1];
    heard.forEach((h, j) => next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (a !== h))));
    row = next;
  });
  return row.at(-1);
}

const both = (a, b) => {
  const high = Math.max(a, b);
  return high === -Infinity ? high : high + Math.log1p(Math.exp(Math.min(a, b) - high));
};

/**
 * How well the asked digits explain the sound: about 0 is perfect, far below is not at all.
 * Adds up every way to place the digits in time, all in English or all in Bangla, and
 * compares with the best path of any words. The same as fit in python/voicetrust/digits.py.
 */
export function fit(scores, asked) {
  let found = -Infinity, best = 0;
  for (let at = 0; at < scores.length; at += CLASSES) {
    let high = -Infinity;
    for (let k = 0; k < CLASSES; k++) high = Math.max(high, scores[at + k]);
    best += high;
  }
  for (const language of [0, 10]) {
    const states = [0, ...asked.flatMap((d) => [1 + language + d, 0])];
    let now = states.map((k, i) => (i < 2 ? scores[k] : -Infinity));
    for (let at = CLASSES; at < scores.length; at += CLASSES) {
      now = now.map((v, i) => {
        let sum = i ? both(v, now[i - 1]) : v;
        // From one digit straight to the next, unless it is the same digit.
        if (i > 2 && i % 2 && states[i] !== states[i - 2]) sum = both(sum, now[i - 2]);
        return sum + scores[at + states[i]];
      });
    }
    found = Math.max(found, both(now.at(-1), now.at(-2)));
  }
  return found - best;
}

export const numbersFit = (value) => value > LIMIT;
