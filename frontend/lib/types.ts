export type Role = "supplier" | "buyer" | "admin";

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface User {
  id: number;
  email: string;
  role: Role;
  company_id: number | null;
  created_at: string;
}

export interface Company {
  id: number;
  name: string;
  industry: string | null;
  city: string | null;
  spcb_authorised: boolean;
  claimed: boolean;
  trust_score: number | null;
  producer_scale: ProducerScale;
}

/** "micro_rural" = small producer / farmer group. */
export type ProducerScale = "enterprise" | "sme" | "micro_rural";

export interface Facility {
  id: number;
  company_id: number;
  name: string;
  address: string | null;
  city: string | null;
  location: GeoPoint | null;
}

export interface Me {
  user: User;
  company: Company | null;
  facility: Facility | null;
}

export interface SupplierOverview {
  company: Company;
  facility: Facility | null;
  listings: number;
  enquiries: number;
  deals: number;
}

export interface BuyerOverview {
  company: Company;
  facility: Facility | null;
  requirements: number;
  enquiries: number;
  deals: number;
}

export interface SignupInput {
  email: string;
  password: string;
  role: "supplier" | "buyer";
  company_name: string;
  industry?: string;
  city: string;
  facility_address: string;
  location: GeoPoint;
  producer_scale?: ProducerScale;
  phone?: string;
}

export type SourceType = "BRSR" | "SDS" | "EC_REPORT" | "KSPCB" | "COMPANY";

export interface DataSource {
  id: number;
  source_type: SourceType;
  source_url: string;
  source_year: number | null;
  notes: string | null;
}

export interface PublicListing {
  id: number;
  facility_id: number;
  title: string;
  material_name: string;
  material_category: string;
  quantity_tonnes_per_month: string | null;
  composition: { notes?: string } | null;
  is_hazardous: boolean;
  status: "unclaimed_public" | "draft" | "active" | "closed";
  source: DataSource | null;
}

export interface PublicProfile {
  company: Company;
  facilities: Facility[];
  listings: PublicListing[];
}

export type DocType = "SDS" | "TEST_REPORT" | "SPEC_SHEET" | "REQUIREMENT_SPEC" | "OTHER";
export type PropertyValue = string | number | boolean | null;

export interface Component {
  component: string;
  cas_no: string | null;
  percent_min: number | null;
  percent_max: number | null;
}

export interface ExtractionFields {
  doc_type: DocType | null;
  material_name: string | null;
  category: string | null;
  physical_form: string | null;
  composition: Component[];
  properties: Record<string, PropertyValue>;
  hazard_classification: string | null;
  is_hazardous: boolean | null;
  quantity: number | null;
  unit: string | null;
  location_text: string | null;
}

export interface Extraction {
  id: number;
  original_filename: string;
  doc_type: string;
  fields: ExtractionFields;
  source_snippets: Record<string, string | null>;
  reviewed: boolean;
  created_at: string;
  notes: string[];
}

export type ListingStatus = "unclaimed_public" | "draft" | "active" | "closed";
export type SupplierStatus = Exclude<ListingStatus, "unclaimed_public">;

/** Body for POST /listings and PUT /listings/{id}. Decimal amounts are sent as strings. */
export interface ListingInput {
  facility_id: number;
  material_name: string;
  category: string;
  title: string | null;
  quantity_tonnes_per_month: string | null;
  price_per_tonne: string | null;
  composition: Component[];
  composition_notes: string | null;
  properties: Record<string, PropertyValue>;
  is_hazardous: boolean;
  allow_cluster_pooling: boolean;
  status: SupplierStatus;
  extraction_id?: number | null;
}

export interface SupplierListing {
  id: number;
  facility_id: number;
  facility_name: string;
  title: string;
  material_name: string;
  material_category: string;
  quantity_tonnes_per_month: string | null;
  price_per_tonne: string | null;
  composition: Component[];
  composition_notes: string | null;
  properties: Record<string, PropertyValue>;
  is_hazardous: boolean;
  allow_cluster_pooling: boolean;
  available_months: number[] | null;
  status: ListingStatus;
  has_document: boolean;
  has_photo: boolean;
  no_lab_report: boolean;
  extraction_id: number | null;
  source: DataSource | null;
  created_at: string;
}

export interface SpecRange {
  min: number | null;
  max: number | null;
}

export type RequirementStatus = "open" | "closed";

