"use client";

import { Crosshair } from "lucide-react";
import type { ScoreResponse } from "@/lib/api";
import { PIN_LABELS, pinKindOf } from "@/lib/risk";

interface SpotReportProps {
  score: ScoreResponse | null;
  loading: boolean;
  error: string | null;
  cityHasHistory: boolean;
}

export function yearsFlooded(score: ScoreResponse): { count: number; total: number } | null {
  const total = score.years_total ?? 7;
  if (score.years_flooded != null) return { count: score.years_flooded, total };
  if (score.recurrence_7yr_pct != null) {
    return { count: Math.round((score.recurrence_7yr_pct / 100) * total), total };
  }
  return null;
}

export function formatProbability(p: number | null): string {
  if (p === null) return "N/A";
  if (p < 0.01) return "<1%";
  return `${Math.round(p * 100)}%`;
}

export default function SpotReport({ score, loading, error, cityHasHistory }: SpotReportProps) {
  const onChannel = Boolean(score?.on_river_channel);
  const kind = score ? pinKindOf(score) : "UNKNOWN";
  const years = score ? yearsFlooded(score) : null;

  return (
    <section
      aria-label="Selected spot report"
      aria-live="polite"
      className="honeycomb-gold flex flex-col rounded-[22px] p-5 text-zinc-950 shadow-lg"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/90 text-zinc-900 shadow-sm">
            <Crosshair className="h-4 w-4" aria-hidden />
          </div>
          <h2 className="text-lg font-semibold tracking-tight">Selected spot</h2>
        </div>
        <span className="rounded-full bg-black/85 px-3 py-1 text-xs font-semibold text-[#f3c23c]">
          {loading ? "Checking…" : score ? PIN_LABELS[kind] : "Pick a spot"}
        </span>
      </div>

      {error && (
        <p className="mt-4 rounded-xl bg-white/50 px-3 py-2 text-sm font-medium text-red-950">{error}</p>
      )}

      {score && onChannel && (
        <div className="mt-4">
          <div className="text-2xl font-semibold tracking-tight">Permanent water</div>
          <p className="mt-1 text-sm text-zinc-900/80">
            This spot is in the river channel, so flood risk is not scored here. Try the floodplain next to it.
          </p>
        </div>
      )}

      {score && !onChannel && (
        <div className="mt-4">
          <div className="flex items-baseline gap-2">
            <span className="text-5xl font-light tracking-tight">{formatProbability(score.flood_probability)}</span>
            <span className="text-sm text-zinc-900/80">modelled flood probability</span>
          </div>

          {cityHasHistory && (
            <div className="mt-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-zinc-900/80">Years flooded, 2018 to 2024</span>
                <span className="font-semibold">
                  {years ? `${years.count} of ${years.total}` : "N/A"}
                </span>
              </div>
              {years && (
                <div
                  className="mt-1.5 flex gap-1"
                  role="img"
                  aria-label={`${years.count} of ${years.total} years flooded`}
                >
                  {Array.from({ length: years.total }, (_, i) => (
                    <span
                      key={i}
                      className={`h-2.5 flex-1 rounded-sm ${i < years.count ? "bg-zinc-950" : "bg-zinc-950/20"}`}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {score && (
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-zinc-950/15 pt-3 text-sm">
          <dt className="text-zinc-900/75">Height above river</dt>
          <dd className="text-right font-semibold">{score.hand_m} m</dd>
          <dt className="text-zinc-900/75">Elevation</dt>
          <dd className="text-right font-semibold">{score.elevation_m} m</dd>
          <dt className="text-zinc-900/75">Location</dt>
          <dd className="text-right font-mono text-xs font-semibold">
            {score.lat.toFixed(4)}°N, {score.lon.toFixed(4)}°E
          </dd>
        </dl>
      )}

      {score && (
        <p className="mt-3 text-xs text-zinc-900/80">
          {score.zero_shot_transfer
            ? "Out-of-sample: the model was trained on Lokoja and has never seen this city."
            : "In-sample: the model was trained on this area."}
          {!cityHasHistory && " Past-flood history is only available for Lokoja."}
        </p>
      )}

      <p className="mt-2 text-xs text-zinc-900/80">
        A historical risk estimate, not a forecast. Not for evacuation or planning decisions.
      </p>
    </section>
  );
}
