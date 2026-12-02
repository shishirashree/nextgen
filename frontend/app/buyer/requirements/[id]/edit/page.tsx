"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { RequirementForm } from "@/components/requirement-form";
import { ErrorMessage, Loading } from "@/components/states";
import { api } from "@/lib/api";
import type { BuyerRequirement, Facility } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function EditRequirementPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const requirement = useApi<BuyerRequirement>(`/requirements/${id}`);
  const facilities = useApi<Facility[]>("/facilities");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (requirement.loading || facilities.loading) return <Loading label="Loading requirement…" />;
  const loadError = requirement.error ?? facilities.error;
  if (loadError || !requirement.data || !facilities.data) {
    return (
      <div className="mx-auto max-w-4xl">
        <Link href="/buyer?tab=requirements" className="text-sm font-medium text-brand-700 hover:underline">
          ← Back to My Requirements
        </Link>
        <div className="mt-4">
          <ErrorMessage message={loadError ?? "Could not load this requirement."} onRetry={() => { requirement.reload(); facilities.reload(); }} />
        </div>
      </div>
    );
  }
  const r = requirement.data;

  const remove = async () => {
    if (!window.confirm("Delete this requirement? This cannot be undone.")) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api(`/requirements/${r.id}`, { method: "DELETE" });
      router.push("/buyer?tab=requirements");
    } catch (e) {
      setDeleteError((e as Error).message);
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <Link href={`/buyer/requirements/${r.id}/matches`} className="text-sm font-medium text-brand-700 hover:underline">
        ← Back to matches
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">Edit requirement</h1>
      <div className="mt-6">
        <RequirementForm facilities={facilities.data} requirement={r} onSaved={(saved) => router.push(`/buyer/requirements/${saved.id}/matches`)} />
      </div>
      <div className="mt-10 border-t border-slate-200 pt-6">
        <button onClick={remove} disabled={deleting} className="text-sm font-medium text-hazard-700 underline disabled:opacity-60">
          {deleting ? "Deleting…" : "Delete requirement"}
        </button>
        <p className="mt-1 text-xs text-slate-500">Requirements with enquiries can only be closed, not deleted.</p>
        {deleteError && (
          <p className="mt-2 text-sm text-hazard-700" role="alert">
            {deleteError}
          </p>
        )}
      </div>
    </div>
  );
}
