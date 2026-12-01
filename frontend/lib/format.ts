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
  return PROPERTY_LABELS[name] ?? name.replace(/_/g, " ");
}

/** Text typed in a property box: blank → null, a plain number → number, anything else stays text. */
export function propertyValue(s: string): string | number | null {
  const t = s.trim();
  if (t === "") return null;
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : t;
}
