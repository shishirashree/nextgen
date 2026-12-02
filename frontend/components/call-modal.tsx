"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { CallInfo } from "@/lib/types";

/** The room name is the last part of the call link (before any ?jwt=). */
function roomOf(url: string): string | null {
  try {
    return new URL(url).pathname.split("/").filter(Boolean).pop() ?? null;
  } catch {
    return null;
  }
}

/**
 * Jitsi call embedded in an iframe (code.md §2).
 * - The link for this person is fetched first (it carries their JaaS moderator token when JaaS is configured).
 * - Browsers only give camera and microphone to a secure page (https, or localhost). On plain http over a network
 *   address the iframe would be dead, so we show a clear message and make "Open call in new tab" the main button.
 */
export function CallModal({ url, enquiryId, onClose }: { url: string; enquiryId: number; onClose: () => void }) {
  const [voiceOnly, setVoiceOnly] = useState(false);
  // null until mounted, so the server render and the first client render match.
  const [canEmbed, setCanEmbed] = useState<boolean | null>(null);
  const [joinUrl, setJoinUrl] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    setCanEmbed(window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function");
    const room = roomOf(url);
    let cancelled = false;
    api<CallInfo>(`/enquiries/${enquiryId}/call${room ? `?room=${encodeURIComponent(room)}` : ""}`)
      .then((c) => !cancelled && setJoinUrl(c.url))
      .catch(() => !cancelled && setJoinUrl(url)); // the plain link still works on meet.jit.si
    const d = dialog.current;
    d?.showModal();
    return () => {
      cancelled = true;
      d?.close();
    };
  }, [enquiryId, url]);

  const config = voiceOnly ? "#config.startAudioOnly=true&config.startWithVideoMuted=true" : "#config.startAudioOnly=false";
  const ready = canEmbed !== null && joinUrl !== null;
  const openUrl = joinUrl ?? url;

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
          <a href={openUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline">
            Open meeting in new tab
          </a>
          <button onClick={onClose} className="rounded-full border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
            Leave call
          </button>
        </div>
      </div>
      {!ready && <p className="flex h-[60vh] items-center justify-center text-sm text-slate-600">Preparing the call…</p>}
      {ready && canEmbed === false && (
        <div className="flex h-[60vh] flex-col items-center justify-center gap-4 px-6 text-center">
          <h3 className="text-lg font-semibold text-slate-900">Video calls need a secure connection</h3>
          <p className="max-w-md text-sm text-slate-600">
            This page is open over plain http on a network address, and browsers don&apos;t give cameras and microphones to that kind of page. Open the call in a new tab
            (it works on any laptop), or open SymbioMatch over https as described in the README.
          </p>
          <a
            href={openUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-800"
          >
            Open call in new tab
          </a>
        </div>
      )}
      {ready && canEmbed === true && (
        <iframe
          key={config}
          src={`${openUrl}${config}`}
          title="Jitsi call"
          allow="camera; microphone; fullscreen; display-capture; autoplay; clipboard-write"
          className="h-[70vh] w-full border-0"
        />
      )}
      <p className="px-4 py-2 text-xs text-slate-500">
        Calls run on Jitsi. If the call doesn&apos;t load here, use “Open meeting in new tab”. Switching between video and voice rejoins the call.
      </p>
    </dialog>
  );
}
