"use client";

import { useParams } from "next/navigation";
import { RoleGate } from "@/components/app-shell";
import { ListingForm } from "@/components/listing/listing-form";
import { PageHeader } from "@/components/ui/page-header";
import { ErrorState, PageSkeleton } from "@/components/ui/states";
import { useApi } from "@/lib/hooks";
import type { Listing } from "@/lib/types";

export default function EditListingPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload } = useApi<Listing>(`/listings/${id}`);
  return (
    <RoleGate roles={["supplier"]}>
      <PageHeader eyebrow="Supplier portal" title="Edit listing" />
      {loading ? <PageSkeleton /> : error ? <ErrorState message={error} onRetry={reload} /> : data && <ListingForm initial={data} />}
    </RoleGate>
  );
}
