"use client";

import Link from "next/link";
import { useState } from "react";
import { ErrorMessage, Loading } from "@/components/states";
import { FormSteps } from "@/components/ui";
import { api } from "@/lib/api";
import type { Extraction } from "@/lib/types";

const EXTRACT_TIMEOUT_MS = 300_000;

interface Props {
  backHref: string;
  backLabel?: string;
  title?: string;
  hint: string;
  /** What to show once the document is read, usually a ReviewForm with extra fields. */
  review: (extraction: Extraction) => React.ReactNode;
}

export function DocumentExtract({ backHref, backLabel = "← Back to dashboard", title = "Read a document", hint, review }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extraction, setExtraction] = useState<Extraction | null>(null);

  // Reading starts as soon as a file is chosen: one less click.
  const upload = async (file: File | undefined) => {
    if (!file) return;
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
    <div className="mx-auto max-w-3xl">
      <Link href={backHref} className="text-sm font-medium text-brand-700 hover:underline">
        {backLabel}
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
      <p className="mt-1 text-sm text-slate-600">{hint}</p>
      <div className="mt-6">
        <FormSteps current={extraction ? 2 : 1} />
      </div>

      {!extraction && (
        <div className="mx-auto max-w-2xl space-y-4 rounded-card border border-slate-200 bg-white p-5 shadow-soft">
          {busy ? (
            <Loading label="Reading the document… this can take up to a minute." />
          ) : (
            <label className="block text-sm">
              <span className="font-medium text-slate-800">Choose a PDF or Word (.docx) file. We start reading it straight away.</span>
              <input
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => {
                  upload(e.target.files?.[0]);
                  e.target.value = "";
                }}
                className="mt-2 block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-brand-600 file:px-4 file:py-2 file:font-medium file:text-white hover:file:bg-brand-700"
              />
            </label>
          )}
          {error && <ErrorMessage message={error} />}
        </div>
      )}

      {extraction && (
        <div className="mt-6">
          {review(extraction)}
          <button onClick={() => setExtraction(null)} className="mt-6 text-sm text-slate-600 underline">
            Read another document
          </button>
        </div>
      )}
    </div>
  );
}
