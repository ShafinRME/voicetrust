// Records the microphone and returns 16 kHz mono sound. Nothing is sent anywhere.
import { BandFilter, isSpeech } from "./quality.js";

const PIECE_S = 0.05, LONGEST_S = 15, ENOUGH_S = 2.7, PAUSE_S = 0.9, LONG_PAUSE_S = 1.8;

export const canRecord = () => Boolean(globalThis.isSecureContext && navigator.mediaDevices?.getUserMedia && globalThis.AudioWorkletNode);

const loudness = (x) => 10 * Math.log10(x.reduce((s, v) => s + v * v, 0) / x.length + 1e-12);

/** Which 50 ms pieces are speech. */
export const speechPieces = isSpeech;

/** Stop when the person has paused, or paused for longer if they have said too little or say a long row of numbers. */
export function finished(levels, patient = false) {
  const speech = speechPieces(levels), heard = speech.filter(Boolean).length * PIECE_S;
  const pause = heard >= ENOUGH_S && !patient ? PAUSE_S : LONG_PAUSE_S;
  return levels.length * PIECE_S >= LONGEST_S
    || (heard >= 1 && !speech.slice(-Math.round(pause / PIECE_S)).some(Boolean));
}

export class Recorder {
  /** onSound(levels, seconds of speech) is called about 20 times a second. Resolves with the sound. */
  async record(onSound, patient = false) {
    this.stream = await navigator.mediaDevices.getUserMedia({
      // The browser's own clean-up changes the voice, so ask for the plain sound.
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const context = this.context = new AudioContext();
    try {
      await context.audioWorklet.addModule(new URL("./recorder-worklet.js", import.meta.url));
      await context.resume();
      const node = new AudioWorkletNode(context, "recorder", { numberOfOutputs: 0 });
      const pieces = [], levels = [], filter = new BandFilter(context.sampleRate);
      await new Promise((resolve, reject) => {
        this.stop = resolve;
        this.stream.getTracks()[0].onended = () => reject(new DOMException("microphone lost", "NotReadableError"));
        node.port.onmessage = ({ data }) => {
          pieces.push(data);
          levels.push(loudness(filter.run(data)));
          onSound(levels, speechPieces(levels).filter(Boolean).length * PIECE_S);
          if (finished(levels, patient)) resolve();
        };
        context.createMediaStreamSource(this.stream).connect(node);
      });
      node.port.onmessage = null;
      return await resample(pieces, context.sampleRate);
    } finally {
      this.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
      await context.close();
    }
  }
}

/** Sound from a file as 16 kHz mono, at most the first 20 seconds. */
export async function readFile(file) {
  const context = new OfflineAudioContext(1, 1, 48000), sound = await context.decodeAudioData(await file.arrayBuffer());
  const length = Math.min(sound.length, Math.round(20 * sound.sampleRate)), mono = new Float32Array(length);
  for (let c = 0; c < sound.numberOfChannels; c++) sound.getChannelData(c).subarray(0, length).forEach((v, i) => { mono[i] += v / sound.numberOfChannels; });
  return resample([mono], sound.sampleRate);
}

async function resample(pieces, rate) {
  const length = pieces.reduce((n, p) => n + p.length, 0);
  if (!length) return new Float32Array(0);
  const offline = new OfflineAudioContext(1, Math.ceil((length * 16000) / rate), 16000);
  const buffer = offline.createBuffer(1, length, rate);
  let at = 0;
  for (const p of pieces) { buffer.copyToChannel(p, 0, at); at += p.length; }
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start();
  return (await offline.startRendering()).getChannelData(0);
}