/** Body for POST /requirements and PUT /requirements/{id}. Decimal amounts are sent as strings. */
export interface RequirementInput {
  facility_id: number;
  material_name: string | null;
  category: string;
  quantity_tonnes_per_month: string;
  max_price_per_tonne: string | null;
  max_distance_km: string;
  spec: Record<string, Partial<SpecRange>>;
  status?: RequirementStatus;
  extraction_id?: number | null;
}

export interface BuyerRequirement {
  id: number;
  facility_id: number;
  facility_name: string;
  material_id: number | null;
  material_name: string | null;
  category: string;
  quantity_tonnes_per_month: string;
  max_price_per_tonne: string | null;
  max_distance_km: string;
  spec: Record<string, SpecRange>;
  status: RequirementStatus;
  extraction_id: number | null;
  created_at: string;
}

/* --- Matches (P8–P10) --- */
export type ReasonKind = "good" | "verify" | "warning";
export type MatchSort = "score" | "delivered_cost";

export interface MatchReason {
  kind: ReasonKind;
  text: string;
}

export interface Match {
  listing_id: number;
  title: string;
  material_name: string;
  material_category: string;
  listing_status: ListingStatus;
  company_id: number;
  company_name: string;
  company_claimed: boolean;
  city: string | null;
  location: GeoPoint;
  is_hazardous: boolean;
  quantity_tonnes_per_month: string | null;
  trust_score: number | null;
  score: number;
  breakdown: { material: number; quantity: number; spec: number; distance: number; trust: number };
  spec_fit: { met: number; unknown: number; total: number };
  reasons: MatchReason[];
  straight_line_km: string;
  route: { road_km: string; duration_hours: string | null; estimated: boolean };
  cost: {
    price_per_tonne: string | null;
    freight_per_tonne: string;
    delivered_per_tonne: string | null;
    monthly_cost: string | null;
    /** Only when the buyer entered their current price and the supplier gave one. Negative = costs more. */
    saving: { per_tonne: string; per_month: string } | null;
  };
  source: DataSource | null;
  quote_requested: boolean;
  enquiry_id: number | null;
  allow_cluster_pooling: boolean;
  no_lab_report: boolean;
}

export interface MatchesResult {
  requirement_id: number;
  buyer_location: GeoPoint;
  sort: MatchSort;
  freight_rate_per_tonne_km: string;
  current_price_per_tonne: string | null;
  matches: Match[];
  excluded_count: number;
  excluded: { listing_id: number; company_name: string; material_name: string; reason: string }[];
}

// --- Deal room (P11–P13) -------------------------------------------------------

export type Side = "buyer" | "supplier";
export type EnquiryStatus = "enquiry" | "quote" | "sample_test" | "terms_agreed" | "delivered" | "cancelled";
export type FreightBy = "buyer" | "supplier";
export type QuoteStatus = "sent" | "accepted" | "rejected";
export type DealStatus = "draft" | "agreed" | "completed" | "cancelled";

export interface PartyCompany {
  id: number;
  name: string;
  city: string | null;
  spcb_authorised: boolean;
  trust_score: number | null;
}

export interface ChatMessage {
  id: number;
  enquiry_id: number;
  sender_user_id: number;
  sender_side: Side | null;
  body: string;
  is_system: boolean;
  attachment_name: string | null;
  created_at: string;
}

export interface QuoteInput {
  price_per_tonne: string;
  quantity_tonnes: string;
  freight_by: FreightBy;
  valid_until: string;
}

export interface Quote extends QuoteInput {
  id: number;
  status: QuoteStatus;
  created_at: string;
}

export interface Meeting {
  id: number;
  scheduled_at: string;
  duration_minutes: number;
  room_name: string;
  url: string;
}

export interface DealTerms {
  quantity_tonnes: string;
  price_per_tonne: string;
  freight_by: FreightBy;
  delivery_schedule: string;
  payment_terms: string;
}

export interface Deal {
  id: number;
  enquiry_id: number;
  status: DealStatus;
  material_name: string;
  terms: DealTerms;
  deal_value: string;
  platform_fee: string;
  platform_fee_percent: string;
  buyer_accepted: boolean;
  supplier_accepted: boolean;
  created_at: string;
  agreed_at: string | null;
  delivered_at: string | null;
}

export interface RatingInput {
  quality: number;
  timeliness: number;
  communication: number;
  comment: string | null;
}

export interface Rating extends RatingInput {
  id: number;
  from_side: Side;
  created_at: string;
}

