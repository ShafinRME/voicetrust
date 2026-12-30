import { decideAmong, percent } from "./lib/decision.js";
import { challenge, numbersFit, row } from "./lib/digits.js";
import { current, number, onSwitch, t, writeAll } from "./lib/language.js";
import { keepOffline } from "./lib/offline.js";
import { measure, NEED_SNR_DB, problems, trim } from "./lib/quality.js";
import { canRecord, readFile, Recorder, speechPieces } from "./lib/recorder.js";
import { addPerson, clearHistory, combine, history, MOST, oddOneOut, people, printFor, probability, record, removePerson, similarity } from "./lib/voiceprint.js";

const $ = (id) => document.getElementById(id);
const fill = (key, values) => Object.entries(values).reduce((text, [k, v]) => text.replace(`{${k}}`, v), t(key));
const heard = (seconds) => `${number(seconds)} ${t("heard")}. ${t("pause")}`;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const bringIn = (e) => e.scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" });
/** What to call a saved person, also when no name was given. */
const nameOf = (list, i) => list[i].name || (list.length === 1 ? t("me") : fill("person", { n: number(i + 1, 0) }));

// ---- The voice model, in its own thread ----
let rules = null, modelState = "loading", progress = 0, nextId = 0, keptOffline = false;
const waiting = new Map();
const worker = new Worker(new URL("./lib/worker.js", import.meta.url), { type: "module" });
const failAll = () => { modelState = "failed"; for (const w of waiting.values()) w.reject(new Error("model")); waiting.clear(); showModel(); };
worker.onerror = failAll;
worker.onmessage = ({ data }) => {
  if ("progress" in data) progress = data.progress;
  else if (data.ready) {
    rules = data.rules;
    modelState = "ready";
    // After the model has arrived, so that nothing is fetched twice.
    keepOffline().then((kept) => { keptOffline = kept; showModel(); });
  } else if (data.failed) return failAll();
  else { const w = waiting.get(data.id); waiting.delete(data.id); data.error ? w?.reject(new Error(data.error)) : w?.resolve(data); return; }
  showModel();
};
/** Resolves with the voice, and for asked numbers with what was heard and how well they fit. */
const embed = (audio, numbers = null) => new Promise((resolve, reject) => {
  if (modelState === "failed") return reject(new Error("model"));
  waiting.set(++nextId, { resolve, reject });
  worker.postMessage({ id: nextId, audio, numbers });
});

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
async function listen(onSound, patient = false) {
  if (!canRecord()) { say("unsupported"); return null; }
  say(null);
  recorder = new Recorder();
  show();
  try { return await recorder.record(onSound, patient); }
  catch (e) { say(MIC[e.name] ?? "mic_failed"); return null; }
  finally { recorder = null; }
}

// ---- Saving a voice: three sentences, then two rows of numbers ----
const SENTENCES = 3;
const fresh = () => ({ state: "new", levels: [], note: null, vector: null });
const clips = [fresh(), fresh(), fresh(), fresh(), fresh()];
let numberRows = [row(), row()];
let active = -1, adding = false;
const enrolling = () => adding || !people().length;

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
  }, i >= SENTENCES);
  active = -1;
  if (!audio) { clips[i].note = null; return show(); }
  const problem = problems(audio);
  if (problem) { Object.assign(clips[i], { state: "redo", note: problem, snr: measure(audio).snr_db }); return show(); }
  busy = true;
  clips[i].note = "working";
  show();
  try {
    clips[i].vector = (await embed(trim(audio))).vector;
    Object.assign(clips[i], { state: "good", note: "good" });
    if (clips.every((c) => c.state === "good")) finish();
  } catch { Object.assign(clips[i], { state: "redo", note: "model_failed" }); }
  busy = false;
  show();
  if (!enrolling()) { bringIn($("check")); return $("speak").focus({ preventScroll: true }); }
  const next = rows[clips.findIndex((c) => c.state !== "good")];
  if (!next) return;
  bringIn(next.li);
  next.button.focus({ preventScroll: true });
}

