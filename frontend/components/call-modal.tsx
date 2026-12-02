"use client";

import { useEffect, useRef, useState } from "react";

/** Jitsi call embedded in an iframe (code.md §2). The "Open meeting in new tab" link is always there as the fallback. */
export function CallModal({ url, onClose }: { url: string; onClose: () => void }) {
  const [voiceOnly, setVoiceOnly] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    d?.showModal();
    return () => d?.close();
  }, []);

  const config = voiceOnly ? "#config.startAudioOnly=true&config.startWithVideoMuted=true" : "#config.startAudioOnly=false";
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="anim-modal m-auto w-[min(64rem,95vw)] rounded-card p-0 backdrop:bg-slate-900/40"
      aria-label="Call"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="font-semibold text-slate-900">Call</h2>
        <div className="inline-flex rounded-full border border-slate-300 p-0.5 text-sm" role="group" aria-label="Call type">
          {[
            { voice: false, label: "Video" },
            { voice: true, label: "Voice only" },
          ].map((o) => (
            <button
              key={o.label}
              onClick={() => setVoiceOnly(o.voice)}
              aria-pressed={voiceOnly === o.voice}
              className={`rounded px-3 py-1 ${voiceOnly === o.voice ? "bg-brand-700 text-white" : "text-slate-700 hover:bg-slate-50"}`}
            >
              {o.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 text-sm">
          <a href={url} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline">
            Open meeting in new tab
          </a>
          <button onClick={onClose} className="rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
            Leave call
          </button>
        </div>
      </div>
      <iframe
        key={config}
        src={`${url}${config}`}
        title="Jitsi call"
        allow="camera; microphone; fullscreen; display-capture; autoplay; clipboard-write"
        className="h-[70vh] w-full border-0"
      />
      <p className="px-4 py-2 text-xs text-slate-500">
        Calls run on Jitsi. If the call doesn&apos;t load here, use “Open meeting in new tab”. Switching between video and voice rejoins the call.
      </p>
    </dialog>
  );
}
