"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { HazardBadge } from "@/components/badges";
import { CallModal } from "@/components/call-modal";
import { ChatPanel, SharedDocs } from "@/components/chat-panel";
import { DealPanel } from "@/components/deal-panel";
import { StatusBar } from "@/components/deal-status";
import { MeetingsPanel } from "@/components/meetings-panel";
import { QuotePanel } from "@/components/quote-panel";
import { WhatsAppPanel } from "@/components/whatsapp-panel";
import { ErrorMessage, Loading } from "@/components/states";
import { celebratedBefore, markCelebrated, SuccessCelebration } from "@/components/success-celebration";
import { Card, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { homeFor, useAuth } from "@/lib/auth";
import { trustText } from "@/lib/format";
import type { EnquiryDetail, EnquiryStatus, PartyCompany } from "@/lib/types";
import { useChat } from "@/lib/use-chat";

/** Plain phone call to the other company. Only shown after a quote is accepted (contacts are null before that). */
function PhoneLine({ phone }: { phone: string | null }) {
  return (
    <p className="text-sm text-slate-700">
      Phone call:{" "}
      {phone ? (
        <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className="font-medium text-brand-700 underline">
          {phone}
        </a>
      ) : (
        "no number added yet"
      )}
    </p>
  );
}

function CompanyLine({ role, company, emails }: { role: string; company: PartyCompany; emails: string[] | null }) {
  return (
    <div className="text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{role}</p>
      <p className="font-medium text-slate-900">{company.name}</p>
      <p className="text-slate-600">
        {company.city ?? "City not provided"} · Trust score {trustText(company.trust_score)}
      </p>
      {emails && emails.map((e) => <p key={e} className="text-slate-900">{e}</p>)}
    </div>
  );
}

type Celebration = Extract<EnquiryStatus, "delivered" | "terms_agreed">;

/**
 * Shows the success celebration when the status moves to Terms agreed or Delivered while the room is open
 * (either from this user's own action or from the other company's, via the chat's system message).
 * Once per deal in this browser; a page that opens on an already-delivered deal shows nothing.
 */
function useCelebration(detail: EnquiryDetail | null) {
  const [shown, setShown] = useState<Celebration | null>(null);
  const prev = useRef<EnquiryStatus | null>(null);
  const status = detail?.status ?? null;
  const id = detail?.id;
  useEffect(() => {
    if (!status || id === undefined) return;
    const before = prev.current;
    prev.current = status;
    if (before === null || before === status) return;
    if (status !== "delivered" && status !== "terms_agreed") return;
    const key = `sm_celebrated_${status === "delivered" ? "delivered" : "terms"}_${id}`;
    if (celebratedBefore(key)) return;
    markCelebrated(key);
    setShown(status);
  }, [status, id]);
  return [shown, () => setShown(null)] as const;
}

function DeliveredCelebration({ detail, onClose }: { detail: EnquiryDetail; onClose: () => void }) {
  const deal = detail.deal;
  const other = detail.my_side === "buyer" ? detail.supplier : detail.buyer;
  const rated = detail.ratings.some((r) => r.from_side === detail.my_side);
  const qty = deal ? Number(deal.terms.quantity_tonnes) : NaN;
  const when = deal?.delivered_at ? new Date(deal.delivered_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null;
  const rate = () => {
    onClose();
    requestAnimationFrame(() => {
      const form = document.getElementById("rating-form");
      form?.scrollIntoView({ behavior: "smooth", block: "start" });
      form?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    });
  };
  return (
    <SuccessCelebration
      variant="delivered"
      title="Delivered!"
      lines={[
        Number.isFinite(qty) && qty > 0 ? `${qty.toLocaleString("en-IN")} t of ${detail.material_name} reused instead of wasted` : null,
        `${detail.buyer.name} ← ${detail.supplier.name}`,
        deal ? `Deal #${deal.id}${when ? ` · ${when}` : ""}` : null,
      ]}
      actions={[...(rated ? [] : [{ label: `Rate ${other.name}`, onClick: rate, primary: true }]), { label: "Close", onClick: onClose, primary: rated }]}
      onClose={onClose}
    />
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
  const [celebration, closeCelebration] = useCelebration(detail);

  if (error && !detail) return <ErrorMessage message={error} onRetry={load} />;
  if (!detail) return <Loading label="Opening deal room…" />;

  const other = detail.my_side === "buyer" ? detail.supplier : detail.buyer;
  return (
    <>
      <PageHeader
        back={{ href: `${homeFor(detail.my_side)}?tab=enquiries`, label: "Back to enquiries" }}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {detail.material_name} with {other.name} {detail.is_hazardous && <HazardBadge />}
          </span>
        }
        subtitle={`Enquiry #${detail.id}`}
      />
      <Card>
        <StatusBar status={detail.status} />
      </Card>
      <p className="mt-3 text-sm text-slate-600">Potential match — companies must verify technical suitability.</p>
      {error && (
        <div className="mt-3">
          <ErrorMessage message={error} onRetry={load} />
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[17rem_minmax(0,1fr)_22rem]">
        <aside className="space-y-4" aria-label="Enquiry details">
          <Card as="section" className="space-y-3">
            <h2 className="font-semibold text-slate-900">Enquiry</h2>
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-slate-500">Listing</dt>
                <dd className="text-slate-900">“{detail.listing_title}”</dd>
              </div>
              <div>
                <dt className="text-slate-500">Quantity needed</dt>
                <dd className="text-slate-900">
                  {detail.requirement_quantity_tonnes_per_month
                    ? `${Number(detail.requirement_quantity_tonnes_per_month).toLocaleString("en-IN")} t/month`
                    : "Not provided"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Delivered to</dt>
                <dd className="text-slate-900">{detail.delivered_to ?? "Not provided"}</dd>
              </div>
            </dl>
          </Card>
          <Card as="section" className="space-y-3">
            <h2 className="font-semibold text-slate-900">Companies</h2>
            <CompanyLine role="Buyer" company={detail.buyer} emails={detail.contacts?.buyer_emails ?? null} />
            <CompanyLine role="Supplier" company={detail.supplier} emails={detail.contacts?.supplier_emails ?? null} />
            {detail.contacts && (
              <PhoneLine phone={detail.my_side === "buyer" ? detail.contacts.supplier_phone : detail.contacts.buyer_phone} />
            )}
            {!detail.contacts && <p className="text-xs text-slate-500">Contact details are shared with both companies once a quote is accepted.</p>}
            <WhatsAppPanel detail={detail} onPhoneSaved={load} />
          </Card>
        </aside>
        <div className="min-w-0">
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
        </div>
        <div className="space-y-4 lg:col-span-2 xl:col-span-1" aria-label="Documents and quote">
          <SharedDocs enquiryId={detail.id} messages={chat.messages} />
          <QuotePanel detail={detail} onChange={setDetail} />
          <DealPanel detail={detail} onChange={setDetail} />
          <MeetingsPanel detail={detail} onChange={setDetail} onCall={setCallUrl} />
        </div>
      </div>
      {callUrl && <CallModal url={callUrl} enquiryId={detail.id} onClose={() => setCallUrl(null)} />}
      {celebration === "delivered" && <DeliveredCelebration detail={detail} onClose={closeCelebration} />}
      {celebration === "terms_agreed" && (
        <SuccessCelebration variant="terms" title="Terms agreed by both companies" lines={[]} actions={[{ label: "Close", onClick: closeCelebration }]} onClose={closeCelebration} />
      )}
    </>
  );
}

export default function DealRoomPage() {
  const { enquiryId } = useParams<{ enquiryId: string }>();
  const { me } = useAuth();
  if (!me) return null; // the layout's guard redirects to login
  return <DealRoom enquiryId={Number(enquiryId)} myUserId={me.user.id} />;
}
