const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export type CityKey = "lokoja" | "makurdi";
export type OverlayLayer = "flood_prob" | "freq_7yr" | "hand";

export interface HealthResponse {
  status: string;
  model_version: string;
  lokoja_cv_roc_auc: number;
  lokoja_cv_pr_auc: number;
  makurdi_zero_shot_roc_auc: number;
  optimal_threshold: number;
  loaded_cities: CityKey[];
}

export interface CityConfig {
  bounds: { west: number; south: number; east: number; north: number };
  leaflet_bounds: [[number, number], [number, number]];
  center: [number, number];
  zero_shot: boolean;
  has_7yr_recurrence: boolean;
  stats: {
    name: string;
    roc_auc: number;
    pr_auc: number;
    median_riverbed_m: number;
    flooded_2022_km2: number | null;
    exposed_buildings_total: number | null;
  };
}

export interface ScoreResponse {
  city: string;
  lon: number;
  lat: number;
  elevation_m: number;
  hand_m: number;
  flood_probability: number | null;
  risk_level: "HIGH" | "MODERATE" | "LOW" | "UNKNOWN";
  recurrence_7yr_pct: number | null;
  model_version: string;
  zero_shot_transfer: boolean;
  on_river_channel: boolean;  
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/api/v1/health`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to fetch API health");
  return res.json();
}

export async function fetchCities(): Promise<Record<CityKey, CityConfig>> {
  const res = await fetch(`${API_BASE}/api/v1/cities`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to fetch cities");
  return res.json();
}

export async function scorePoint(
  city: CityKey,
  lon: number,
  lat: number
): Promise<ScoreResponse> {
  const res = await fetch(`${API_BASE}/api/v1/score`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ city, lon, lat }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Point out of bounds" }));
    throw new Error(err.detail || "Scoring failed");
  }
  return res.json();
}

export function getOverlayUrl(
  city: CityKey,
  layer: OverlayLayer,
  minProb = 0.15
): string {
  return `${API_BASE}/api/v1/layers/${city}/overlay.png?layer=${layer}&min_prob=${minProb}`;
}

export async function fetchExposedBuildings(floodedOnly = false) {
  try {
    const res = await fetch(
      `${API_BASE}/api/v1/layers/lokoja/buildings?flooded_2022_only=${floodedOnly}&limit=800`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.warn("Could not fetch exposed buildings:", err);
    return null;
  }
}