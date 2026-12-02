"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { DICTIONARIES, LANGUAGES, type Lang, useLang } from "@/lib/i18n";
import type { CallbackInput } from "@/lib/types";

const input = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 focus:border-brand-700 focus:outline-none";

function CallbackForm({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const t = DICTIONARIES[lang];
  const [form, setForm] = useState<CallbackInput>({ name: "", phone: "", preferred_language: lang, preferred_time: "", topic: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const set = (k: keyof CallbackInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/callbacks", { body: form });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-4" role="status">
        <p className="text-base text-brand-800">{t.cb_done}</p>
        <button onClick={onClose} className="rounded-full border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50">
          {t.cb_close}
        </button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-3 text-sm">
      <p className="text-slate-600">{t.cb_intro}</p>
      <label className="block">
        <span className="font-medium text-slate-800">{t.cb_name}</span>
        <input required minLength={2} maxLength={120} autoComplete="name" value={form.name} onChange={set("name")} className={input} />
      </label>
      <label className="block">
        <span className="font-medium text-slate-800">{t.cb_phone}</span>
        <input required type="tel" inputMode="tel" autoComplete="tel" placeholder="98450 12345" value={form.phone} onChange={set("phone")} className={input} />
      </label>
      <label className="block">
        <span className="font-medium text-slate-800">{t.cb_language}</span>
        <select value={form.preferred_language} onChange={set("preferred_language")} className={input}>
          {LANGUAGES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="font-medium text-slate-800">{t.cb_time}</span>
        <input required minLength={2} maxLength={60} placeholder={t.cb_time_hint} value={form.preferred_time} onChange={set("preferred_time")} className={input} />
      </label>
      <label className="block">
        <span className="font-medium text-slate-800">{t.cb_topic}</span>
        <input required minLength={3} maxLength={200} value={form.topic} onChange={set("topic")} className={input} />
      </label>
      <p className="text-xs text-slate-500">{t.cb_privacy}</p>
      {error && (
        <p className="text-hazard-700" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="rounded-full bg-brand-700 px-4 py-2 font-medium text-white hover:bg-brand-800 disabled:opacity-60">
          {busy ? t.cb_sending : t.cb_send}
        </button>
        <button type="button" onClick={onClose} className="rounded-full border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50">
          {t.cb_close}
        </button>
      </div>
    </form>
  );
}

/** "Request a callback": for visitors and logged-in users. `big` is the prominent version for small-producer screens.
 *  Pass `lang` when the page already has a language picker; otherwise the remembered language is used. */
export function CallbackButton({ variant = "link", lang }: { variant?: "link" | "big"; lang?: Lang }) {
  const [remembered] = useLang();
  const current = lang ?? remembered;
  const t = DICTIONARIES[current];
  const [open, setOpen] = useState(false);
  const style =
    variant === "big"
      ? "w-full rounded-card border-2 border-brand-700 px-5 py-4 text-lg font-semibold text-brand-800 hover:bg-brand-50"
      : "font-medium text-slate-700 hover:text-slate-900";

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={style}>
        📞 {t.cb_button}
      </button>
      {open && (
        <div className="anim-fade fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="callback-title">
          <div className="anim-modal max-h-full w-full max-w-md overflow-y-auto rounded-card bg-white p-5 shadow-lift">
            <h2 id="callback-title" className="mb-3 text-lg font-semibold text-slate-900">
              {t.cb_button}
            </h2>
            <CallbackForm key={current} lang={current} onClose={() => setOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}
