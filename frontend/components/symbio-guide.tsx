"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { GuideAction, GuideLanguage, GuideReply } from "@/lib/types";

type Member = "supplier" | "buyer";

interface Turn {
  role: "user" | "assistant";
  content: string;
  actions?: GuideAction[];
  suggestTicket?: boolean;
}

const HISTORY_SENT = 6;
const CHAT_TIMEOUT_MS = 90_000;

const LANGUAGES: { id: GuideLanguage; label: string }[] = [
  { id: "en", label: "English" },
  { id: "kn", label: "ಕನ್ನಡ" },
  { id: "hi", label: "हिन्दी" },
];

const STARTERS: Record<Member, Record<GuideLanguage, string[]>> = {
  supplier: {
    en: ["How do I list a by-product?", "How do I claim my Unclaimed profile?", "What is the Nearby buyers tab?"],
    hi: ["मैं बाय-प्रोडक्ट की लिस्टिंग कैसे करूँ?", "मैं अपनी Unclaimed प्रोफ़ाइल कैसे क्लेम करूँ?", "Nearby buyers टैब क्या है?"],
    kn: ["ಉಪ-ಉತ್ಪನ್ನವನ್ನು ಪಟ್ಟಿ ಮಾಡುವುದು ಹೇಗೆ?", "ನನ್ನ Unclaimed ಪ್ರೊಫೈಲ್ ಅನ್ನು ಕ್ಲೈಮ್ ಮಾಡುವುದು ಹೇಗೆ?", "Nearby buyers ಟ್ಯಾಬ್ ಎಂದರೇನು?"],
  },
  buyer: {
    en: ["How do I post a requirement?", "How is delivered cost worked out?", "Why are contact details hidden?"],
    hi: ["मैं अपनी ज़रूरत कैसे पोस्ट करूँ?", "डिलीवर्ड लागत कैसे निकाली जाती है?", "संपर्क विवरण क्यों छिपे हैं?"],
    kn: ["ನನ್ನ ಅಗತ್ಯವನ್ನು ಪೋಸ್ಟ್ ಮಾಡುವುದು ಹೇಗೆ?", "ತಲುಪಿಸಿದ ವೆಚ್ಚವನ್ನು ಹೇಗೆ ಲೆಕ್ಕ ಹಾಕಲಾಗುತ್ತದೆ?", "ಸಂಪರ್ಕ ವಿವರಗಳು ಏಕೆ ಮರೆಯಾಗಿವೆ?"],
  },
};

const TEXT: Record<GuideLanguage, { placeholder: string; send: string; ticket: string; thinking: string }> = {
  en: { placeholder: "Ask about using SymbioMatch…", send: "Send", ticket: "Raise a support ticket", thinking: "SymbioGuide is thinking…" },
  hi: { placeholder: "SymbioMatch के बारे में पूछें…", send: "भेजें", ticket: "सपोर्ट टिकट बनाएँ", thinking: "SymbioGuide सोच रहा है…" },
  kn: { placeholder: "SymbioMatch ಬಗ್ಗೆ ಕೇಳಿ…", send: "ಕಳುಹಿಸಿ", ticket: "ಸಪೋರ್ಟ್ ಟಿಕೆಟ್ ಸಲ್ಲಿಸಿ", thinking: "SymbioGuide ಯೋಚಿಸುತ್ತಿದೆ…" },
};

