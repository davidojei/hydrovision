"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Building2, Droplets, RefreshCw, ShieldCheck, SlidersHorizontal } from "lucide-react";
import {
  API_CONFIGURED,
  CityConfig,
  CityKey,
  HealthResponse,
  OverlayLayer,
  ScoreResponse,
  fetchCities,
  fetchExposedBuildings,
  fetchHealth,
  scorePoint,
} from "@/lib/api";
import { PIN_COLORS, PIN_LABELS, pinKindOf } from "@/lib/risk";
import SpotReport, { formatProbability } from "@/components/SpotReport";

const FloodMap = dynamic(() => import("@/components/FloodMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-2xl border border-white/10 bg-[#141518] text-sm text-zinc-400">
      Loading map…
    </div>
  ),
});

// Points chosen from the data: each one is a real floodplain, river-channel or high-ground cell.
const PRESETS: Record<CityKey, { label: string; lon: number; lat: number }[]> = {
  lokoja: [
    { label: "Floodplain", lon: 6.7875, lat: 7.9318 },
    { label: "Main river channel", lon: 6.7794, lat: 7.8081 },
    { label: "Mount Patti (hill)", lon: 6.72, lat: 7.82 },
  ],
  makurdi: [
    { label: "Floodplain", lon: 8.4829, lat: 7.7644 },
    { label: "Main river channel", lon: 8.5751, lat: 7.7393 },
    { label: "High ground", lon: 8.6414, lat: 7.6755 },
  ],
};

const LAYERS: { key: OverlayLayer; label: string }[] = [
  { key: "flood_prob", label: "Flood risk" },
  { key: "freq_7yr", label: "Past floods" },
  { key: "hand", label: "Height above river" },
];

const LEGENDS: Record<OverlayLayer, { gradient: string; left: string; right: string; note?: string }> = {
  flood_prob: {
    gradient: "linear-gradient(to right,#313695,#74add1,#ffffbf,#f46d43,#a50026)",
    left: "Low probability",
    right: "High probability",
    note: "Blue-grey cells are the river channel (permanent water). They are not scored.",
  },
  freq_7yr: {
    gradient: "linear-gradient(to right,#ffffd9,#c7e9b4,#41b6c4,#225ea8,#081d58)",
    left: "1 year",
    right: "7 of 7 years",
    note: "Years flooded, 2018 to 2024 (about 150 m cells).",
  },
  hand: {
    gradient: "linear-gradient(to right,#fde725,#35b779,#31688e,#440154)",
    left: "River level",
    right: "15 m above",
  },
};

const MODERATE_CUTOFF = 0.25; // must match the MODERATE cut-off in src/hydrovision/model.py

type BootState =
  | { status: "loading" }
  | { status: "waking"; attempt: number }
  | { status: "ready" }
  | { status: "error"; message: string };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function friendlyScoreError(message: string): string {
  if (/outside/i.test(message)) {
    return "That spot is outside the mapped area. Tap inside the coloured region.";
  }
  return message;
}

