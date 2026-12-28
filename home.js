import { decide, percent } from "./lib/decision.js";
import { BANDS, PEOPLE, SPEECH, TIMES } from "./lib/home-data.js";
import { Landscape } from "./lib/landscape.js";
import { current, number, onSwitch, t, writeAll } from "./lib/language.js";

const $ = (id) => document.getElementById(id);
const RULES = { first: { slope: 22.985915, offset: -9.661947 } }; // the same as vendor/rules.json, checked by a test

// ---- The voice as a landscape ----
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
$("landscape").hidden = false;
const landscape = Landscape.create($("landscape"), { bands: BANDS, times: TIMES, still: calm });
$("landscape").hidden = !landscape;
landscape?.fill(Uint8Array.from(atob(SPEECH), (c) => c.charCodeAt(0)));

let live = null, mine = false, problem = null;
const MIC = { NotAllowedError: "mic_blocked", SecurityError: "mic_blocked", NotFoundError: "no_mic", OverconstrainedError: "no_mic" };

/** Draw the microphone in 3D. Only loudness is looked at; no sound is kept. */
async function see() {
  if (live) return live.end();
  problem = null;
  let stream, context;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    context = new AudioContext();
    await context.resume();
  } catch (e) {
    stream?.getTracks().forEach((track) => track.stop());
    problem = MIC[e.name] ?? (navigator.mediaDevices ? "mic_failed" : "unsupported");
    return show();
  }
  const ear = context.createAnalyser();
  Object.assign(ear, { fftSize: 2048, smoothingTimeConstant: 0.35, minDecibels: -100, maxDecibels: -20 });
  context.createMediaStreamSource(stream).connect(ear);
  const bins = new Uint8Array(ear.frequencyBinCount), row = new Uint8Array(BANDS);
  // The same spacing as human hearing, from 80 to 6000 Hz.
  const mel = (hz) => 1127 * Math.log(1 + hz / 700), hz = (m) => 700 * (Math.exp(m / 1127) - 1);
  const edge = Array.from({ length: BANDS + 1 }, (_, i) => (hz(mel(80) + (i * (mel(6000) - mel(80))) / BANDS) / context.sampleRate) * ear.fftSize);
  landscape.fill(new Uint8Array(BANDS * TIMES));
  let floor = 60, top = 120, timer;
  const started = performance.now();
  live = { end() { clearInterval(timer); stream.getTracks().forEach((track) => track.stop()); context.close(); live = null; show(); } };
  stream.getTracks()[0].onended = () => live?.end();
  mine = true;
  timer = setInterval(() => {
    ear.getByteFrequencyData(bins);
    const loud = edge.slice(0, -1).map((from, i) => { let m = 0; for (let k = Math.floor(from); k <= edge[i + 1]; k++) m = Math.max(m, bins[k]); return m; });
    const high = Math.max(...loud), middle = [...loud].sort((a, b) => a - b)[BANDS >> 1];
    top = Math.max(high, top - 0.4, 90);           // adapts to a quiet or loud microphone
    floor += (middle - floor) * (middle < floor ? 0.1 : 0.006); // follows the background slowly
    for (let i = 0; i < BANDS; i++) row[i] = 255 * Math.min(1, Math.max(0, (loud[i] - floor - 6) / Math.max(40, top - floor - 6))) ** 1.4;
    landscape.add(row);
    if (performance.now() - started > 60000) live.end();
  }, 33);
  show();
}
$("see").onclick = see;
addEventListener("pagehide", () => live?.end());

// ---- Try the decision: real similarities of 200 people ----
const x = (similarity) => ((similarity - PEOPLE.from) / 1.2) * 600, FLOOR = 190;
const limit = (evidence) => (evidence - RULES.first.offset) / RULES.first.slope;
const hill = (values) => {
  const points = values.map((v, i) => `${x(PEOPLE.from + (i + 0.5) * PEOPLE.step).toFixed(1)},${(FLOOR - v * 8.6).toFixed(1)}`);
  return `M0,${FLOOR} L${points.join(" L")} L600,${FLOOR}Z`;
};
function drawPeople() {
  const no = x(limit(-Math.log(99))), yes = x(limit(Math.log(99)));
  $("people").innerHTML = `
    <rect x="${no}" y="0" width="${yes - no}" height="${FLOOR}" fill="#fff3d9"/>
    <path d="${hill(PEOPLE.different_percent)}" fill="#ab3a2e" fill-opacity=".82"/>
    <path d="${hill(PEOPLE.same_percent)}" fill="#1b7a4a" fill-opacity=".82"/>
    <line x1="0" x2="600" y1="${FLOOR}" y2="${FLOOR}" stroke="#171d47"/>
    <g font-size="17" fill="#171d47" text-anchor="middle"><text x="${x(0.13)}" y="42">${t("t_different")}</text><text x="${x(0.7)}" y="14">${t("t_same")}</text></g>
    <line id="marker" y1="0" y2="${FLOOR + 10}" stroke="#171d47" stroke-width="3"/>`;
}
function showOutcome() {
  const similarity = Number($("similarity").value);
  const r = decide([{ score: similarity, quality: { speech_s: 5, snr_db: 40 } }], RULES);
  $("marker").setAttribute("x1", x(similarity)); $("marker").setAttribute("x2", x(similarity));
  $("outcome").dataset.decision = r.decision;
  $("outcome").firstElementChild.textContent = t(`t_${r.decision}`);
  $("outcome").lastElementChild.textContent = t(r.decision === "reject" ? "sure_reject" : "sure").replace("{p}", percent(r.probability, current()));
  $("similarity").setAttribute("aria-valuetext", `${number(similarity, 2)}. ${t(`t_${r.decision}`)}`);
}
$("similarity").oninput = showOutcome;

// ---- The page ----
function show() {
  writeAll();
  $("see").hidden = !landscape || !navigator.mediaDevices?.getUserMedia;
  $("see").textContent = t(live ? "h_stop" : mine ? "h_see_again" : "h_see");
  $("caption").textContent = landscape ? t(live ? "h_live" : mine ? "h_mine" : "h_caption") : "";
  $("message").textContent = problem ? t(problem) : "";
  drawPeople();
  showOutcome();
}
onSwitch(show);
show();
