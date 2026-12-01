"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FacilitySelect, QuantityPriceFields } from "@/components/listing-form";
import { ReviewForm, type ReviewAction } from "@/components/review-form";
import { api } from "@/lib/api";
import { checkAmount, decimalOrNull } from "@/lib/format";
import type { Extraction, ExtractionFields, Facility, ListingInput, SupplierListing } from "@/lib/types";

const MONTHLY_TONNES = /^(t|ton|tons|tonne|tonnes|mt|metric tonnes?)\s*(\/|per)\s*(month|mo|mon)$/i;

/** Prefill only when the document itself states tonnes per month. No unit conversion (code.md §4). */
function monthlyTonnes(f: ExtractionFields): string {
  return f.quantity !== null && f.unit && MONTHLY_TONNES.test(f.unit.trim()) ? String(f.quantity) : "";
}

/**
 * Review the AI suggestion and publish it as a listing in one step:
 * "Publish listing" confirms the review, then creates an active listing linked to the document.
 */
export function ListingFromDocument({ extraction, facilities }: { extraction: Extraction; facilities: Facility[] }) {
  const router = useRouter();
  const f = extraction.fields;
  const [facilityId, setFacilityId] = useState(String(facilities[0]?.id ?? ""));
  const [quantity, setQuantity] = useState(monthlyTonnes(f));
  const [price, setPrice] = useState("");
  const statedOther = f.quantity !== null && !monthlyTonnes(f);

  const validate = (fields: ExtractionFields): string | null => {
    if (!fields.material_name || fields.material_name.length < 2) return "Enter the material name (Material section).";
    if (!fields.category || fields.category.length < 2) return "Enter the material category, for example “Fly ash” or “Slag” (Material section).";
    if (fields.is_hazardous === null) return "Say whether the material is hazardous (Hazards section).";
    if (!facilityId) return "Choose the facility that produces this material.";
    return checkAmount("Quantity", quantity) ?? checkAmount("Price", price);
  };

  const publish = async (saved: Extraction, action: ReviewAction) => {
    const v = saved.fields;
    const body: ListingInput = {
      facility_id: Number(facilityId),
      material_name: v.material_name ?? "",
      category: v.category ?? "",
      title: null,
      quantity_tonnes_per_month: decimalOrNull(quantity),
      price_per_tonne: decimalOrNull(price),
      composition: v.composition,
      composition_notes: null,
      properties: { ...v.properties, physical_form: v.physical_form, hazard_classification: v.hazard_classification },
      is_hazardous: v.is_hazardous === true,
      status: action === "primary" ? "active" : "draft",
      extraction_id: saved.id,
    };
    const listing = await api<SupplierListing>("/listings", { method: "POST", body });
    router.push(`/supplier?tab=listings&saved=${listing.id}`);
  };

  return (
    <ReviewForm
      extraction={extraction}
      validate={validate}
      actions={{ primary: "Publish listing", secondary: "Save as draft" }}
      onConfirmed={publish}
      extra={
        <section>
          <h2 className="text-base font-semibold text-gray-900">Listing details</h2>
          <p className="mt-1 text-sm text-gray-600">Not usually in an SDS, so add them here. Buyers see “Not provided” for anything left blank.</p>
          <div className="mt-3 grid gap-4 md:grid-cols-3">
            <FacilitySelect facilities={facilities} value={facilityId} onChange={setFacilityId} />
            <QuantityPriceFields
              quantity={quantity}
              price={price}
              onQuantity={setQuantity}
              onPrice={setPrice}
              quantityHint={statedOther ? `The document states ${f.quantity} ${f.unit ?? ""}. Enter tonnes per month yourself.` : undefined}
            />
          </div>
        </section>
      }
    />
  );
}
