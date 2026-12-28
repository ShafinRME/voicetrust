// The chosen language, shared by all pages and remembered on this device.
import { TEXT } from "./text.js";

const KEY = "voicetrust.language";
const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
let language = saved() ?? (navigator.language.startsWith("bn") ? "bn" : "en");

export const current = () => language;
export const t = (key) => TEXT[language][key];
export const number = (value, digits = 1) => value.toLocaleString(language === "bn" ? "bn-BD" : "en", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Write every fixed text on the page. */
export function writeAll() {
  document.documentElement.lang = language;
  for (const e of document.querySelectorAll("[data-t]")) e.textContent = t(e.dataset.t);
  const button = document.getElementById("language");
  button.textContent = t("language");
  button.lang = language === "en" ? "bn" : "en";
}

export function onSwitch(show) {
  document.getElementById("language").onclick = () => {
    language = language === "en" ? "bn" : "en";
    try { localStorage.setItem(KEY, language); } catch { /* not allowed here */ }
    show();
  };
}
