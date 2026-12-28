import { decide, percent } from "./lib/decision.js";
import { measure, NEED_SNR_DB, problems, trim } from "./lib/quality.js";
import { speechPieces, canRecord, Recorder } from "./lib/recorder.js";
import { TEXT } from "./lib/text.js";
import { combine, forget, load, oddOneOut, save, similarity } from "./lib/voiceprint.js";

const $ = (id) => document.getElementById(id);
const remember = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* not allowed here */ } } };
let language = remember.get("voicetrust.language") ?? (navigator.language.startsWith("bn") ? "bn" : "en");
const t = (key) => TEXT[language][key];
const number = (v) => v.toLocaleString(language === "bn" ? "bn-BD" : "en", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const heard = (seconds) => `${number(seconds)} ${t("heard")}. ${t("pause")}`;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const bringIn = (e) => e.scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" });

// ---- The voice model, in its own thread ----
let rules = null, modelState = "loading", progress = 0, nextId = 0, keptOffline = false;
const waiting = new Map();
const worker = new Worker(new URL("./lib/worker.js", import.meta.url), { type: "module" });
const failAll = () => { modelState = "failed"; for (const w of waiting.values()) w.reject(new Error("model")); waiting.clear(); showModel(); };
worker.onerror = failAll;
worker.onmessage = ({ data }) => {
  if ("progress" in data) progress = data.progress;
  else if (data.ready) { rules = data.rules; modelState = "ready"; keepOffline(); }
  else if (data.failed) return failAll();
  else { const w = waiting.get(data.id); waiting.delete(data.id); data.error ? w?.reject(new Error(data.error)) : w?.resolve(data.vector); return; }
  showModel();
};
const embed = (audio) => new Promise((resolve, reject) => {
  if (modelState === "failed") return reject(new Error("model"));
  waiting.set(++nextId, { resolve, reject });
  worker.postMessage({ id: nextId, audio });
});

// Save the page for use without internet, after the model has arrived so nothing is fetched twice.
// On localhost the newest files are wanted, so nothing is kept there.
async function keepOffline() {
  if (!navigator.serviceWorker || location.hostname === "localhost") return;
  try {
    await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
    keptOffline = true;
    showModel();
  } catch { /* the page still works, only not without internet next time */ }
}

function showModel() {
  $("progress").hidden = modelState !== "loading";
  $("progress").value = progress;
  $("model").hidden = modelState === "ready";
  $("ready").hidden = modelState !== "ready";
  $("ready").textContent = t(keptOffline ? "offline" : "loaded");
  $("model-text").textContent = modelState === "failed" ? t("model_failed") : modelState === "loading" ? t("loading") : "";
}

// ---- The strip that draws the voice: dark bars are speech ----
function drawStrip(canvas, levels, live) {
  const box = canvas.getBoundingClientRect(), ratio = devicePixelRatio || 1;
  if (!box.width) return;
  canvas.width = box.width * ratio;
  canvas.height = box.height * ratio;
  const pen = canvas.getContext("2d");
  pen.scale(ratio, ratio);
  const bars = Math.floor(box.width / 6), middle = box.height / 2, speech = speechPieces(levels);
  // While recording, show the newest part. Afterwards, fit the whole clip.
  const step = live || !levels.length ? 1 : levels.length / bars, from = live ? Math.max(0, levels.length - bars) : 0;
  for (let b = 0; b < bars; b++) {
    const at = Math.floor(from + b * step), there = at < levels.length;
    const size = there ? Math.max(3, Math.min(1, (levels[at] + 62) / 50) * box.height) : 3;
    pen.fillStyle = there && speech[at] ? "#27306b" : "#c3cae4";
    pen.beginPath();
    pen.roundRect(b * 6, middle - size / 2, 4, size, 2);
    pen.fill();
  }
}

// ---- Recording, the same for saving and checking ----
const MIC = { NotAllowedError: "mic_blocked", SecurityError: "mic_blocked", NotFoundError: "no_mic", OverconstrainedError: "no_mic" };
let recorder = null, busy = false, message = null;
const say = (key) => { message = key; $("message").textContent = key ? t(key) : ""; };

/** Returns the sound, or null after telling the person why there is none. */
async function listen(onSound) {
  if (!canRecord()) { say("unsupported"); return null; }
  say(null);
  recorder = new Recorder();
  show();
  try { return await recorder.record(onSound); }
  catch (e) { say(MIC[e.name] ?? "mic_failed"); return null; }
  finally { recorder = null; }
}

// ---- Saving a voice: three sentences ----
const fresh = () => ({ state: "new", levels: [], note: null, vector: null });
const clips = [fresh(), fresh(), fresh()];
let active = -1;

const rows = clips.map((_, i) => {
  const li = document.createElement("li");
  li.innerHTML = `<p class="sentence" id="s${i}"></p><canvas aria-hidden="true"></canvas>
    <div class="row"><button type="button" class="main" aria-describedby="s${i}"></button><output></output></div>`;
  $("sentences").append(li);
  li.querySelector("button").onclick = () => (active === i ? recorder?.stop?.() : enrol(i));
  return { li, sentence: li.querySelector(".sentence"), canvas: li.querySelector("canvas"), button: li.querySelector("button"), note: li.querySelector("output") };
});

async function enrol(i) {
  if (recorder || busy) return;
  Object.assign(clips[i], fresh(), { note: "listening" });
  active = i;
  const audio = await listen((levels, seconds) => {
    Object.assign(clips[i], { levels, note: seconds });
    rows[i].note.textContent = heard(seconds);
    drawStrip(rows[i].canvas, levels, true);
  });
  active = -1;
  if (!audio) { clips[i].note = null; return show(); }
  const problem = problems(audio);
  if (problem) { Object.assign(clips[i], { state: "redo", note: problem, snr: measure(audio).snr_db }); return show(); }
  busy = true;
  clips[i].note = "working";
  show();
  try {
    clips[i].vector = await embed(trim(audio));
    Object.assign(clips[i], { state: "good", note: "good" });
    if (clips.every((c) => c.state === "good")) finish();
  } catch { Object.assign(clips[i], { state: "redo", note: "model_failed" }); }
  busy = false;
  show();
  if (load()) return $("speak").focus();
  const next = rows[clips.findIndex((c) => c.state !== "good")];
  bringIn(next.li);
  next.button.focus({ preventScroll: true });
}

function finish() {
  const vectors = clips.map((c) => c.vector), odd = oddOneOut(vectors, rules.first);
  if (odd >= 0) return Object.assign(clips[odd], { state: "redo", note: "different", vector: null });
  say(save(combine(vectors)) ? "saved_now" : "no_storage");
  clips.forEach((c) => Object.assign(c, fresh()));
}

// ---- Checking a voice ----
const check = { tries: [], results: [], levels: [], note: null, phrase: 1 + Math.floor(Math.random() * 4) };
const startOver = () => Object.assign(check, { tries: [], results: [], levels: [], note: null, phrase: (check.phrase % 4) + 1 });

// Open the page with ?test to measure several people: every check stands alone and is listed.
const testing = new URLSearchParams(location.search).has("test");
$("copy").onclick = async () => { $("log").select(); await navigator.clipboard.writeText($("log").value); };
function writeDown({ score, quality }, { probability }) {
  const n = $("log").value.split("\n").length;
  $("log").value += `${n}. ${$("who").value}: similarity ${score.toFixed(3)}, ${(100 * probability).toFixed(1)}%, speech ${quality.speech_s.toFixed(1)} s, above background ${quality.snr_db.toFixed(0)} dB\n`;
}

async function verify() {
  if (recorder) return recorder.stop?.();
  if (busy) return;
  if (check.results.length && (testing || check.results.at(-1).decision !== "ask_again")) startOver();
  Object.assign(check, { levels: [], note: "listening" });
  const audio = await listen((levels, seconds) => {
    Object.assign(check, { levels, note: seconds });
    $("heard").textContent = heard(seconds);
    drawStrip($("strip"), levels, true);
  });
  if (!audio) { check.note = null; return show(); }
  const quality = measure(audio);
  // Silence is not a try: nobody has spoken yet.
  if (quality.speech_s < 0.5 || problems(audio) === "too_quiet") { check.note = "no_speech"; return show(); }
  busy = true;
  check.note = "working";
  show();
  try {
    const score = similarity(await embed(trim(audio)), load().vector);
    check.tries.push({ score, quality });
    check.results.push(decide(check.tries, rules));
    if (testing) writeDown(check.tries[0], check.results[0]);
    check.note = null;
  } catch { check.note = "model_failed"; }
  busy = false;
  show();
  if (check.note === null) { $("verdict").focus({ preventScroll: true }); bringIn($("answer")); }
}

const place = (result) => `${50 + (50 * Math.max(-11.4, Math.min(11.4, result.evidence))) / 12}%`;

function showAnswer() {
  const last = check.results.at(-1);
  $("answer").hidden = !last || Boolean(recorder) || busy;
  if (!last) return;
  $("answer").dataset.decision = last.decision;
  $("verdict").textContent = t(`v_${last.decision}`);
  $("sure").textContent = t(last.decision === "reject" ? "sure_reject" : "sure").replace("{p}", percent(last.probability, language));
  $("why").textContent = last.decision === "not_verified" ? t("why_not_verified") : last.reason ? t(`why_${last.reason}`) : "";
  $("why").hidden = !$("why").textContent;
  $("now").style.left = place(last);
  $("before").hidden = check.results.length < 2;
  if (check.results.length > 1) $("before").style.left = place(check.results[0]);
}

// ---- The page ----
const words = (note, snr) => {
  if (typeof note === "number") return heard(note);
  if (!note) return "";
  const more = note === "too_noisy" ? ` ${t("above_noise").replace("{is}", number(snr)).replace("{needs}", number(NEED_SNR_DB))}` : "";
  return t(note) + more;
};

function show() {
  const saved = Boolean(load()), listening = Boolean(recorder);
  document.documentElement.lang = language;
  for (const e of document.querySelectorAll("[data-t]")) e.textContent = t(e.dataset.t);
  $("language").textContent = t("language");
  $("language").lang = language === "en" ? "bn" : "en";
  $("title").textContent = t(saved ? "title_check" : "title");
  $("intro").textContent = t(saved ? "intro_check" : "intro");
  $("sentences").hidden = saved;
  $("check").hidden = $("saved").hidden = !saved;
  $("test").hidden = !saved || !testing;
  $("message").textContent = message ? t(message) : "";

  const next = clips.findIndex((c) => c.state !== "good");
  rows.forEach((r, i) => {
    const c = clips[i], mine = active === i;
    r.li.className = mine ? "live" : c.state === "new" && i !== next ? "later" : c.state;
    r.sentence.textContent = t(`s${i + 1}`);
    r.button.textContent = t(mine ? "stop" : c.state === "new" ? "record" : "again");
    r.button.className = c.state === "good" ? "quiet" : "main";
    r.button.disabled = busy || (listening && !mine);
    r.note.textContent = words(c.note, c.snr);
    drawStrip(r.canvas, c.levels, mine);
  });

  const last = check.results.at(-1)?.decision;
  $("phrase").textContent = t(`c${check.phrase}`);
  $("speak").textContent = t(listening ? "stop" : !last ? "check" : last === "ask_again" && !testing ? "repeat" : "check_again");
  $("speak").disabled = busy;
  $("delete").disabled = busy || listening;
  $("heard").textContent = words(check.note);
  drawStrip($("strip"), check.levels, listening);
  showAnswer();
  showModel();
}

$("speak").onclick = verify;
$("delete").onclick = () => { forget(); startOver(); say("deleted"); show(); rows[0].button.focus(); };
$("language").onclick = () => {
  language = language === "en" ? "bn" : "en";
  remember.set("voicetrust.language", language);
  show();
};
addEventListener("resize", () => show());
if (!canRecord()) say("unsupported");
show();