export default function HydroVisionDashboard() {
  const [boot, setBoot] = useState<BootState>({ status: "loading" });
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [cities, setCities] = useState<Record<CityKey, CityConfig> | null>(null);
  const [activeCity, setActiveCity] = useState<CityKey>("lokoja");
  const [activeLayer, setActiveLayer] = useState<OverlayLayer>("flood_prob");

  const [minProbDraft, setMinProbDraft] = useState(0.15);
  const [minProb, setMinProb] = useState(0.15);

  const [showBuildings, setShowBuildings] = useState(false);
  const [buildingsData, setBuildingsData] = useState<GeoJSON.FeatureCollection | null>(null);
  const [buildingsLoading, setBuildingsLoading] = useState(false);
  const [buildingsError, setBuildingsError] = useState(false);

  const [score, setScore] = useState<ScoreResponse | null>(null);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const [loadingScore, setLoadingScore] = useState(false);

  const requestId = useRef(0);

  // Debounce the slider so dragging does not request a new map image for every step.
  useEffect(() => {
    const t = setTimeout(() => setMinProb(minProbDraft), 250);
    return () => clearTimeout(t);
  }, [minProbDraft]);

  const handleScore = useCallback(async (city: CityKey, lon: number, lat: number) => {
    const id = ++requestId.current;
    setLoadingScore(true);
    setScoreError(null);
    try {
      const res = await scorePoint(city, lon, lat);
      if (id === requestId.current) setScore(res);
    } catch (err) {
      if (id === requestId.current) {
        setScoreError(friendlyScoreError(err instanceof Error ? err.message : "Scoring failed."));
      }
    } finally {
      if (id === requestId.current) setLoadingScore(false);
    }
  }, []);

  // Connect to the API. A sleeping free-tier server can take a minute, so retry with a clear message.
  const connect = useCallback(async (): Promise<boolean> => {
    setBoot({ status: "loading" });
    if (!API_CONFIGURED) {
      setBoot({ status: "error", message: "The API address is not configured (NEXT_PUBLIC_API_URL)." });
      return false;
    }
    for (let attempt = 1; attempt <= 8; attempt++) {
      try {
        const [h, c] = await Promise.all([fetchHealth(), fetchCities()]);
        setHealth(h);
        setCities(c);
        setBoot({ status: "ready" });
        return true;
      } catch {
        setBoot({ status: "waking", attempt });
        await sleep(attempt < 3 ? 3000 : 6000);
      }
    }
    setBoot({ status: "error", message: "The server did not respond. Try again in a minute." });
    return false;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await connect();
      if (ok && !cancelled) {
        const first = PRESETS.lokoja[0];
        void handleScore("lokoja", first.lon, first.lat);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [connect, handleScore]);

  const switchCity = (next: CityKey) => {
    if (next === activeCity) return;
    setActiveCity(next);
    setScore(null);
    setScoreError(null);
    if (next === "makurdi" && activeLayer === "freq_7yr") setActiveLayer("flood_prob");
    const first = PRESETS[next][0];
    void handleScore(next, first.lon, first.lat);
  };

  const toggleBuildings = async () => {
    const next = !showBuildings;
    setShowBuildings(next);
    setBuildingsError(false);
    if (next && !buildingsData) {
      setBuildingsLoading(true);
      const geo = await fetchExposedBuildings();
      setBuildingsLoading(false);
      if (geo) {
        setBuildingsData(geo);
      } else {
        setShowBuildings(false);
        setBuildingsError(true);
      }
    }
  };

  const cityCfg = cities?.[activeCity];
  const stats = cityCfg?.stats;
  const isLokoja = activeCity === "lokoja";
  const hasHistory = Boolean(cityCfg?.has_7yr_recurrence);
  const highCutoff = health?.optimal_threshold ?? 0.474;
  const legend = LEGENDS[activeLayer];

  const selectedPin = useMemo(
    () => (score ? { lon: score.lon, lat: score.lat, kind: pinKindOf(score) } : null),
    [score]
  );

  const handleMapClick = useCallback(
    (lon: number, lat: number) => {
      void handleScore(activeCity, lon, lat);
    },
    [activeCity, handleScore]
  );

  const metrics: { label: string; value: string; note: string }[] = [];
  if (stats) {
    if (isLokoja) {
      metrics.push({
        label: "Cross-validated ROC-AUC",
        value: stats.roc_auc.toFixed(3),
        note: "4 spatial strips, one flood event",
      });
    }
    metrics.push({
      label: "PR-AUC",
      value: stats.pr_auc.toFixed(3),
      note: "Stricter when floods are rare",
    });
    metrics.push({
      label: "River level",
      value: `${stats.median_riverbed_m} m`,
      note: "Median height above sea level",
    });
    if (isLokoja && stats.exposed_buildings_total != null) {
      metrics.push({
        label: "Exposed buildings",
        value: stats.exposed_buildings_total.toLocaleString(),
        note:
          stats.buildings_hit_2022 != null
            ? `Low-lying or hit in 2022 (${stats.buildings_hit_2022.toLocaleString()} hit)`
            : "Low-lying or hit in 2022",
      });
    }
  }

  const status =
    boot.status === "ready" ? { color: "#2ad882", text: "Live" } :
    boot.status === "error" ? { color: "#ef4444", text: "Offline" } :
    { color: "#f3c23c", text: "Connecting" };

  const focusRing =
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3c23c]";

  return (
    <div className="min-h-dvh bg-[#0d0e10] p-3 text-zinc-100 sm:p-5">
      <div className="mx-auto max-w-[1400px] rounded-[26px] border border-white/10 bg-[#141518] p-4 shadow-2xl sm:p-6 lg:p-7">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-b border-white/10 pb-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#f3c23c]/15 text-[#f3c23c]">
              <Droplets className="h-5 w-5" aria-hidden />
            </div>
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight text-white sm:text-2xl">
                HydroVision
                <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs font-medium text-zinc-300">
                  Model {health?.model_version?.toUpperCase() ?? "V4"}
                </span>
              </h1>
              <p className="text-sm text-zinc-400">
                Flood risk from satellite radar and terrain.{" "}
                <span className="text-zinc-300">{stats?.name ?? "Lokoja (Niger–Benue Confluence)"}</span>
              </p>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center justify-between gap-3 sm:w-auto sm:justify-end">
            <div
              role="group"
              aria-label="City"
              className="flex rounded-full border border-white/10 bg-[#1b1d21] p-1 text-sm"
            >
              {(["lokoja", "makurdi"] as CityKey[]).map((c) => (
                <button
                  key={c}
                  onClick={() => switchCity(c)}
                  aria-pressed={activeCity === c}
                  className={`min-h-10 rounded-full px-4 font-medium transition ${focusRing} ${
                    activeCity === c ? "bg-[#f3c23c] text-black shadow-sm" : "text-zinc-300 hover:text-white"
                  }`}
                >
                  {c === "lokoja" ? "Lokoja" : "Makurdi"}
                  {c === "makurdi" && <span className="hidden sm:inline"> · new city test</span>}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-sm text-zinc-300" role="status">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: status.color }} aria-hidden />
              {status.text}
            </div>
          </div>
        </header>

        {boot.status !== "ready" && (
          <div
            role="status"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#1b1d21] px-4 py-3 text-sm text-zinc-200"
          >
            <span>
              {boot.status === "loading" && "Connecting to the model server…"}
              {boot.status === "waking" &&
                "The server is waking up. This can take up to a minute on the first visit."}
              {boot.status === "error" && boot.message}
            </span>
            {boot.status === "error" && (
              <button
                onClick={() => void connect()}
                className={`inline-flex min-h-10 items-center gap-2 rounded-full bg-[#f3c23c] px-4 font-semibold text-black ${focusRing}`}
              >
                <RefreshCw className="h-4 w-4" aria-hidden /> Try again
              </button>
            )}
          </div>
        )}

        <main className="mt-5 grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Map column */}
          <section className="flex min-w-0 flex-col gap-4 xl:col-span-7">
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                {isLokoja ? "Land newly under water, October 2022" : "Model check on a city it never saw"}
              </div>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="text-5xl font-light tracking-tight text-white">
                  {stats ? (isLokoja ? (stats.flooded_2022_km2 ?? "N/A") : stats.roc_auc.toFixed(3)) : "…"}
                </span>
                <span className="text-2xl font-light text-zinc-400">{isLokoja ? "km²" : "ROC-AUC"}</span>
              </div>
              <p className="mt-1 max-w-prose text-sm text-zinc-400">
                {isLokoja
                  ? "Mapped from Sentinel-1 radar: pixels at least 3 dB darker than the dry season and below −18 dB. Not field-verified."
                  : "Scored against the same radar-derived flood map, not field surveys. The model was trained on Lokoja only."}
              </p>
            </div>

            {/* Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Map layer"
                className="flex w-full overflow-x-auto rounded-full border border-white/10 bg-[#1b1d21] p-1 text-sm sm:w-auto"
              >
                {LAYERS.map(({ key, label }) => {
                  const unavailable = key === "freq_7yr" && !hasHistory;
                  return (
                    <button
                      key={key}
                      disabled={unavailable}
                      onClick={() => setActiveLayer(key)}
                      aria-pressed={activeLayer === key}
                      title={unavailable ? "Only available for Lokoja" : undefined}
                      className={`min-h-10 flex-1 shrink-0 whitespace-nowrap rounded-full px-3.5 font-medium transition disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none ${focusRing} ${
                        activeLayer === key ? "bg-white text-black" : "text-zinc-300 hover:text-white"
                      }`}
                    >
                      {key === "hand" ? (
                        <>
                          <span className="sm:hidden">Above river</span>
                          <span className="hidden sm:inline">{label}</span>
                        </>
                      ) : (
                        label
                      )}
                    </button>
                  );
                })}
              </div>

              <label
                className={`flex min-h-10 items-center gap-2 rounded-full border border-white/10 bg-[#1b1d21] px-3.5 text-sm text-zinc-300 ${
                  activeLayer === "flood_prob" ? "" : "opacity-40"
                }`}
                title={activeLayer === "flood_prob" ? undefined : "This filter only applies to the flood risk layer"}
              >
                <SlidersHorizontal className="h-4 w-4 text-zinc-400" aria-hidden />
                <span className="whitespace-nowrap">Hide below {Math.round(minProbDraft * 100)}%</span>
                <input
                  type="range"
                  min={0.05}
                  max={0.75}
                  step={0.05}
                  value={minProbDraft}
                  disabled={activeLayer !== "flood_prob"}
                  onChange={(e) => setMinProbDraft(parseFloat(e.target.value))}
                  aria-label="Hide map cells below this flood probability"
                  className={`h-8 w-24 accent-[#f3c23c] sm:w-28 ${focusRing}`}
                />
              </label>

              <button
                onClick={() => void toggleBuildings()}
                disabled={!isLokoja || buildingsLoading}
                aria-pressed={showBuildings}
                title={isLokoja ? undefined : "Building footprints are only available for Lokoja"}
                className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${focusRing} ${
                  showBuildings
                    ? "border-[#f3c23c] bg-[#f3c23c] text-black"
                    : "border-white/10 bg-[#1b1d21] text-zinc-300 hover:text-white"
                }`}
              >
                <Building2 className="h-4 w-4" aria-hidden />
                {buildingsLoading ? "Loading buildings…" : showBuildings ? "Hide buildings" : "Show buildings"}
              </button>
            </div>

            {buildingsError && (
              <p role="alert" className="text-sm text-red-300">
                Could not load building footprints from the server.
              </p>
            )}

            {/* Presets */}
            <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
              <span className="flex shrink-0 items-center pr-1 text-sm text-zinc-400">Try:</span>
              {PRESETS[activeCity].map((pt) => (
                <button
                  key={pt.label}
                  onClick={() => void handleScore(activeCity, pt.lon, pt.lat)}
                  className={`min-h-10 shrink-0 snap-start rounded-full border border-white/10 bg-[#1b1d21] px-4 text-sm text-zinc-200 transition hover:border-[#f3c23c]/60 hover:text-white ${focusRing}`}
                >
                  {pt.label}
                </button>
              ))}
            </div>

            {/* Map */}
            <div className="relative h-[52svh] min-h-[320px] max-h-[560px] w-full xl:h-[600px] xl:max-h-none">
              {cityCfg ? (
                <FloodMap
                  city={activeCity}
                  cityConfig={cityCfg}
                  layer={activeLayer}
                  minProb={minProb}
                  showBuildings={showBuildings}
                  buildingsGeoJson={buildingsData}
                  selectedPin={selectedPin}
                  onMapClick={handleMapClick}
                />
              ) : (
                <div className="flex h-full items-center justify-center rounded-2xl border border-white/10 bg-[#181a1e] px-6 text-center text-sm text-zinc-400">
                  {boot.status === "error" ? "The map needs the server to be running." : "Waiting for the server…"}
                </div>
              )}

              {/* Compact result for small screens, so a tap shows something without scrolling */}
              {score && (
                <a
                  href="#spot-report"
                  className="absolute inset-x-3 bottom-8 z-10 flex items-center justify-between gap-3 rounded-xl border border-white/15 bg-[#121316]/95 px-3 py-2 text-sm backdrop-blur xl:hidden"
                >
                  <span className="flex shrink-0 items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ background: PIN_COLORS[pinKindOf(score)] }}
                      aria-hidden
                    />
                    <span className="font-semibold">{PIN_LABELS[pinKindOf(score)]}</span>
                  </span>
                  <span className="min-w-0 truncate text-zinc-300">
                    {score.on_river_channel
                      ? "Permanent water"
                      : `${formatProbability(score.flood_probability)} · ${score.hand_m} m above river`}
                  </span>
                  <span className="shrink-0 text-zinc-400" aria-label="See details below">
                    ↓
                  </span>
                </a>
              )}
            </div>

            {/* Legend */}
            <div className="text-sm text-zinc-300">
              <div className="flex items-center gap-3">
                <span className="shrink-0 text-xs text-zinc-400">{legend.left}</span>
                <div className="h-2.5 w-full max-w-xs rounded-full" style={{ background: legend.gradient }} aria-hidden />
                <span className="shrink-0 text-xs text-zinc-400">{legend.right}</span>
              </div>
              {legend.note && <p className="mt-1 text-xs text-zinc-400">{legend.note}</p>}
              {showBuildings && isLokoja && (
                <p className="mt-1 text-xs text-zinc-400">
                  Red buildings are inside the October 2022 flood; amber ones are under 5 m above the river. OpenStreetMap
                  footprints on 90 m terrain, so treat them as indicative.
                </p>
              )}
            </div>

            {/* Metrics */}
            <dl className="grid grid-cols-2 gap-4 border-t border-white/10 pt-4 sm:grid-cols-4">
              {metrics.map((m) => (
                <div key={m.label}>
                  <dt className="text-xs text-zinc-400">{m.label}</dt>
                  <dd className="mt-1 text-lg font-semibold text-white">{m.value}</dd>
                  <dd className="text-xs text-zinc-400">{m.note}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Result column */}
          <section className="flex min-w-0 flex-col gap-5 xl:col-span-5">
            <div id="spot-report" className="scroll-mt-4">
              <SpotReport
                score={score}
                loading={loadingScore}
                error={scoreError}
                cityHasHistory={hasHistory}
              />
            </div>

            {/* How this works */}
            <section className="rounded-[22px] bg-[#eaeaea] p-5 text-zinc-900 shadow-lg">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-zinc-900 shadow-sm">
                  <ShieldCheck className="h-4 w-4" aria-hidden />
                </div>
                <h2 className="text-lg font-semibold tracking-tight text-zinc-950">How this works</h2>
              </div>

              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-zinc-600">Flood map</dt>
                <dd className="text-right font-medium">Sentinel-1 radar, Oct 2022 vs dry season</dd>
                <dt className="text-zinc-600">Model</dt>
                <dd className="text-right font-medium">Gradient boosting + ExtraTrees blend</dd>
                <dt className="text-zinc-600">Inputs</dt>
                <dd className="text-right font-medium">Terrain features and a dry-season radar image</dd>
                <dt className="text-zinc-600">Raw elevation</dt>
                <dd className="text-right font-medium">Not used as an input</dd>
                <dt className="text-zinc-600">High risk from</dt>
                <dd className="text-right font-mono font-medium">{(highCutoff * 100).toFixed(1)}%</dd>
                <dt className="text-zinc-600">Moderate risk from</dt>
                <dd className="text-right font-mono font-medium">{(MODERATE_CUTOFF * 100).toFixed(0)}%</dd>
              </dl>

              <details className="mt-4 text-sm">
                <summary className={`cursor-pointer font-semibold text-zinc-900 ${focusRing}`}>
                  Limits you should know
                </summary>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-zinc-800">
                  <li>Scores measure agreement with a radar flood map of one event, not field surveys.</li>
                  <li>Lokoja is in-sample. Makurdi is the real out-of-sample test.</li>
                  <li>A new area needs a dry-season radar image as well as terrain.</li>
                  <li>Radar can miss floods among dense buildings and under trees.</li>
                  <li>This is a historical risk estimate, not a forecast.</li>
                </ul>
              </details>
            </section>

            {/* Consistency check */}
            <section className="honeycomb-dark rounded-[22px] border border-white/10 p-5 sm:p-6">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Consistency check, 2018 to 2024
              </div>
              <h2 className="mt-0.5 text-base font-medium text-zinc-200">
                Average model risk by flood history
              </h2>

              {stats?.recurrence_check && stats.recurrence_check.groups.length > 0 ? (
                <>
                  <div
                    key={`bars-${activeCity}`}
                    className="mt-5 grid grid-cols-3 items-end gap-3"
                  >
                    {stats.recurrence_check.groups.map((g, i) => {
                      const value = g.mean_prob ?? 0;
                      const last = i === stats.recurrence_check!.groups.length - 1;
                      return (
                        <div key={g.label} className="flex flex-col">
                          <div className="mb-1 text-right">
                            <div className={`text-xl font-semibold ${last ? "text-[#2ad882]" : "text-zinc-200"}`}>
                              {g.mean_prob == null ? "N/A" : `${(value * 100).toFixed(1)}%`}
                            </div>
                          </div>
                          <div className="flex h-32 items-end">
                            <div
                              style={{ height: `${Math.max(3, value * 100)}%` }}
                              className={`animate-bar-rise w-full rounded-t-lg border-t-2 bg-gradient-to-b to-transparent ${
                                last
                                  ? "border-[#2ad882] from-[#2ad882]/35"
                                  : "border-zinc-400 from-zinc-400/25"
                              }`}
                            />
                          </div>
                          <div className="mt-2 text-xs leading-snug text-zinc-300">{g.label}</div>
                          <div className="text-xs text-zinc-400">{g.cells.toLocaleString()} cells</div>
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-4 border-t border-white/10 pt-3 text-xs leading-relaxed text-zinc-400">
                    Land that flooded more often should score higher, and it does. This is a sanity check, not
                    independent validation: the 2018 to 2024 history includes 2022, the year the model learned from.
                    Permanent water (flooded all 7 years) is left out.
                  </p>
                </>
              ) : (
                <p className="mt-4 text-sm text-zinc-400">
                  {isLokoja
                    ? "Waiting for the server…"
                    : "Past-flood history is only available for Lokoja, so this check can't run for Makurdi."}
                </p>
              )}
            </section>
          </section>
        </main>

        <footer className="mt-6 border-t border-white/10 pt-4 text-xs leading-relaxed text-zinc-400">
          Sources: Sentinel-1 radar (ESA Copernicus), MERIT Hydro height above river, OpenStreetMap buildings,
          CARTO basemap. An educational portfolio project. Not for evacuation or planning decisions.
        </footer>
      </div>
    </div>
  );
}
