import i18next from "i18next";
import ru from "./locales/ru";

export type Lang = "ru" | "en";
const initial = (localStorage.getItem("lang") as Lang | null) ?? "ru";
export const lang = () => i18next.language as Lang;

// English text is the key: a missing translation falls back to readable English.
void i18next.init({ lng: initial, resources: { ru: { translation: ru } }, keySeparator: false, nsSeparator: false, initImmediate: false, interpolation: { escapeValue: false } });
document.documentElement.lang = initial;

export const t = (key: string, vars?: Record<string, unknown>): string => i18next.t(key, vars) as string;
export const locale = () => (i18next.language === "ru" ? "ru-RU" : "en-GB");

export function setLang(next: Lang) {
  localStorage.setItem("lang", next);
  void i18next.changeLanguage(next);
  document.documentElement.lang = next;
  window.dispatchEvent(new Event("akms:lang"));
}

/** Translates the messages the server writes into alerts and the audit log. */
export function tServer(text: string): string {
  if (i18next.language !== "ru") return text;
  const rules: [RegExp, string][] = [
    [/risk ([\d.]+) >= ([\d.]+) at window (\d+)/, "риск $1 не ниже порога $2 (окно $3)"],
    [/^automatic, /, "автоматически: "],
    [/^manual, new version (\d+)/, "вручную, новая версия $1"],
    [/, new version (\d+)/, ", новая версия $1"],
    [/^version (\d+)$/, "версия $1"],
    [/^alert (\d+)$/, "оповещение $1"],
    [/^(\d+) keys$/, "ключей: $1"],
    [/^criticality=(\d)/, "критичность $1"],
    [/maximum cryptoperiod reached/, "истёк максимальный срок ключа"],
    [/synthetic attack injected/, "запущена учебная атака"],
    [/key material erased/, "ключевой материал стёрт"],
  ];
  return rules.reduce((s, [from, to]) => s.replace(from, to), text);
}
