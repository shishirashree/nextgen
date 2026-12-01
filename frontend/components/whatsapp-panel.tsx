"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import type { EnquiryDetail } from "@/lib/types";

/** "Chat on WhatsApp" once a quote is accepted (same rule as other contacts), and your own company's number. */
export function WhatsAppPanel({ detail, onPhoneSaved }: { detail: EnquiryDetail; onPhoneSaved: () => void }) {
  const [phone, setPhone] = useState(detail.my_company_phone ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const theirPhone = detail.contacts ? (detail.my_side === "buyer" ? detail.contacts.supplier_phone : detail.contacts.buyer_phone) : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const out = await api<{ contact_phone: string | null }>("/company/contact-phone", { method: "PUT", body: { contact_phone: phone.trim() || null } });
      setPhone(out.contact_phone ?? "");
      setSaved(true);
      onPhoneSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 border-t border-gray-100 pt-3 text-sm">
      {detail.contacts && (
        <>
          {theirPhone && <p className="text-gray-900">Phone: {theirPhone}</p>}
          <a
            href={detail.contacts.whatsapp_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex rounded-md bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700"
          >
            Chat on WhatsApp
          </a>
          <p className="text-xs text-gray-500">
            {theirPhone
              ? `Opens WhatsApp with a message about enquiry #${detail.id}.`
              : `The other company has not added a phone number, so WhatsApp will ask whom to send the message about enquiry #${detail.id} to.`}{" "}
            Keep agreed terms in this deal room.
          </p>
        </>
      )}
      <form onSubmit={save} className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="text-xs text-gray-600">Your company&apos;s WhatsApp number</span>
          <input
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="98450 12345"
            className="mt-0.5 block w-40 rounded-md border border-gray-300 px-2 py-1"
          />
        </label>
        <button type="submit" disabled={busy} className="rounded-md border border-gray-300 px-3 py-1 font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">
          {busy ? "Saving…" : "Save"}
        </button>
      </form>
      <p className="text-xs text-gray-500">Shared with the other company only after a quote is accepted.</p>
      {saved && <p className="text-xs text-emerald-700" role="status">Saved.</p>}
      {error && (
        <p className="text-xs text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
