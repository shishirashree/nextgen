"use client";

import { useEffect, useRef, useState } from "react";
import { API_URL } from "@/lib/api";
import { dateTime } from "@/lib/format";
import type { ChatMessage, EnquiryDetail } from "@/lib/types";
import type { Connection } from "@/lib/use-chat";

const URL_PATTERN = /(https?:\/\/[^\s]+)/g;

export function attachmentUrl(enquiryId: number, messageId: number): string {
  return `${API_URL}/enquiries/${enquiryId}/attachments/${messageId}`;
}

/** Plain links; links to one of this deal's call rooms get a "Join call" button that opens the call in the page. */
function MessageText({ text, callBase, onJoinCall }: { text: string; callBase: string; onJoinCall: (url: string) => void }) {
  return (
    <p className="whitespace-pre-line break-words">
      {text.split(URL_PATTERN).map((part, i) => {
        if (!/^https?:\/\//.test(part)) return part;
        const url = part.replace(/[.,)]+$/, "");
        if (url.startsWith(callBase)) {
          return (
            <button key={i} onClick={() => onJoinCall(url)} className="mx-1 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-medium text-white hover:bg-brand-700">
              Join call
            </button>
          );
        }
        return (
          <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
            {url}
          </a>
        );
      })}
    </p>
  );
}

const CONNECTION_TEXT: Record<Connection, { label: string; style: string }> = {
  live: { label: "Live", style: "bg-brand-500" },
  connecting: { label: "Connecting…", style: "bg-accent-400" },
  offline: { label: "Offline — reconnecting", style: "bg-hazard-500" },
};

interface Props {
  detail: EnquiryDetail;
  myUserId: number;
  messages: ChatMessage[] | null;
  connection: Connection;
  error: string | null;
  onSend: (body: string) => boolean;
  onUpload: (file: File, note: string) => Promise<void>;
  onJoinCall: (url: string) => void;
}

export function ChatPanel({ detail, myUserId, messages, connection, error, onSend, onUpload, onJoinCall }: Props) {
  const [text, setText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const callBase = `${detail.jitsi_domain.startsWith("http") ? "" : "https://"}${detail.jitsi_domain.replace(/\/$/, "")}/SymbioMatch-deal-${detail.id}-`;
  const company = { buyer: detail.buyer.name, supplier: detail.supplier.name };

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages?.length]);

  const submit = () => {
    const body = text.trim();
    if (body && onSend(body)) setText("");
  };

  const share = async (file: File) => {
    setUploading(true);
    setUploadError(null);
    try {
      await onUpload(file, text);
      setText("");
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const c = CONNECTION_TEXT[connection];
  return (
    <section className="flex flex-col rounded-lg border border-slate-200" aria-label="Chat">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2">
        <h2 className="font-semibold text-slate-900">Chat</h2>
        <span className="flex items-center gap-2 text-xs text-slate-600">
          <span className={`h-2 w-2 rounded-full ${c.style}`} aria-hidden />
          {c.label}
        </span>
      </div>

      <div ref={list} className="h-[28rem] space-y-3 overflow-y-auto p-4 text-sm" aria-live="polite">
        {messages === null && <p className="text-slate-500">Loading messages…</p>}
        {messages?.length === 0 && <p className="text-slate-500">No messages yet. Say hello.</p>}
        {messages?.map((m) => {
          const mine = m.sender_user_id === myUserId;
          const who = m.sender_side ? company[m.sender_side] : "Former member";
          if (m.is_system) {
            return (
              <div key={m.id} className="mx-auto max-w-[90%] rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
                <p className="mb-0.5 text-xs text-slate-500">
                  {who} · {dateTime(m.created_at)}
                </p>
                <MessageText text={m.body} callBase={callBase} onJoinCall={onJoinCall} />
              </div>
            );
          }
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[80%] rounded-lg px-3 py-2 ${mine ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-900"}`}>
                <p className={`mb-0.5 text-xs ${mine ? "text-brand-100" : "text-slate-500"}`}>
                  {mine ? "You" : who} · {dateTime(m.created_at)}
                </p>
                {m.attachment_name ? (
                  <>
                    <a href={attachmentUrl(detail.id, m.id)} target="_blank" rel="noopener noreferrer" className="font-medium underline">
                      📎 {m.attachment_name}
                    </a>
                    {m.body !== `Shared a file: ${m.attachment_name}` && <p className="mt-1 whitespace-pre-line break-words">{m.body}</p>}
                  </>
                ) : (
                  <p className="whitespace-pre-line break-words">{m.body}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-slate-200 p-3">
        {(error || uploadError) && (
          <p className="mb-2 text-xs text-hazard-700" role="alert">
            {uploadError ?? error}
          </p>
        )}
        <label htmlFor="chat-text" className="sr-only">
          Message
        </label>
        <textarea
          id="chat-text"
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          maxLength={5000}
          placeholder="Write a message. Enter to send, Shift+Enter for a new line."
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <label className={`cursor-pointer rounded-full border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 ${uploading ? "opacity-60" : ""}`}>
            {uploading ? "Uploading…" : "Attach file"}
            <input
              ref={fileInput}
              type="file"
              className="sr-only"
              disabled={uploading}
              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt"
              onChange={(e) => e.target.files?.[0] && share(e.target.files[0])}
            />
          </label>
          <button
            onClick={submit}
            disabled={!text.trim() || connection !== "live"}
            className="rounded-full bg-brand-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Send
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500">Text typed in the box is sent as the file&apos;s note when you attach a file.</p>
      </div>
    </section>
  );
}

export function SharedDocs({ enquiryId, messages }: { enquiryId: number; messages: ChatMessage[] | null }) {
  const files = (messages ?? []).filter((m) => m.attachment_name);
  return (
    <section className="rounded-card border border-slate-200 p-4 bg-white" aria-label="Shared documents">
      <h2 className="font-semibold text-slate-900">Shared documents</h2>
      {files.length === 0 ? (
        <p className="mt-1 text-sm text-slate-500">No files yet. Use “Attach file” in the chat to share a test report or SDS.</p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm">
          {files.map((m) => (
            <li key={m.id} className="flex justify-between gap-2">
              <a href={attachmentUrl(enquiryId, m.id)} target="_blank" rel="noopener noreferrer" className="truncate text-brand-700 underline">
                {m.attachment_name}
              </a>
              <span className="shrink-0 text-xs text-slate-500">{dateTime(m.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
