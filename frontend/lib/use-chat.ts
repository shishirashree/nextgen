"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, API_URL } from "./api";
import type { ChatMessage } from "./types";

export type Connection = "connecting" | "live" | "offline";

const MAX_RETRY_MS = 15000;

function merge(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/**
 * Deal-room chat: history over HTTP, live messages over the WebSocket /ws/enquiries/{id}.
 * The login cookie authenticates the socket. Reconnects with backoff and reloads history to catch anything missed.
 * `onSystem` runs when a system note arrives (quote sent, status changed, …) so the page can refresh the deal.
 */
export function useChat(enquiryId: number, myUserId: number, onSystem: () => void) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");
  const socket = useRef<WebSocket | null>(null);
  const onSystemRef = useRef(onSystem);
  useEffect(() => {
    onSystemRef.current = onSystem;
  }, [onSystem]);

  const loadHistory = useCallback(async () => {
    try {
      const history = await api<ChatMessage[]>(`/enquiries/${enquiryId}/messages`);
      setMessages((prev) => merge(prev ?? [], history));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [enquiryId]);

  useEffect(() => {
    let stopped = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      setConnection("connecting");
      const ws = new WebSocket(`${API_URL.replace(/^http/, "ws")}/ws/enquiries/${enquiryId}`);
      socket.current = ws;
      ws.onopen = () => {
        attempt = 0;
        setConnection("live");
        loadHistory();
      };
      ws.onmessage = (event: MessageEvent<string>) => {
        let data: { type: string; message?: ChatMessage; detail?: string };
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }
        if (data.type === "error" && data.detail) setError(data.detail);
        const message = data.message;
        if (data.type !== "message" || !message) return;
        setMessages((prev) => merge(prev ?? [], [message]));
        if (message.sender_user_id !== myUserId && document.visibilityState === "visible") {
          ws.send(JSON.stringify({ type: "read", message_id: message.id }));
        }
        if (message.is_system) onSystemRef.current();
      };
      ws.onclose = () => {
        if (stopped) return;
        setConnection("offline");
        timer = setTimeout(connect, Math.min(1000 * 2 ** attempt++, MAX_RETRY_MS));
      };
    };

    loadHistory();
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket.current?.close();
    };
  }, [enquiryId, myUserId, loadHistory]);

  /** Returns false when the socket isn't connected, so the text can stay in the box. */
  const send = useCallback((body: string): boolean => {
    const ws = socket.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError("Not connected. Reconnecting — try again in a moment.");
      return false;
    }
    setError(null);
    ws.send(JSON.stringify({ type: "message", body }));
    return true;
  }, []);

  const upload = useCallback(
    async (file: File, note: string) => {
      const form = new FormData();
      form.append("file", file);
      if (note.trim()) form.append("note", note.trim());
      const message = await api<ChatMessage>(`/enquiries/${enquiryId}/attachments`, { body: form, timeoutMs: 60000 });
      setMessages((prev) => merge(prev ?? [], [message]));
    },
    [enquiryId],
  );

  return { messages, error, setError, connection, send, upload };
}
