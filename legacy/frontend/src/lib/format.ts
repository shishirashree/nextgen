import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const inr0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const num0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const num1 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

export const inr = (n: number | null | undefined) => (n == null ? "—" : inr0.format(n));
export const tonnes = (n: number | null | undefined) => (n == null ? "—" : `${num0.format(n)} t`);
export const km = (n: number | null | undefined) => (n == null ? "—" : `${num1.format(n)} km`);
export const num = (n: number | null | undefined) => (n == null ? "—" : num0.format(n));

export function duration(min: number | null | undefined) {
  if (min == null) return "—";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

export function shortInr(n: number) {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return inr(n);
}

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export const REVIEW_LABEL: Record<string, string> = {
  review_pending: "Technical review pending",
  information_complete: "Information complete",
  more_information_required: "More information required",
  lab_verification_recommended: "Laboratory verification recommended",
};
