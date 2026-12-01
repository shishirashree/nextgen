export const NOT_PROVIDED = "Not provided";

export function tonnesPerMonth(v: string | null): string {
  if (v === null) return NOT_PROVIDED;
  return `${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 3 })} t/month`;
}

export function rupeesPerTonne(v: string | null): string {
  if (v === null) return NOT_PROVIDED;
  return `₹${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 })} / tonne`;
}

/** "" → null; otherwise the trimmed text, which the backend parses as a decimal. */
export function decimalOrNull(s: string): string | null {
  return s.trim() === "" ? null : s.trim();
}

/** Plain-English check for an optional non-negative amount. Returns an error message or null. */
export function checkAmount(label: string, s: string): string | null {
  if (s.trim() === "") return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? null : `${label} must be a number of 0 or more.`;
}

const PROPERTY_LABELS: Record<string, string> = {
  moisture_pct: "Moisture (%)",
  ph: "pH",
  particle_size: "Particle size",
  density: "Density",
  calorific_value: "Calorific value",
  physical_form: "Physical form",
  hazard_classification: "Hazard classification",
};

export const STANDARD_PROPERTIES = ["moisture_pct", "ph", "particle_size", "density", "calorific_value"];

export function propertyLabel(name: string): string {
  if (PROPERTY_LABELS[name]) return PROPERTY_LABELS[name];
  const pct = /_pct$/i.test(name);
  const base = name.replace(/_pct$/i, "").replace(/_/g, " ");
  return pct ? `${base} (%)` : base;
}

/** Text typed in a property box: blank → null, a plain number → number, anything else stays text. */
export function propertyValue(s: string): string | number | null {
  const t = s.trim();
  if (t === "") return null;
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : t;
}

const MONTHLY_TONNES = /^(t|ton|tons|tonne|tonnes|mt|metric tonnes?)\s*(\/|per)\s*(month|mo|mon)$/i;

/** The stated quantity, but only when the document itself says tonnes per month. No unit conversion (code.md §4). */
export function statedMonthlyTonnes(quantity: number | null, unit: string | null): string {
  return quantity !== null && unit && MONTHLY_TONNES.test(unit.trim()) ? String(quantity) : "";
}

/** "SiO2 %" → "SiO2_pct"-style key: letters, digits and _ only, starting with a letter. */
export function specKey(name: string): string {
  return name.trim().replace(/%/g, "pct").replace(/[^A-Za-z0-9]+/g, "_").replace(/^[^A-Za-z]+|_+$/g, "");
}

export function rangeText(r: { min: number | null; max: number | null }): string {
  if (r.min !== null && r.max !== null) return `${r.min} – ${r.max}`;
  return r.min !== null ? `≥ ${r.min}` : `≤ ${r.max}`;
}

export function km(v: string): string {
  return `${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 1 })} km`;
}

export function rupees(v: string): string {
  return `₹${Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

/** Travel time from OSRM; null when routing was unavailable (never guessed). */
export function hours(v: string | null): string {
  if (v === null) return "Not available";
  const total = Math.round(Number(v) * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h === 0 ? `${m} min` : `${h} h ${m} min`;
}

export function trustText(score: number | null): string {
  return score === null ? "No ratings yet" : `${score.toFixed(1)} / 5`;
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

export function dateOnly(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** [10, 11, 12] → "Oct, Nov, Dec"; null → "Not provided". */
export function monthList(months: number[] | null): string {
  if (!months || months.length === 0) return NOT_PROVIDED;
  return months.length === 12 ? "All year" : months.map((m) => MONTHS[m - 1]).join(", ");
}
