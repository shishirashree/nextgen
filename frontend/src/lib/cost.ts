import type { EstimateSnapshot, RouteResult } from "./types";

/**
 * Delivered-cost engine.
 *   Freight cost / t   = road distance (km) × freight rate (₹/t/km)
 *   Delivered cost / t = material price + freight cost / t
 *   Total estimate     = delivered cost / t × required quantity
 * Road distance must come from OSRM. If routing is unavailable we return nulls — never a
 * straight-line substitute.
 */
export interface CostBreakdown {
  available: boolean;
  material_price: number;
  road_distance_km: number | null;
  duration_min: number | null;
  freight_cost_per_tonne: number | null;
  delivered_cost_per_tonne: number | null;
  total_estimated_cost: number | null;
  reason?: string;
}

export function computeCost(
  materialPrice: number,
  route: RouteResult | undefined,
  freightRate: number,
  quantity: number,
): CostBreakdown {
  if (!route || route.status !== "ok" || route.distance_km == null) {
    return {
      available: false,
      material_price: materialPrice,
      road_distance_km: null,
      duration_min: null,
      freight_cost_per_tonne: null,
      delivered_cost_per_tonne: null,
      total_estimated_cost: null,
      reason: route?.reason ?? (route ? "Route unavailable" : "Route not yet calculated"),
    };
  }
  const freight = route.distance_km * freightRate;
  const delivered = materialPrice + freight;
  return {
    available: true,
    material_price: materialPrice,
    road_distance_km: route.distance_km,
    duration_min: route.duration_min ?? null,
    freight_cost_per_tonne: freight,
    delivered_cost_per_tonne: delivered,
    total_estimated_cost: delivered * quantity,
  };
}

export function toSnapshot(c: CostBreakdown, freightRate: number, supplier?: string): EstimateSnapshot {
  return {
    road_distance_km: c.road_distance_km,
    duration_min: c.duration_min,
    freight_rate: freightRate,
    freight_cost_per_tonne: c.freight_cost_per_tonne,
    delivered_cost_per_tonne: c.delivered_cost_per_tonne,
    total_estimated_cost: c.total_estimated_cost,
    material_price: c.material_price,
    computed_at: new Date().toISOString(),
    note: "Estimate using OSRM road distance and a demonstration freight assumption — not a logistics quotation.",
    supplier,
  };
}

export const FREIGHT_DISCLAIMER =
  "Freight rate is a demonstration assumption. Estimated freight is not a logistics quotation.";
