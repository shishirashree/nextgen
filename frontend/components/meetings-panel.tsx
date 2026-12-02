"use client";

import { useState } from "react";
import { api, API_URL } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { CallInfo, EnquiryDetail } from "@/lib/types";

function localNow(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function ScheduleForm({ enquiryId, onDone, onCancel }: { enquiryId: number; onDone: (d: EnquiryDetail) => void; onCancel: () => void }) {
  const [when, setWhen] = useState("");
  const [duration, setDuration] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const at = new Date(when);
    if (!when || Number.isNaN(at.getTime())) return setError("Choose a date and time.");
    if (at <= new Date()) return setError("Pick a meeting time in the future.");
    setBusy(true);
    setError(null);
    try {
      // The browser's local time, sent with its UTC offset.
      onDone(await api<EnquiryDetail>(`/enquiries/${enquiryId}/meetings`, { body: { scheduled_at: at.toISOString(), duration_minutes: duration } }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const input = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-700 focus:outline-none";
  return (
    <form onSubmit={submit} className="mt-3 space-y-2 text-sm" noValidate>
      <label className="block text-slate-700">
        Date and time
        <input type="datetime-local" min={localNow()} value={when} onChange={(e) => setWhen(e.target.value)} className={input} />
      </label>
      <label className="block text-slate-700">
        Length
        <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} className={input}>
          {[15, 30, 45, 60, 90].map((m) => (
            <option key={m} value={m}>
              {m} minutes
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p className="text-xs text-hazard-700" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button disabled={busy} className="rounded-full bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60">
          {busy ? "Saving…" : "Save meeting"}
        </button>
        <button type="button" onClick={onCancel} className="rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function MeetingsPanel({ detail, onChange, onCall }: { detail: EnquiryDetail; onChange: (d: EnquiryDetail) => void; onCall: (url: string) => void }) {
  const [scheduling, setScheduling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startCall = async () => {
    setBusy(true);
    setError(null);
    try {
      const call = await api<CallInfo>(`/enquiries/${detail.id}/call`, { method: "POST" });
      onCall(call.url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const upcoming = detail.meetings.filter((m) => new Date(m.scheduled_at).getTime() + m.duration_minutes * 60000 > Date.now());
  return (
    <section className="rounded-card border border-line p-4 bg-white" aria-label="Calls and meetings">
      <h2 className="font-semibold text-slate-900">Calls and meetings</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          onClick={startCall}
          disabled={busy}
          className="rounded-full border border-brand-700 px-4 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-60"
        >
          {busy ? "Starting…" : "Start call"}
        </button>
        {!scheduling && (
          <button onClick={() => setScheduling(true)} className="rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
            Schedule meeting
          </button>
        )}
      </div>
      {error && (
        <p className="mt-2 text-xs text-hazard-700" role="alert">
          {error}
        </p>
      )}
      {scheduling && (
        <ScheduleForm
          enquiryId={detail.id}
          onCancel={() => setScheduling(false)}
          onDone={(d) => {
            setScheduling(false);
            onChange(d);
          }}
        />
      )}
      {upcoming.length > 0 && (
        <ul className="mt-3 space-y-2 text-sm">
          {upcoming.map((m) => (
            <li key={m.id} className="rounded-md bg-slate-50 p-2">
              <p className="font-medium text-slate-900">{dateTime(m.scheduled_at)}</p>
              <p className="text-xs text-slate-600">{m.duration_minutes} minutes</p>
              <div className="mt-1 flex gap-3 text-xs">
                <button onClick={() => onCall(m.url)} className="font-medium text-brand-700 underline">
                  Join
                </button>
                <a href={`${API_URL}/enquiries/${detail.id}/meetings/${m.id}/ics`} className="text-brand-700 underline">
                  Add to calendar (.ics)
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
