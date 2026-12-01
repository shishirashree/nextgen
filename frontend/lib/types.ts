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
}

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
