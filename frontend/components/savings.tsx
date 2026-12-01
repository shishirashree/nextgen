"use client";

import { useState } from "react";
import { checkAmount, rupees } from "@/lib/format";

/** An optional ₹/tonne figure the user types in themselves (never stored). Savings appear only once it is applied. */
export function FigureInput({
  id,
  label,
  hint,
  applied,
  onApply,
}: {
  id: string;
  label: string;
  hint: string;
  applied: string | null;
  onApply: (value: string | null) => void;
}) {
  const [text, setText] = useState(applied ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = checkAmount(label, text) ?? (text.trim() !== "" && Number(text) > 10_000_000 ? `${label} looks too large.` : null);
    setError(problem);
    if (!problem) onApply(text.trim() === "" ? null : String(Number(text)));
  };

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <div>
        <label htmlFor={id} className="block text-sm font-medium text-gray-700">
          {label} <span className="font-normal text-gray-500">(optional)</span>
        </label>
        <div className="mt-1 flex items-center rounded-md border border-gray-300 focus-within:border-emerald-600">
          <span className="pl-3 text-sm text-gray-500">₹</span>
          <input
            id={id}
            inputMode="decimal"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. 900"
            className="w-28 rounded-md px-2 py-1.5 text-sm outline-none"
          />
          <span className="pr-3 text-sm text-gray-500">/ tonne</span>
        </div>
      </div>
      <button type="submit" className="rounded-md border border-emerald-600 px-3 py-1.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50">
        Show savings
      </button>
      {applied !== null && (
        <button
          type="button"
          onClick={() => {
            setText("");
            setError(null);
            onApply(null);
          }}
          className="px-2 py-1.5 text-sm text-gray-600 underline"
        >
          Clear
        </button>
      )}
      <p className="basis-full text-xs text-gray-500">{hint}</p>
      {error && (
        <p className="basis-full text-xs text-red-700" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** "₹12,000 saved" or "₹1,200 more" for a signed amount. */
export function savingText(perMonth: string): string {
  const n = Number(perMonth);
  return n >= 0 ? `${rupees(perMonth)} saved` : `${rupees(String(-n))} more than today`;
}

export function SavingsCard({ title, amount, children }: { title: string; amount: string | null; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
      <p className="text-sm font-medium text-emerald-900">{title}</p>
      {amount !== null && <p className="mt-1 text-2xl font-semibold text-emerald-900">{amount}</p>}
      <div className="mt-1 text-sm text-emerald-900">{children}</div>
    </div>
  );
}
