// In production the API address MUST come from NEXT_PUBLIC_API_URL (set it in Vercel).
// The localhost fallback is only used during `npm run dev`.
const RAW_API_URL = process.env.NEXT_PUBLIC_API_URL;
const IS_PROD = process.env.NODE_ENV === "production";

export const API_BASE = (RAW_API_URL ?? (IS_PROD ? "" : "http://127.0.0.1:8000")).replace(/\/+$/, "");
export const API_CONFIGURED = API_BASE.length > 0;

export type CityKey = "lokoja" | "makurdi";
export type OverlayLayer = "flood_prob" | "freq_7yr" | "hand";
export type RiskLevel = "HIGH" | "MODERATE" | "LOW" | "UNKNOWN";

export interface HealthResponse {
  status: string;
  model_version: string;
  lokoja_cv_roc_auc: number;
  lokoja_cv_pr_auc: number;
  makurdi_zero_shot_roc_auc: number;
  optimal_threshold: number;
  loaded_cities: CityKey[];
}

export interface RecurrenceGroup {
  label: string;
  mean_prob: number | null;
  cells: number;
}

export interface RecurrenceCheck {
  years_total: number;
  groups: RecurrenceGroup[];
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
    buildings_hit_2022?: number | null;
    recurrence_check?: RecurrenceCheck | null;
  };
}

export interface ScoreResponse {
  city: string;
  lon: number;
  lat: number;
  elevation_m: number;
  hand_m: number;
  flood_probability: number | null;
  risk_level: RiskLevel;
  recurrence_7yr_pct: number | null;
  years_flooded?: number | null;
  years_total?: number | null;
  on_river_channel?: boolean;
  model_version: string;
  zero_shot_transfer: boolean;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = 20000): Promise<T> {
  if (!API_CONFIGURED) {
    throw new ApiError("The API address is not configured (NEXT_PUBLIC_API_URL).");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      const detail = body && typeof body.detail === "string" ? body.detail : null;
      throw new ApiError(detail ?? `Request failed (${res.status}).`, res.status);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiError("The server took too long to respond.");
    }
    throw new ApiError("Could not reach the server.");
  } finally {
    clearTimeout(timer);
  }
}

export function fetchHealth(): Promise<HealthResponse> {
  return request<HealthResponse>("/api/v1/health");
}

export function fetchCities(): Promise<Record<CityKey, CityConfig>> {
  return request<Record<CityKey, CityConfig>>("/api/v1/cities");
}

export function scorePoint(city: CityKey, lon: number, lat: number): Promise<ScoreResponse> {
  return request<ScoreResponse>("/api/v1/score", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ city, lon, lat }),
  });
}

export function getOverlayUrl(city: CityKey, layer: OverlayLayer, minProb = 0.15): string {
  return `${API_BASE}/api/v1/layers/${city}/overlay.png?layer=${layer}&min_prob=${minProb.toFixed(2)}`;
}

export async function fetchExposedBuildings(): Promise<GeoJSON.FeatureCollection | null> {
  try {
    return await request<GeoJSON.FeatureCollection>(
      "/api/v1/layers/lokoja/buildings?flooded_2022_only=false&limit=7000",
      undefined,
      60000
    );
  } catch {
    return null;
  }
}