export interface EnquiryDetail {
  id: number;
  status: EnquiryStatus;
  created_at: string;
  my_side: Side;
  my_company_phone: string | null;
  listing_id: number;
  listing_title: string;
  material_name: string;
  is_hazardous: boolean;
  requirement_id: number | null;
  requirement_quantity_tonnes_per_month: string | null;
  delivered_to: string | null;
  buyer: PartyCompany;
  supplier: PartyCompany;
  /** Only after a quote is accepted. */
  contacts: {
    buyer_emails: string[];
    supplier_emails: string[];
    buyer_phone: string | null;
    supplier_phone: string | null;
    whatsapp_url: string;
  } | null;
  quotes: Quote[];
  meetings: Meeting[];
  deal: Deal | null;
  ratings: Rating[];
  /** Start of every call link for this deal (the chat matches "Join call" on it). */
  call_prefix: string;
}

export interface EnquirySummary {
  id: number;
  status: EnquiryStatus;
  other_company: string;
  material_name: string;
  created_at: string;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
}

export interface DealSummaryItem {
  id: number;
  enquiry_id: number;
  status: DealStatus;
  enquiry_status: EnquiryStatus;
  other_company: string;
  material_name: string;
  deal_value: string;
  platform_fee: string;
  created_at: string;
}

export interface CallInfo {
  room_name: string;
  url: string;
}

// --- Supplier extras (P14) -------------------------------------------------------

export interface NearbyBuyer {
  requirement_id: number;
  company_id: number;
  company_name: string;
  city: string | null;
  location: GeoPoint;
  material_wanted: string | null;
  category: string;
  quantity_tonnes_per_month: string;
  max_price_per_tonne: string | null;
  max_distance_km: string;
  spcb_authorised: boolean;
  trust_score: number | null;
  listing_id: number;
  listing_title: string;
  score: number;
  breakdown: Match["breakdown"];
  spec_fit: Match["spec_fit"];
  reasons: MatchReason[];
  straight_line_km: string;
  enquiry_id: number | null;
  disposal_avoided: { tonnes_per_month: string; per_month: string } | null;
}

export interface NearbyBuyersResult {
  radius_km: number;
  facilities: { id: number; name: string; location: GeoPoint }[];
  active_listings: number;
  disposal_cost_per_tonne: string | null;
  buyers: NearbyBuyer[];
}

export interface AlertItem {
  id: number;
  seen: boolean;
  created_at: string;
  title: string;
  detail: string;
  link: string;
}

export interface AlertsResult {
  unseen: number;
  alerts: AlertItem[];
}

export interface CompanyProfile {
  company: Company;
  facilities: { id: number; name: string; city: string | null; address: string | null }[];
  listings: {
    id: number;
    title: string;
    material_name: string;
    material_category: string;
    quantity_tonnes_per_month: string | null;
    price_per_tonne: string | null;
    composition_notes: string | null;
    is_hazardous: boolean;
    status: ListingStatus;
    source: DataSource | null;
  }[];
  sources: DataSource[];
  open_requirements: number;
  rating_summary: { count: number; quality: number | null; timeliness: number | null; communication: number | null };
  ratings: { quality: number; timeliness: number; communication: number; comment: string | null; created_at: string }[];
}

// --- AI Match Advisor (P16) ------------------------------------------------------

export interface OptionAdvice {
  option: number;
  listing_id: number;
  company_name: string;
  pros: string[];
  cons: string[];
  next_step: string | null;
}

export interface Advice {
  best_pick_listing_id: number | null;
  summary: string | null;
  per_option: OptionAdvice[];
  questions_to_ask_supplier: string[];
  dropped: number;
  generated_at: string;
}

export interface AdviceResult {
  requirement_id: number;
  advice: Advice | null;
  unavailable_reason: string | null;
}

// --- Help centre and SymbioGuide (P17) -------------------------------------------

export interface FaqItem {
  id: string;
  audience: "supplier" | "buyer" | "both";
  topic: string;
  question: string;
  answer: string;
  links: { label: string; href: string }[];
}

export type TicketCategory = "account" | "listing" | "deal" | "bug" | "other" | "callback";
export type TicketStatus = "open" | "resolved";

export interface Ticket {
  id: number;
  category: TicketCategory;
  subject: string;
  message: string;
  status: TicketStatus;
  created_at: string;
}

