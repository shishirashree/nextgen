"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { HazardBadge } from "@/components/badges";
import { CallModal } from "@/components/call-modal";
import { ChatPanel, SharedDocs } from "@/components/chat-panel";
import { DealPanel } from "@/components/deal-panel";
import { StatusBar } from "@/components/deal-status";
import { MeetingsPanel } from "@/components/meetings-panel";
import { QuotePanel } from "@/components/quote-panel";
import { WhatsAppPanel } from "@/components/whatsapp-panel";
import { ErrorMessage, Loading } from "@/components/states";
import { api } from "@/lib/api";
import { homeFor, useAuth } from "@/lib/auth";
import { trustText } from "@/lib/format";
import type { EnquiryDetail, PartyCompany } from "@/lib/types";
import { useChat } from "@/lib/use-chat";

function CompanyLine({ role, company, emails }: { role: string; company: PartyCompany; emails: string[] | null }) {
  return (
    <div className="text-sm">
      <p className="text-xs uppercase tracking-wide text-gray-500">{role}</p>
      <p className="font-medium text-gray-900">{company.name}</p>
      <p className="text-gray-600">
        {company.city ?? "City not provided"} · Trust score {trustText(company.trust_score)}
      </p>
      {emails && emails.map((e) => <p key={e} className="text-gray-900">{e}</p>)}
    </div>
  );
}

function DealRoom({ enquiryId, myUserId }: { enquiryId: number; myUserId: number }) {
  const [detail, setDetail] = useState<EnquiryDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [callUrl, setCallUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setDetail(await api<EnquiryDetail>(`/enquiries/${enquiryId}`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [enquiryId]);

  useEffect(() => {
    load();
  }, [load]);

  const chat = useChat(enquiryId, myUserId, load);

  if (error && !detail) return <ErrorMessage message={error} onRetry={load} />;
  if (!detail) return <Loading label="Opening deal room…" />;

  const other = detail.my_side === "buyer" ? detail.supplier : detail.buyer;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-gray-900">
              {detail.material_name} with {other.name}
            </h1>
            {detail.is_hazardous && <HazardBadge />}
          </div>
          <p className="mt-1 text-sm text-gray-600">
            “{detail.listing_title}”
            {detail.requirement_quantity_tonnes_per_month && detail.delivered_to
              ? ` · ${Number(detail.requirement_quantity_tonnes_per_month).toLocaleString("en-IN")} t/month to ${detail.delivered_to}`
              : ""}
          </p>
        </div>
      </div>
      <div className="mt-4">
        <StatusBar status={detail.status} />
      </div>
      <p className="mt-3 text-sm text-gray-600">Potential match — companies must verify technical suitability.</p>
      {error && (
        <div className="mt-3">
          <ErrorMessage message={error} onRetry={load} />
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-4">
          <ChatPanel
            detail={detail}
            myUserId={myUserId}
            messages={chat.messages}
            connection={chat.connection}
            error={chat.error}
            onSend={chat.send}
            onUpload={chat.upload}
            onJoinCall={setCallUrl}
          />
          <SharedDocs enquiryId={detail.id} messages={chat.messages} />
        </div>
        <div className="space-y-4">
          <section className="space-y-3 rounded-lg border border-gray-200 p-4" aria-label="Companies">
            <h2 className="font-semibold text-gray-900">Companies</h2>
            <CompanyLine role="Buyer" company={detail.buyer} emails={detail.contacts?.buyer_emails ?? null} />
            <CompanyLine role="Supplier" company={detail.supplier} emails={detail.contacts?.supplier_emails ?? null} />
            {!detail.contacts && <p className="text-xs text-gray-500">Contact details are shared with both companies once a quote is accepted.</p>}
            <WhatsAppPanel detail={detail} onPhoneSaved={load} />
          </section>
          <QuotePanel detail={detail} onChange={setDetail} />
          <DealPanel detail={detail} onChange={setDetail} />
          <MeetingsPanel detail={detail} onChange={setDetail} onCall={setCallUrl} />
        </div>
      </div>
      {callUrl && <CallModal url={callUrl} onClose={() => setCallUrl(null)} />}
    </>
  );
}

export default function DealRoomPage() {
  const { enquiryId } = useParams<{ enquiryId: string }>();
  const { me } = useAuth();
  if (!me) return null; // the layout's guard redirects to login
  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      <Link href={`${homeFor(me.user.role)}?tab=enquiries`} className="text-sm text-emerald-700 underline">
        ← Back to enquiries
      </Link>
      <div className="mt-4">
        <DealRoom enquiryId={Number(enquiryId)} myUserId={me.user.id} />
      </div>
    </main>
  );
}