function finish() {
  const vectors = clips.map((c) => c.vector), redo = (i, note) => Object.assign(clips[i], { state: "redo", note, vector: null });
  const sentences = vectors.slice(0, SENTENCES), numbers = vectors.slice(SENTENCES), odd = oddOneOut(sentences, rules.first);
  if (odd >= 0) return redo(odd, "different");
  // Two rows that differ, or numbers that are clearly not by the person who read the sentences.
  if (oddOneOut(numbers, rules.first) >= 0 || probability(similarity(combine(sentences), combine(numbers)), rules.first) < 0.02) return redo(clips.length - 1, "different_numbers");
  say(addPerson($("name").value, combine(sentences), undefined, combine(numbers)) ? "saved_now" : "no_storage");
  leaveEnrol();
}

function leaveEnrol() {
  adding = false;
  $("name").value = "";
  clips.forEach((c) => Object.assign(c, fresh()));
  numberRows = [row(), row()];
  startOver();
}

$("add").onclick = () => {
  if (people().length >= MOST) return say("full");
  adding = true;
  say(null);
  show();
  scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" });
  $("name").focus({ preventScroll: true });
};
$("cancel").onclick = () => { leaveEnrol(); say(null); show(); $("add").focus(); };

// ---- Checking a voice ----
const NUMBERS = "voicetrust.numbers", MOST_MISSES = 2;
let useNumbers = true;
try { useNumbers = localStorage.getItem(NUMBERS) !== "off"; } catch { /* not allowed here */ }
// said: the last numbers asked and heard. misses: how often they did not match.
const blank = () => ({ tries: [], results: [], levels: [], note: null, file: false, said: null, misses: 0 });
const check = { ...blank(), phrase: 1 + Math.floor(Math.random() * 4), asked: challenge() };
function startOver() { Object.assign(check, blank(), { phrase: (check.phrase % 4) + 1, asked: challenge(check.asked) }); }
const missed = () => Boolean(check.said && !check.said.right);
/** Is another try still open? */
const open = () => (missed() ? check.misses < MOST_MISSES : check.results.at(-1)?.decision === "ask_again");
const nextTry = () => { if ((check.results.length || check.misses) && (testing || !open())) startOver(); };

// Open the page with ?test to measure several people: every check stands alone and is listed.
const testing = new URLSearchParams(location.search).has("test");
$("copy").onclick = async () => { $("log").select(); await navigator.clipboard.writeText($("log").value); };
const plain = (said) => said.map((d) => d ?? "?").join("");
function writeDown(quality, scores, probability) {
  const n = $("log").value.split("\n").length, numbers = check.said ? `numbers ${check.said.right ? "right" : "WRONG"} (asked ${plain(check.said.asked)}, heard ${plain(check.said.heard)}, fit ${check.said.fit.toFixed(1)}), ` : "";
  $("log").value += `${n}. ${$("who").value}: ${numbers}similarity ${scores.map((s) => s.toFixed(3)).join(" / ")}, ${(100 * probability).toFixed(1)}%, speech ${quality.speech_s.toFixed(1)} s, above background ${quality.snr_db.toFixed(0)} dB\n`;
}

async function speak() {
  if (recorder) return recorder.stop?.();
  if (busy) return;
  nextTry();
  Object.assign(check, { levels: [], note: "listening" });
  const audio = await listen((levels, seconds) => {
    Object.assign(check, { levels, note: seconds });
    $("heard").textContent = heard(seconds);
    drawStrip($("strip"), levels, true);
  });
  if (!audio) { check.note = null; return show(); }
  await judge(audio, false);
}

async function useFile(file) {
  if (!file || recorder || busy) return;
  say(null);
  nextTry();
  if (file.size > 25e6) { check.note = "file_long"; return show(); }
  busy = true;
  Object.assign(check, { levels: [], note: "file_reading" });
  show();
  let audio;
  try { audio = await readFile(file); } catch { busy = false; check.note = "file_bad"; return show(); }
  await judge(audio, true);
}