export interface AdminTicket extends Ticket {
  /** Null for a callback requested without logging in. */
  user_email: string | null;
  user_role: Role | null;
  company_name: string | null;
  contact_name: string | null;
  phone: string | null;
  preferred_language: string | null;
  preferred_time: string | null;
}

export interface CallbackInput {
  name: string;
  phone: string;
  preferred_language: "en" | "kn" | "hi";
  preferred_time: string;
  topic: string;
}

export type GuideLanguage = "en" | "kn" | "hi";

export interface GuideAction {
  label: string;
  href: string;
}

export interface GuideReply {
  reply: string;
  actions: GuideAction[];
  suggest_ticket: boolean;
  refused: boolean;
  remaining_this_hour: number;
}

// --- Circular economy (P18) ----------------------------------------------------

export interface NearbyCompany {
  company_id: number;
  name: string;
  city: string | null;
  claimed: boolean;
  straight_line_km: string;
}

export interface ReuseIdea {
  pathway_id: number;
  use_case: string;
  receiving_industry: string;
  reference_url: string;
  notes: string | null;
  explanation: string | null;
  companies: NearbyCompany[];
}

export interface ReuseIdeasResult {
  listing_id: number;
  material_category: string;
  radius_km: number;
  label: string;
  ideas: ReuseIdea[];
  explanation_unavailable: string | null;
}

export interface ResourceGroup {
  category: string;
  materials: string[];
  listings: number;
  unclaimed_public: number;
  total_tonnes_per_month: string;
  quantity_not_provided: number;
  avg_delivered_per_tonne: string | null;
  priced_listings: number;
  nearest_road_km: string;
  road_km_estimated: boolean;
}

export interface LocalResourcesResult {
  facility_id: number;
  facility_name: string;
  radius_km: number;
  freight_rate_per_tonne_km: string;
  groups: ResourceGroup[];
  listings_considered: number;
  capped: boolean;
}

export type FlowStage = "discussion" | "agreed" | "delivered";

export interface Flow {
  enquiry_id: number;
  status: EnquiryStatus;
  stage: FlowStage;
  material_name: string;
  supplier_name: string;
  buyer_name: string;
  supplier_location: GeoPoint;
  buyer_location: GeoPoint;
  tonnes: string | null;
  tonnes_basis: "deal" | "quote" | null;
}

export interface FlowsResult {
  flows: Flow[];
  totals: { discussion: string; agreed: string; delivered: string; without_quantity: number };
  hidden_without_location: number;
}

export interface CombinedPart {
  listing_id: number;
  company_id: number;
  company_name: string;
  material_name: string;
  score: number;
  location: GeoPoint;
  quantity_tonnes_per_month: string;
  tonnes_allocated: string;
  road_km: string;
  road_km_estimated: boolean;
  price_per_tonne: string | null;
  delivered_per_tonne: string | null;
  is_hazardous: boolean;
  no_lab_report: boolean;
  enquiry_id: number | null;
}

export interface CombinedResult {
  requirement_id: number;
  need_tonnes_per_month: string;
  buyer_location: GeoPoint;
  freight_rate_per_tonne_km: string;
  single_supplier_covers: boolean;
  combined: {
    parts: CombinedPart[];
    total_tonnes_per_month: string;
    weighted_delivered_per_tonne: string | null;
    warning: string;
  } | null;
  message: string | null;
  shared_truck: SharedTruck | null;
  shared_truck_unavailable: string | null;
}

export interface SharedTruck {
  truck_capacity_tonnes: string;
  pickup_order: number[];
  /** [lng, lat] points */
  route_geometry: [number, number][];
  shared_km_per_trip: string;
  shared_trips: number;
  shared_km_total: string;
  shared_duration_hours: string;
  separate_km_per_trip: string;
  separate_trips: number;
  separate_km_total: string;
  separate_km_estimated: boolean;
  freight_shared_per_tonne: string;
  freight_separate_per_tonne: string;
  saving_percent: string;
  label: string;
}

export interface GroupQuoteResult {
  group_id: string;
  enquiries: { id: number; listing_id: number; requirement_id: number | null; status: EnquiryStatus; group_id: string | null; created_at: string }[];
}

export type SimpleMaterial = "rice_husk" | "coconut_husk" | "coffee_husk" | "bagasse" | "areca_husk" | "other";

// --- Landing page -----------------------------------------------------------------

/** GET /stats — live platform totals (no login). */
export interface PublicStats {
  active_listings: number;
  open_requirements: number;
  companies_joined: number;
  public_profiles: number;
  tonnes_delivered: string;
}
