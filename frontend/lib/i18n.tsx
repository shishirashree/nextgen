"use client";

import { useEffect, useState } from "react";
import en from "./locales/en.json";
import hi from "./locales/hi.json";
import kn from "./locales/kn.json";

/** Simple JSON dictionaries for the small-producer screens. English is the reference; every file has the same keys. */
export type Lang = "en" | "kn" | "hi";
export type Dictionary = typeof en;

export const DICTIONARIES: Record<Lang, Dictionary> = { en, kn, hi };
export const LANGUAGES: { id: Lang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "kn", label: "ಕನ್ನಡ" },
  { id: "hi", label: "हिन्दी" },
];
const STORAGE_KEY = "symbio:lang";

function isLang(v: string | null): v is Lang {
  return v === "en" || v === "kn" || v === "hi";
}

/** The chosen language, remembered in this browser. */
export function useLang(): [Lang, (l: Lang) => void] {
  const [lang, setLang] = useState<Lang>("en");
  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isLang(saved)) setLang(saved);
  }, []);
  const choose = (l: Lang) => {
    setLang(l);
    window.localStorage.setItem(STORAGE_KEY, l);
  };
  return [lang, choose];
}

export function LanguagePicker({ lang, onChange, label }: { lang: Lang; onChange: (l: Lang) => void; label: string }) {
  return (
    <div className="inline-flex rounded-md border border-slate-300 p-0.5" role="group" aria-label={label}>
      {LANGUAGES.map((l) => (
        <button
          key={l.id}
          type="button"
          onClick={() => onChange(l.id)}
          aria-pressed={lang === l.id}
          className={`rounded px-3 py-1.5 text-sm ${lang === l.id ? "bg-brand-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