async function judge(audio, fromFile) {
  const quality = measure(audio), saved = people();
  // Silence is not a try: nobody has spoken yet.
  if (quality.speech_s < 0.5 || problems(audio) === "too_quiet") { busy = false; check.note = "no_speech"; return show(); }
  busy = true;
  check.note = "working";
  show();
  try {
    const asked = useNumbers && !fromFile ? check.asked : null, { vector, heard, fit } = await embed(trim(audio), asked);
    const scores = saved.map((p) => similarity(vector, printFor(p, Boolean(asked))));
    check.said = asked && { asked, heard, fit, right: numbersFit(fit) };
    check.asked = challenge(check.asked); // every try gets new numbers
    Object.assign(check, { note: null, file: fromFile });
    if (missed()) {
      // The voice is not judged, and the page does not say how well it would have matched.
      check.misses++;
      if (testing) writeDown(quality, scores, decideAmong([{ scores, quality }], rules).probability);
      record({ at: Date.now(), decision: "wrong_numbers" });
      return;
    }
    check.tries.push({ scores, quality });
    const result = decideAmong(check.tries, rules);
    check.results.push(result);
    record({ at: Date.now(), decision: result.decision, name: saved.length > 1 ? nameOf(saved, result.who) : "", several: saved.length > 1, probability: result.probability, file: fromFile });
    if (testing) writeDown(quality, scores, check.results[0].probability);
  } catch { check.note = "model_failed"; }
  finally {
    busy = false;
    show();
    if (check.note === null) { $("verdict").focus({ preventScroll: true }); bringIn($("answer")); }
  }
}

const place = (result) => `${50 + (50 * Math.max(-11.4, Math.min(11.4, result.evidence))) / 12}%`;

function showAnswer(saved) {
  const last = check.results.at(-1), several = saved.length > 1, wrong = missed();
  $("answer").hidden = !(last || wrong) || Boolean(recorder) || busy;
  $("scale").hidden = $("sure").hidden = wrong;
  $("said").hidden = !check.said;
  if (check.said) $("said").textContent = fill(wrong ? "numbers_wrong" : "numbers_right", { asked: spoken(check.said.asked), heard: spoken(check.said.heard) || t("nothing") });
  if (wrong) {
    $("answer").dataset.decision = open() ? "ask_again" : "not_verified";
    $("verdict").textContent = t(open() ? "v_numbers" : "v_not_verified");
    $("why").textContent = t(open() ? "why_numbers" : "why_numbers_twice");
    $("why").hidden = false;
    return;
  }
  if (!last || !saved[last.who]) return;
  const values = { name: nameOf(saved, last.who), p: percent(last.probability, current()) };
  $("answer").dataset.decision = last.decision;
  const title = several ? { accept: "v_is", reject: "v_nobody", ask_again: "v_maybe", not_verified: "v_not_verified" }[last.decision] : `v_${last.decision}`;
  $("verdict").textContent = fill(title, values);
  const no = last.decision === "reject";
  $("sure").textContent = fill(several ? (no ? "sure_nobody" : "sure_is") : no ? "sure_reject" : "sure", values);
  const why = last.decision === "not_verified" ? t("why_not_verified") : last.reason ? t(`why_${last.reason}`) : "";
  $("why").textContent = [why, check.file ? t("file_note") : ""].filter(Boolean).join(" ");
  $("why").hidden = !$("why").textContent;
  $("zone-no").textContent = t(several ? "zone_nobody" : "zone_no");
  $("zone-yes").textContent = t(several ? "zone_saved" : "zone_yes");
  $("now").style.left = place(last);
  $("before").hidden = check.results.length < 2;
  if (check.results.length > 1) $("before").style.left = place(check.results[0]);
}

/** Digits as people read them, in the page's language. */
const spoken = (list) => list.map((d) => (d === null ? "?" : number(d, 0))).join(" ");

function showPeople(saved) {
  $("people").replaceChildren(...saved.map((p, i) => {
    const li = document.createElement("li"), remove = document.createElement("button"), name = nameOf(saved, i);
    li.className = "person";
    li.append(name, remove);
    Object.assign(remove, { type: "button", textContent: "×", disabled: busy || Boolean(recorder) });
    remove.setAttribute("aria-label", fill("remove", { name }));
    remove.onclick = () => {
      removePerson(p.id);
      startOver();
      say("removed");
      show();
      (people().length ? $("speak") : rows[0].button).focus();
    };
    return li;
  }));
}

