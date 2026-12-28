// Runs the voice model away from the page, so the page never freezes.
import * as ort from "../vendor/ort.wasm.min.mjs";
import { centred, fbank } from "./fbank.js";

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("../vendor/", import.meta.url).href;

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
  const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
  postMessage({ ready: true, rules });
  return session;
})();
ready.catch((e) => postMessage({ failed: String(e) }));

onmessage = async ({ data: { id, audio } }) => {
  try {
    const session = await ready, start = performance.now();
    const feats = centred(fbank(audio));
    const { embs } = await session.run({ feats: new ort.Tensor("float32", feats, [1, feats.length / 80, 80]) });
    const size = Math.hypot(...embs.data);
    postMessage({ id, vector: Array.from(embs.data, (v) => v / size), ms: performance.now() - start });
  } catch (e) { postMessage({ id, error: String(e) }); }
};
