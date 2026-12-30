// Runs the voice model away from the page, so the page never freezes.
import * as ort from "../vendor/ort.wasm.min.mjs";
import { fit, read } from "./digits.js";
import { centred, fbank } from "./fbank.js";
import { withoutDeadAir } from "./quality.js";

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("../vendor/", import.meta.url).href;

const start = (model) => ort.InferenceSession.create(model, { executionProviders: ["wasm"] });

async function download(url, total) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`model: ${response.status}`);
  const pieces = [];
  let done = 0;
  for (const reader = response.body.getReader(); ;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    pieces.push(value);
    done += value.length;
    postMessage({ progress: Math.min(done / total, 1) });
  }
  return new Uint8Array(await new Blob(pieces).arrayBuffer());
}

const ready = (async () => {
  const rules = await (await fetch(new URL("../vendor/rules.json", import.meta.url))).json();
  const model = await download(new URL("../vendor/voice-model.onnx", import.meta.url), rules.model_bytes);
  const listener = await fetch(new URL("../vendor/digit-listener.onnx", import.meta.url));
  if (!listener.ok) throw new Error(`numbers: ${listener.status}`);
  const sessions = { voice: await start(model), numbers: await start(new Uint8Array(await listener.arrayBuffer())) };
  postMessage({ ready: true, rules });
  return sessions;
})();
ready.catch((e) => postMessage({ failed: String(e) }));

const input = (audio) => {
  const feats = centred(fbank(audio));
  return { feats: new ort.Tensor("float32", feats, [1, feats.length / 80, 80]) };
};

onmessage = async ({ data: { id, audio, numbers } }) => {
  try {
    const sessions = await ready, begin = performance.now();
    const said = numbers ? (await sessions.numbers.run(input(audio))).scores.data : null;
    const { embs } = await sessions.voice.run(input(withoutDeadAir(audio)));
    const size = Math.hypot(...embs.data);
    postMessage({ id, vector: Array.from(embs.data, (v) => v / size), heard: said && read(said), fit: said && fit(said, numbers), ms: performance.now() - begin });
  } catch (e) { postMessage({ id, error: String(e) }); }
};
