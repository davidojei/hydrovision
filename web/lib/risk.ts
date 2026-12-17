import type { ScoreResponse } from "@/lib/api";

// Kept out of FloodMap.tsx on purpose: FloodMap imports Leaflet, which cannot be
// loaded on the server, and the page needs these values during server rendering.
export type PinKind = "HIGH" | "MODERATE" | "LOW" | "UNKNOWN" | "RIVER";

export const PIN_COLORS: Record<PinKind, string> = {
  HIGH: "#ef4444",
  MODERATE: "#f3c23c",
  LOW: "#2ad882",
  UNKNOWN: "#9ca3af",
  RIVER: "#60a5fa",
};

export const PIN_LABELS: Record<PinKind, string> = {
  HIGH: "High risk",
  MODERATE: "Moderate risk",
  LOW: "Low risk",
  UNKNOWN: "No data",
  RIVER: "River channel",
};

export function pinKindOf(score: ScoreResponse): PinKind {
  return score.on_river_channel ? "RIVER" : score.risk_level;
}
