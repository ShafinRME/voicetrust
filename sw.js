// Keeps the whole website on the device, so it opens without internet.
// web/publish.py fills in FILES: every file with a fingerprint of its content.
const FILES = {
  "app.js": "b6d1a4476baceeac",
  "icons/apple-180.png": "1ff62736c8c80448",
  "icons/icon-192.png": "8eb6432e869fbd89",
  "icons/icon-512.png": "5d2005e9343878fb",
  "icons/maskable-512.png": "7d8b310789825640",
  "index.html": "4c06de74c7271317",
  "lib/decision.js": "2e619daa7b1354a8",
  "lib/fbank.js": "c641fdf2274b5210",
  "lib/quality.js": "6a62d4242ab99f5c",
  "lib/recorder-worklet.js": "6795a602ac712883",
  "lib/recorder.js": "4ab3ee429728bc04",
  "lib/text.js": "b20de7687e90f69b",
  "lib/voiceprint.js": "076bbfe4918ad69d",
  "lib/worker.js": "8b3d8aa3aeae9898",
  "manifest.webmanifest": "5a06f1449dfd34a2",
  "style.css": "aff1a7faba8c028a",
  "vendor/anek-bengali.woff2": "6465834af8fbe4d4",
  "vendor/anek-latin.woff2": "1f5db8457ff58352",
  "vendor/anek-LICENSE.txt": "de62be758bba267e",
  "vendor/onnxruntime-LICENSE.txt": "2f07c72751aed997",
  "vendor/ort-wasm-simd-threaded.mjs": "30ed0b5cd1182ede",
  "vendor/ort-wasm-simd-threaded.wasm": "4b884c203b0fa48d",
  "vendor/ort.wasm.min.mjs": "c21d9c326d453a4a",
  "vendor/rules.json": "18b08d6b04473bc4",
  "vendor/voice-model.onnx": "164df714ffed434e"
};
const CACHE = "voicetrust-files";
const key = (path) => new URL(`${path}?v=${FILES[path]}`, registration.scope).href;

addEventListener("install", (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  for (const path of Object.keys(FILES)) {
    if (await cache.match(key(path))) continue; // unchanged since the last version
    const response = await fetch(new URL(path, registration.scope));
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    const body = await response.arrayBuffer();
    const print = [...new Uint8Array(await crypto.subtle.digest("SHA-256", body))].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (!print.startsWith(FILES[path])) throw new Error(`${path} is not the expected version`);
    await cache.put(key(path), new Response(body, { headers: response.headers }));
  }
})()));

addEventListener("activate", (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE), wanted = new Set(Object.keys(FILES).map(key));
  for (const request of await cache.keys()) if (!wanted.has(request.url)) await cache.delete(request);
  await clients.claim();
})()));

addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || !url.href.startsWith(registration.scope)) return;
  const path = url.href.slice(registration.scope.length).split(/[?#]/)[0] || "index.html";
  if (!(path in FILES)) return;
  event.respondWith(caches.open(CACHE).then((c) => c.match(key(path))).then((saved) => saved ?? fetch(event.request)));
});
