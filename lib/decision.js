// Accept, reject, or ask again. The same rules as python/voicetrust/decision.py.
const ACCEPT_AT = 0.99, REJECT_AT = 0.01, TRIES = 2;
const SHORT_S = 1.5, NOISY_DB = 12;                          // only to explain, never to decide

/** tries: one or two { score, quality }, oldest first. */
export function decide(tries, rules) {
  if (tries.length < 1 || tries.length > TRIES || !tries.every((t) => Number.isFinite(t.score))) throw new Error("need one or two scores");
  const rule = tries.length === 1 ? rules.first : rules.second;
  const evidence = (rule.slope * tries.reduce((s, t) => s + t.score, 0)) / tries.length + rule.offset;
  const probability = 1 / (1 + Math.exp(-evidence));
  const decision = probability >= ACCEPT_AT ? "accept" : probability <= REJECT_AT ? "reject" : tries.length < TRIES ? "ask_again" : "not_verified";
  const unsure = decision === "ask_again" || decision === "not_verified", { speech_s, snr_db } = tries.at(-1).quality;
  const reason = !unsure ? null : speech_s < SHORT_S ? "too_short" : snr_db < NOISY_DB ? "too_noisy" : "unclear";
  return { decision, probability, evidence, reason };
}

/** A probability for people: between 0.1 and 99.9, and never rounded towards being surer. */
export function percent(probability, language) {
  const p = Math.min(99.9, Math.max(0.1, probability * 100));
  const near = p > 90 ? Math.floor(p * 10 + 1e-9) / 10 : p < 10 ? Math.ceil(p * 10 - 1e-9) / 10 : Math.round(p);
  return near.toLocaleString(language === "bn" ? "bn-BD" : "en", { maximumFractionDigits: 1 });
}
