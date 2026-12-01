"use client";

import Link from "next/link";
import { useState } from "react";
import { ReviewForm } from "@/components/review-form";
import { ErrorMessage, Loading } from "@/components/states";
import { api } from "@/lib/api";
import type { Extraction } from "@/lib/types";

const EXTRACT_TIMEOUT_MS = 300_000;

export function DocumentExtract({ backHref, hint }: { backHref: string; hint: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extraction, setExtraction] = useState<Extraction | null>(null);

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return setError("Choose a PDF or Word file first.");
    if (file.type.startsWith("image/")) return setError("Images can't be read yet. Please upload the document as a PDF.");
    const form = new FormData();
    form.append("file", file);
    setBusy(true);
    setError(null);
    try {
      setExtraction(await api<Extraction>("/extract", { method: "POST", body: form, timeoutMs: EXTRACT_TIMEOUT_MS }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-6 py-8">
      <Link href={backHref} className="text-sm text-emerald-700 underline">
        ← Back to dashboard
      </Link>
      <h1 className="mt-4 text-2xl font-semibold text-gray-900">Read a document</h1>
      <p className="mt-1 text-sm text-gray-600">{hint}</p>

      {!extraction && (
        <form onSubmit={upload} className="mt-6 space-y-4 rounded-lg border border-gray-200 p-5">
          <label className="block text-sm">
            <span className="font-medium text-gray-800">PDF or Word (.docx) file</span>
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-gray-100 file:px-3 file:py-2"
            />
          </label>
          {busy ? (
            <Loading label="Reading the document… this can take up to a minute." />
          ) : (
            <button type="submit" disabled={!file} className="rounded-md bg-emerald-600 px-5 py-2.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-60">
              Read document
            </button>
          )}
          {error && <ErrorMessage message={error} />}
        </form>
      )}

      {extraction && (
        <div className="mt-6">
          <ReviewForm extraction={extraction} />
          <button onClick={() => { setExtraction(null); setFile(null); }} className="mt-6 text-sm text-gray-600 underline">
            Read another document
          </button>
        </div>
      )}
    </main>
  );
}