function stored<T>(key: string, fallback: T): T {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Floating help chat for logged-in suppliers and buyers. History lives in this browser tab's session only. */
export function SymbioGuide() {
  const { me } = useAuth();
  const role = me?.user.role;
  if (!me || (role !== "supplier" && role !== "buyer")) return null;
  return <Guide key={me.user.id} userId={me.user.id} role={role} />;
}

function Guide({ userId, role }: { userId: number; role: Member }) {
  const pathname = usePathname();
  const storageKey = `symbioguide:${userId}`;
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<GuideLanguage>("en");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = stored<{ language: GuideLanguage; turns: Turn[] }>(storageKey, { language: "en", turns: [] });
    setLanguage(saved.language);
    setTurns(saved.turns);
    setLoaded(true);
  }, [storageKey]);

  useEffect(() => {
    if (loaded) window.sessionStorage.setItem(storageKey, JSON.stringify({ language, turns }));
  }, [loaded, storageKey, language, turns]);

  useEffect(() => {
    if (open) bottom.current?.scrollIntoView({ block: "end" });
  }, [open, turns, sending]);

  async function send(message: string) {
    const text = message.trim();
    if (!text || sending) return;
    const history = turns.slice(-HISTORY_SENT).map(({ role: r, content }) => ({ role: r, content }));
    setTurns((t) => [...t, { role: "user", content: text }]);
    setInput("");
    setSending(true);
    setError(null);
    try {
      const r = await api<GuideReply>("/assistant/chat", {
        body: { message: text, language, page: pathname, history },
        timeoutMs: CHAT_TIMEOUT_MS,
      });
      setTurns((t) => [...t, { role: "assistant", content: r.reply, actions: r.actions, suggestTicket: r.suggest_ticket }]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  const t = TEXT[language];
  return (
    <div className={`fixed right-4 z-40 flex flex-col items-end gap-2 md:bottom-4 ${pathname === "/" ? "bottom-4" : "bottom-20"}`}>
      {open && (
        <section
          aria-label="SymbioGuide help chat"
          className="flex h-[32rem] max-h-[calc(100vh-6rem)] w-[22rem] max-w-[calc(100vw-2rem)] flex-col rounded-lg border border-slate-200 bg-white shadow-lg"
        >
          <header className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
            <div>
              <p className="text-sm font-semibold text-slate-900">SymbioGuide</p>
              <p className="text-xs text-slate-500">Help with using SymbioMatch</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as GuideLanguage)}
                aria-label="Reply language"
                className="rounded-xl border border-slate-300 px-1.5 py-1 text-xs"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
              <button onClick={() => setOpen(false)} aria-label="Close SymbioGuide" className="px-1 text-lg leading-none text-slate-500 hover:text-slate-900">
                ×
              </button>
            </div>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3 text-sm">
            <p className="rounded-md bg-slate-50 p-2 text-xs text-slate-600">
              Answers come from the help articles and your own account. SymbioGuide can&apos;t judge material safety or compatibility, or give legal or price
              advice, and it never makes changes for you.
            </p>
            {turns.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {STARTERS[role][language].map((s) => (
                  <button key={s} onClick={() => send(s)} className="rounded-full border border-brand-600 px-3 py-1 text-left text-xs text-brand-700 hover:bg-brand-50">
                    {s}
                  </button>
                ))}
              </div>
            )}
            {turns.map((turn, i) => (
              <div key={i} className={turn.role === "user" ? "flex justify-end" : ""}>
                <div className={`max-w-[85%] rounded-lg px-3 py-2 ${turn.role === "user" ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-900"}`}>
                  <p className="whitespace-pre-wrap">{turn.content}</p>
                  {turn.role === "assistant" && ((turn.actions?.length ?? 0) > 0 || turn.suggestTicket) && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {turn.actions?.map((a) => (
                        <Link key={a.href} href={a.href} className="rounded-full border border-brand-600 bg-white px-2 py-1 text-xs font-medium text-brand-700 hover:bg-brand-50">
                          {a.label}
                        </Link>
                      ))}
                      {turn.suggestTicket && !turn.actions?.some((a) => a.href === "/help#contact") && (
                        <Link href="/help#contact" className="rounded-full bg-brand-600 px-2 py-1 text-xs font-medium text-white hover:bg-brand-700">
                          {t.ticket}
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <p className="text-xs text-slate-500" role="status">
                {t.thinking}
              </p>
            )}
            {error && (
              <div className="rounded-md border border-hazard-100 bg-hazard-50 p-2 text-xs text-hazard-700" role="alert">
                <p>{error}</p>
                <Link href="/help#contact" className="mt-1 inline-block font-medium underline">
                  {t.ticket}
                </Link>
              </div>
            )}
            <div ref={bottom} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex gap-2 border-t border-slate-200 p-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={500}
              placeholder={t.placeholder}
              aria-label="Message SymbioGuide"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="rounded-full bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {t.send}
            </button>
          </form>
        </section>
      )}
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="rounded-full bg-brand-600 px-4 py-2.5 text-sm font-medium text-white shadow-md hover:bg-brand-700"
      >
        {open ? "Close help" : "Ask SymbioGuide"}
      </button>
    </div>
  );
}