function showHistory() {
  const list = history();
  $("history").hidden = !list.length || enrolling();
  const when = new Intl.DateTimeFormat(current() === "bn" ? "bn-BD" : "en", { dateStyle: "medium", timeStyle: "short" });
  $("checks").replaceChildren(...list.map((h) => {
    const li = document.createElement("li"), what = document.createElement("span"), time = document.createElement("time");
    const answer = h.several && h.decision === "accept" ? h.name : t(h.several && h.decision === "reject" ? "h_nobody" : `h_${h.decision}`);
    what.textContent = `${answer}${h.probability === undefined ? "" : `, ${percent(h.probability, current())}%`}${h.file ? ` (${t("from_file")})` : ""}`;
    time.textContent = when.format(h.at);
    time.dateTime = new Date(h.at).toISOString();
    li.append(what, time);
    return li;
  }));
}

// ---- The page ----
const words = (note, snr) => {
  if (typeof note === "number") return heard(note);
  if (!note) return "";
  const more = note === "too_noisy" ? ` ${fill("above_noise", { is: number(snr), needs: number(NEED_SNR_DB) })}` : "";
  return t(note) + more;
};

function show() {
  writeAll();
  const saved = people(), enrol = enrolling(), listening = Boolean(recorder);
  $("title").textContent = t(enrol ? (saved.length ? "title_add" : "title") : saved.length > 1 ? "title_who" : "title_check");
  $("intro").textContent = t(enrol ? (saved.length ? "intro_add" : "intro") : "intro_check");
  $("enrol").hidden = !enrol;
  $("check").hidden = $("saved").hidden = enrol;
  $("cancel").hidden = !saved.length;
  $("cancel").disabled = $("name").disabled = busy || listening;
  $("test").hidden = enrol || !testing;
  $("message").textContent = message ? t(message) : "";
  $("people-note").hidden = saved.length < 2;

  const next = clips.findIndex((c) => c.state !== "good");
  rows.forEach((r, i) => {
    const c = clips[i], mine = active === i;
    r.li.className = mine ? "live" : c.state === "new" && i !== next ? "later" : c.state;
    const digits = numberRows[i - SENTENCES];
    r.sentence.textContent = digits ? spoken(digits) : t(`s${i + 1}`);
    r.sentence.className = digits ? "sentence row-of-digits" : "sentence";
    r.button.textContent = t(mine ? "stop" : c.state !== "new" ? "again" : digits ? "record_numbers" : "record");
    r.button.className = c.state === "good" ? "quiet" : "main";
    r.button.disabled = busy || (listening && !mine);
    r.note.textContent = words(c.note, c.snr);
    drawStrip(r.canvas, c.levels, mine);
  });

  const last = check.misses || check.results.length;
  $("phrase").className = useNumbers ? "sentence digits" : "sentence";
  if (useNumbers) $("phrase").replaceChildren(...check.asked.flatMap((d) => [Object.assign(document.createElement("span"), { textContent: number(d, 0) }), " "]));
  else $("phrase").textContent = t(`c${check.phrase}`);
  $("how-to").hidden = !useNumbers;
  $("numbers").checked = useNumbers;
  $("numbers").disabled = busy || listening;
  $("save-numbers").hidden = !useNumbers || saved.every((p) => p.numbers);
  $("limits").textContent = t(useNumbers ? "limits_numbers" : "limits");
  $("speak").textContent = t(listening ? "stop" : !last ? "check" : open() && !testing ? "repeat" : "check_again");
  $("speak").disabled = busy;
  $("choose").disabled = $("add").disabled = $("clear").disabled = busy || listening;
  $("choose").hidden = listening;
  $("add").hidden = saved.length >= MOST;
  $("heard").textContent = words(check.note);
  drawStrip($("strip"), check.levels, listening);
  showPeople(saved);
  showAnswer(saved);
  showHistory();
  showModel();
}

$("speak").onclick = speak;
$("numbers").onchange = () => {
  useNumbers = $("numbers").checked;
  try { localStorage.setItem(NUMBERS, useNumbers ? "on" : "off"); } catch { /* not allowed here */ }
  startOver();
  show();
};
$("choose").onclick = () => $("file").click();
$("file").onchange = () => { const [file] = $("file").files; useFile(file); $("file").value = ""; };
$("clear").onclick = () => { clearHistory(); show(); $("speak").focus(); };
onSwitch(show);
let width = innerWidth;
addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; show(); } });
if (!canRecord()) say("unsupported");
show();
