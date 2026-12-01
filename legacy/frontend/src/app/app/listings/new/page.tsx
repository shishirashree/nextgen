"use client";

import { RoleGate } from "@/components/app-shell";
import { ListingForm } from "@/components/listing/listing-form";
import { PageHeader } from "@/components/ui/page-header";

export default function NewListingPage() {
  return (
    <RoleGate roles={["supplier"]}>
      <PageHeader eyebrow="Supplier portal" title="List a by-product" description="Only the material name, category, source, quantity, price and location are required. Add specifications you actually have." />
      <ListingForm />
    </RoleGate>
  );
}
