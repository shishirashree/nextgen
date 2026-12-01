"use client";

import { ArrowLeft, Map, Pencil } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ListingDetail } from "@/components/listing/listing-detail";
import { Button } from "@/components/ui/button";
import { ErrorState, PageSkeleton } from "@/components/ui/states";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/hooks";
import type { Listing } from "@/lib/types";

export default function ListingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { data, error, loading, reload, setData } = useApi<Listing>(`/listings/${id}`);
  if (loading) return <PageSkeleton />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;
  const own = user?.role === "supplier" && data.supplier.id === user.id;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={() => router.back()}><ArrowLeft /> Back</Button>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm"><Link href={`/app/map?q=${encodeURIComponent(data.category.name)}`}><Map /> On map</Link></Button>
          {own && <Button asChild size="sm"><Link href={`/app/listings/${data.id}/edit`}><Pencil /> Edit</Link></Button>}
          {user?.role === "reviewer" && <Button asChild size="sm"><Link href={`/app/review/${data.id}`}>Review</Link></Button>}
        </div>
      </div>
      <ListingDetail l={data} onChange={setData} canRenormalize={own} />
    </>
  );
}
