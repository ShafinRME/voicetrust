// The voiceprint: 192 numbers that describe a voice. Kept in this browser only.
const PEOPLE = "voicetrust.people", FIRST_VERSION = "voicetrust.voice", HISTORY = "voicetrust.history";
export const MOST = 3; // with more people the check gets stricter; see reports/day09_people.json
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
const read = (storage, key) => { try { return JSON.parse(storage.getItem(key)); } catch { return null; } };
const write = (storage, key, value) => {
  try { value ? storage.setItem(key, JSON.stringify(value)) : storage.removeItem(key); return true; } catch { return false; }
};
const fits = (v) => v?.model === MODEL && v.vector?.length;

/** Everybody saved in this browser: { id, name, saved, vector, numbers }. numbers is the voice saying digits, if saved. */
export function people(storage = browser) {
  const now = read(storage, PEOPLE);
  if (now?.model === MODEL && Array.isArray(now.people)) return now.people;
  const old = read(storage, FIRST_VERSION);
  return fits(old) ? [{ id: "first", name: "", saved: old.saved, vector: old.vector }] : [];
}

function keep(list, storage) {
  const done = write(storage, PEOPLE, list.length ? { model: MODEL, people: list } : null);
  if (done) write(storage, FIRST_VERSION, null);
  return done;
}

/** Numbers sound different from sentences, so each is compared with its own kind. */
export const printFor = (person, saysNumbers) => (saysNumbers && person.numbers) || person.vector;

/** Returns false if nothing could be saved. */
export function addPerson(name, vector, storage = browser, numbers = null) {
  const list = people(storage);
  if (list.length >= MOST) return false;
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  return keep([...list, { id, name: name.trim().slice(0, 30), saved: new Date().toISOString(), vector: Array.from(vector), ...(numbers && { numbers: Array.from(numbers) }) }], storage);
}

export const removePerson = (id, storage = browser) => { keep(people(storage).filter((p) => p.id !== id), storage); };

/** The newest 20 answers, only in this browser. */
export const history = (storage = browser) => { const h = read(storage, HISTORY); return Array.isArray(h) ? h : []; };
export const record = (entry, storage = browser) => { write(storage, HISTORY, [entry, ...history(storage)].slice(0, 20)); };
export const clearHistory = (storage = browser) => { write(storage, HISTORY, null); };
