export type Role = "supplier" | "buyer" | "reviewer";

export interface User {
  id: number;
  email: string;
  full_name: string;
  organization: string;
  role: Role;
  phone: string | null;
  matching_weights: Weights;
  is_demo: boolean;
}

export type WeightKey = "category" | "quantity" | "specification" | "price" | "location";
export type Weights = Record<WeightKey, number>;

export interface Facility {
  id: number;
  name: string;
  industry_type: string;
  facility_kind: string;
  city: string;
  address: string | null;
  latitude: number;
  longitude: number;
  coordinates_note: string | null;
  is_demo: boolean;
}

export interface SpecValue {
  label: string;
  value: number | string;
  unit: string | null;
}

export interface Normalized {
  material_name: string;
  category_slug: string;
  material_group: string;
  source_process: string | null;
  physical_form: string | null;
  extracted_specs: { key: string; value: string; unit: string | null; quote: string }[];
  confidence: "low" | "medium" | "high";
  notes: string;
  method: "llm" | "rules";
  engine: string;
}

export type ReviewStatus =
  | "review_pending"
  | "information_complete"
  | "more_information_required"
  | "lab_verification_recommended";

export interface Listing {
  id: number;
  name: string;
  category: { slug: string; name: string; family: string };
  source_industry: string;
  quantity_tonnes: number;
  price_per_tonne: number;
  description: string | null;
  physical_state: string | null;
  specifications: Record<string, SpecValue>;
  status: string;
  review_status: ReviewStatus;
  ai_normalized: Normalized | null;
  facility: Facility;
  supplier: { id: number; organization: string };
  documents: { id: string; name: string; size?: number }[];
  missing_fields: string[];
  is_demo: boolean;
  straight_line_km?: number;
  created_at: string;
  updated_at: string;
  contact?: { name: string | null; email: string | null; phone: string | null };
  reviews?: {
    id: number;
    status: ReviewStatus;
    notes: string | null;
    missing_fields: string[];
    reviewer: string;
    created_at: string;
  }[];
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  family: string;
  description: string | null;
}

export interface MatchSummary {
  evaluated: number;
  matched: number;
  excluded: { listing_id: number; listing_name: string; facility_name: string; reason: string }[];
  weights: Weights;
  run_at?: string;
}

export interface Requirement {
  id: number;
  material_text: string;
  category: { slug: string; name: string } | null;
  quantity_tonnes: number;
  max_price_per_tonne: number | null;
  location_name: string;
  latitude: number;
  longitude: number;
  radius_km: number;
  application: string | null;
  required_specs: Record<string, number>;
  additional_requirements: string | null;
  include_related: boolean;
  allow_partial: boolean;
  status: string;
  ai_normalized: Normalized | null;
  match_summary: MatchSummary | null;
  match_count: number;
  is_demo: boolean;
  created_at: string;
}

export type MatchLabel = "Potential Match" | "Requires Technical Verification" | "Insufficient Information";

export interface Match {
  id: number;
  score: number;
  label: MatchLabel;
  reasons: string[];
  missing_info: string[];
  breakdown: Record<WeightKey, { value: number; weight: number; points: number }>;
  straight_line_km: number;
  listing: Listing;
}

export interface RouteResult {
  id: number | string;
  status: "ok" | "unavailable";
  distance_km?: number;
  duration_min?: number;
  geometry?: { type: "LineString"; coordinates: [number, number][] } | null;
  reason?: string;
  source?: string;
}

export type RequestStatus = "pending" | "accepted" | "rejected" | "completed";

export interface ConnectionRequest {
  id: number;
  status: RequestStatus;
  quantity_tonnes: number;
  application: string | null;
  message: string | null;
  supplier_response: string | null;
  estimate_snapshot: EstimateSnapshot | null;
  requirement_id: number | null;
  listing: { id: number; name: string; price_per_tonne: number; facility: string; city: string };
  buyer: { organization: string; name: string; email: string };
  supplier: { organization: string; name: string };
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface EstimateSnapshot {
  road_distance_km: number | null;
  duration_min: number | null;
  freight_rate: number;
  freight_cost_per_tonne: number | null;
  delivered_cost_per_tonne: number | null;
  total_estimated_cost: number | null;
  material_price: number;
  computed_at: string;
  note: string;
  supplier?: string;
}

export interface Place {
  name: string;
  lat: number;
  lng: number;
}

export interface Meta {
  normalizer: "llm" | "rules";
  normalizer_label: string;
  routing: { provider: string; base_url: string };
  default_freight_rate: number;
  default_weights: Weights;
  places: Place[];
}
