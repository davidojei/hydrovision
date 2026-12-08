"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Building2,
  Compass,
  Crosshair,
  Droplets,
  Globe2,
  Layers,
  MapPin,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import {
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

const FloodMap = dynamic(() => import("@/components/FloodMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-2xl border border-white/10 bg-[#141518] text-xs text-zinc-400">
      Initializing SAR &amp; HAND Telemetry Map...
    </div>
  ),
});

const PRESET_POINTS: Record<CityKey, { label: string; lon: number; lat: number }[]> = {
  lokoja: [
    { label: "Ganaja Floodplain", lon: 6.76, lat: 7.78 },
    { label: "Lokoja Confluence", lon: 6.775, lat: 7.805 },
    { label: "Mount Patti Ridge", lon: 6.72, lat: 7.82 },
  ],
  makurdi: [
    { label: "Benue South Bank", lon: 8.54, lat: 7.735 },
    { label: "Wadata Floodplain", lon: 8.51, lat: 7.742 },
    { label: "High-Level Upland", lon: 8.53, lat: 7.705 },
  ],
};

export default function HydroVisionDashboard() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [cities, setCities] = useState<Record<CityKey, CityConfig> | null>(null);
  const [activeCity, setActiveCity] = useState<CityKey>("lokoja");
  const [activeLayer, setActiveLayer] = useState<OverlayLayer>("flood_prob");
  const [minProb, setMinProb] = useState<number>(0.15);
  const [showBuildings, setShowBuildings] = useState<boolean>(false);
  const [buildingsData, setBuildingsData] = useState<GeoJSON.FeatureCollection | null>(null);

  const [score, setScore] = useState<ScoreResponse | null>(null);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const [loadingScore, setLoadingScore] = useState<boolean>(false);

  const handleScore = useCallback(async (city: CityKey, lon: number, lat: number) => {
    setLoadingScore(true);
    setScoreError(null);
    try {
      const res = await scorePoint(city, lon, lat);
      setScore(res);
    } catch (err) {
      setScoreError(err instanceof Error ? err.message : "Coordinate outside raster bounds");
    } finally {
      setLoadingScore(false);
    }
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const [h, c] = await Promise.all([fetchHealth(), fetchCities()]);
        setHealth(h);
        setCities(c);
        await handleScore("lokoja", 6.76, 7.78);
      } catch {
        setScoreError("Cannot reach FastAPI backend on port 8000.");
      }
    }
    init();
  }, [handleScore]);

  const switchCity = async (nextCity: CityKey) => {
    setActiveCity(nextCity);
    if (nextCity === "makurdi" && activeLayer === "freq_7yr") {
      setActiveLayer("flood_prob");
    }
    const preset = PRESET_POINTS[nextCity][0];
    await handleScore(nextCity, preset.lon, preset.lat);
  };

  const toggleBuildings = async () => {
    const next = !showBuildings;
    setShowBuildings(next);
    if (next && !buildingsData) {
      const geo = await fetchExposedBuildings(false);
      if (geo) {
        setBuildingsData(geo);
      } else {
        setShowBuildings(false);
        setScoreError("Start FastAPI on port 8000 to load exposed buildings.");
      }
    }
  };

  const currentCityCfg = cities?.[activeCity];

  return (
    <div className="min-h-screen bg-[#0d0e10] p-3 text-zinc-100 md:p-5">
      <div className="mx-auto flex max-w-[1480px] flex-col overflow-hidden rounded-[26px] border border-white/10 bg-[#141518] shadow-2xl lg:flex-row">
        <aside className="flex items-center justify-between border-b border-white/10 bg-[#111215] px-4 py-3 lg:w-16 lg:flex-col lg:border-b-0 lg:border-r lg:py-6">
          <div className="flex items-center gap-3 lg:flex-col">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f3c23c]/15 text-[#f3c23c]">
              <Droplets className="h-5 w-5" />
            </div>

            <nav className="flex items-center gap-2 lg:mt-6 lg:flex-col lg:gap-4">
              <button
                onClick={() => setActiveLayer("flood_prob")}
                title="ML Flood Probability Layer"
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                  activeLayer === "flood_prob"
                    ? "bg-white text-black shadow"
                    : "text-zinc-400 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Compass className="h-4 w-4" />
              </button>

              <button
                onClick={() => activeCity === "lokoja" && setActiveLayer("freq_7yr")}
                disabled={activeCity !== "lokoja"}
                title="7-Year SAR Recurrence (2018–2024)"
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                  activeLayer === "freq_7yr"
                    ? "bg-white text-black shadow"
                    : "text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                }`}
              >
                <Activity className="h-4 w-4" />
              </button>

              <button
                onClick={() => setActiveLayer("hand")}
                title="MERIT Flow-Path HAND Terrain"
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                  activeLayer === "hand"
                    ? "bg-white text-black shadow"
                    : "text-zinc-400 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Layers className="h-4 w-4" />
              </button>

              <button
                onClick={toggleBuildings}
                disabled={activeCity !== "lokoja"}
                title="Toggle Exposed OSM Buildings"
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                  showBuildings
                    ? "bg-[#f3c23c] text-black shadow"
                    : "text-zinc-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                }`}
              >
                <Building2 className="h-4 w-4" />
              </button>
            </nav>
          </div>

          <div className="hidden lg:flex lg:flex-col lg:items-center lg:gap-3">
            <span
              title={health ? "FastAPI Connected" : "Disconnected"}
              className={`h-2.5 w-2.5 rounded-full ${
                health ? "bg-[#2ad882]" : "bg-red-500"
              }`}
            />
          </div>
        </aside>

        <main className="grid flex-1 grid-cols-1 gap-5 p-5 lg:grid-cols-12 lg:p-7">
          <section className="flex flex-col justify-between lg:col-span-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-white">
                  HydroVision Telemetry
                </h1>
                <p className="mt-1 text-[11px] font-medium uppercase tracking-widest text-zinc-400">
                  SENTINEL-1 SAR + MERIT HAND{" "}
                  <span className="text-[#2ad882]">
                    • MODEL {health?.model_version?.toUpperCase() || "V4"} CALIBRATED
                  </span>
                </p>
              </div>

              <div className="flex rounded-full border border-white/10 bg-[#1b1d21] p-1 text-xs">
                <button
                  onClick={() => switchCity("lokoja")}
                  className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                    activeCity === "lokoja"
                      ? "bg-[#f3c23c] text-black"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Lokoja Basin
                </button>
                <button
                  onClick={() => switchCity("makurdi")}
                  className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                    activeCity === "makurdi"
                      ? "bg-[#f3c23c] text-black"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Makurdi (Zero-Shot)
                </button>
              </div>
            </div>

            <div className="mt-5">
              <div className="text-xs text-zinc-400">
                {activeCity === "lokoja"
                  ? "October 2022 Peak SAR Inundation Extent"
                  : "Zero-Shot Cross-City Generalization (Benue Basin)"}
              </div>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="text-5xl font-light tracking-tight text-white sm:text-6xl">
                  {activeCity === "lokoja" ? "131.6" : "0.932"}
                </span>
                <span className="text-3xl font-light text-zinc-400 sm:text-4xl">
                  {activeCity === "lokoja" ? "km²" : "AUC"}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2ad882]/40 bg-[#2ad882]/10 px-3 py-1 text-xs font-medium text-[#2ad882]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#2ad882]" />
                  {activeCity === "lokoja" ? "Confluence Active" : "Altitude-Invariant Transfer"}
                </span>

                <div className="flex items-center gap-2 rounded-full border border-white/10 bg-[#1b1d21] px-3 py-1 text-xs text-zinc-300">
                  <SlidersHorizontal className="h-3 w-3 text-zinc-400" />
                  <span>Min Prob: {(minProb * 100).toFixed(0)}%</span>
                  <input
                    type="range"
                    min={0.05}
                    max={0.75}
                    step={0.05}
                    value={minProb}
                    onChange={(e) => setMinProb(parseFloat(e.target.value))}
                    className="h-1 w-16 accent-[#f3c23c]"
                  />
                </div>
              </div>
            </div>

            <div className="my-5 h-[330px] w-full sm:h-[360px]">
              {currentCityCfg ? (
                <FloodMap
                  city={activeCity}
                  cityConfig={currentCityCfg}
                  layer={activeLayer}
                  minProb={minProb}
                  showBuildings={showBuildings}
                  buildingsGeoJson={buildingsData}
                  selectedPin={
                    score
                      ? { lon: score.lon, lat: score.lat, risk: score.risk_level }
                      : null
                  }
                  onMapClick={(lon, lat) => handleScore(activeCity, lon, lat)}
                />
              ) : (
                <div className="flex h-full items-center justify-center rounded-2xl border border-white/10 bg-[#181a1e] text-xs text-zinc-400">
                  Waiting for FastAPI (`uvicorn api.main:app --port 8000`)...
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-white/10 pt-4">
              <div>
                <div className="text-[11px] text-zinc-400">Spatial CV ROC-AUC</div>
                <div className="mt-1 text-sm font-semibold text-white">
                  {currentCityCfg?.stats.roc_auc ?? "0.949"}{" "}
                  <span className="text-xs font-normal text-[#2ad882]">
                    (PR {currentCityCfg?.stats.pr_auc ?? "0.733"})
                  </span>
                </div>
              </div>

              <div>
                <div className="text-[11px] text-zinc-400">Median Riverbed</div>
                <div className="mt-1 text-sm font-semibold text-white">
                  {currentCityCfg?.stats.median_riverbed_m ?? 35.0} m ASL
                </div>
              </div>

              <div>
                <div className="text-[11px] text-zinc-400">Exposed Buildings</div>
                <div className="mt-1 text-sm font-semibold text-white">
                  {activeCity === "lokoja" ? "6,669 (206 SAR)" : "Terrain Only"}
                </div>
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-5 lg:col-span-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f3c23c] text-xs font-bold text-black">
                  HV
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    GEOSPATIAL FLOOD INTELLIGENCE
                  </div>
                  <div className="text-sm font-medium text-white">
                    {currentCityCfg?.stats.name || "Lokoja (Niger–Benue Confluence)"}
                  </div>
                </div>
              </div>

              <div className="hidden flex-wrap gap-1.5 sm:flex">
                {PRESET_POINTS[activeCity].map((pt) => (
                  <button
                    key={pt.label}
                    onClick={() => handleScore(activeCity, pt.lon, pt.lat)}
                    className="rounded-full border border-white/10 bg-[#1c1e22] px-2.5 py-1 text-[11px] text-zinc-300 transition hover:border-[#f3c23c]/60 hover:text-white"
                  >
                    {pt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="honeycomb-gold flex flex-col justify-between rounded-[22px] p-5 text-zinc-950 shadow-lg">
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/90 text-zinc-900 shadow-sm">
                      <Crosshair className="h-5 w-5" />
                    </div>
                    <span className="rounded-full bg-black/85 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#f3c23c]">
                      {loadingScore
                        ? "SCORING..."
                        : `RISK: ${score?.risk_level || "HIGH"}`}
                    </span>
                  </div>

                  <h2 className="mt-4 text-xl font-semibold tracking-tight text-zinc-950">
                    Point Susceptibility
                  </h2>

                  {scoreError ? (
                    <p className="mt-2 text-xs font-medium text-red-900">{scoreError}</p>
                  ) : score ? (
                    <div className="mt-3 space-y-1 text-xs font-medium text-zinc-900">
                      <div className="flex justify-between">
                        <span className="opacity-75">Coordinates:</span>
                        <span className="font-mono font-semibold">
                          {score.lat.toFixed(4)}°N, {score.lon.toFixed(4)}°E
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="opacity-75">Flood Probability:</span>
                        <span className="font-bold">
                          {score.flood_probability !== null
                            ? `${(score.flood_probability * 100).toFixed(1)}%`
                            : "N/A"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="opacity-75">Flow-Path HAND / Elev:</span>
                        <span className="font-semibold">
                          {score.hand_m} m / {score.elevation_m} m
                        </span>
                      </div>
                      {score.recurrence_7yr_pct !== null && (
                        <div className="flex justify-between">
                          <span className="opacity-75">2018–2024 Recurrence:</span>
                          <span className="font-semibold">
                            {score.recurrence_7yr_pct}% of yrs
                          </span>
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>

                <button
                  onClick={() => {
                    const nextPt = PRESET_POINTS[activeCity][1];
                    handleScore(activeCity, nextPt.lon, nextPt.lat);
                  }}
                  className="mt-5 w-full rounded-xl border border-zinc-950/30 bg-white/35 py-2.5 text-xs font-semibold text-zinc-950 backdrop-blur transition hover:bg-white/60"
                >
                  Inspect River Channel Point
                </button>
              </div>

              <div className="flex flex-col justify-between rounded-[22px] bg-[#eaeaea] p-5 text-zinc-900 shadow-lg">
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-zinc-900 shadow-sm">
                      <ShieldAlert className="h-5 w-5" />
                    </div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      {activeLayer.replace("_", " ")}
                    </span>
                  </div>

                  <h2 className="mt-4 text-xl font-semibold tracking-tight text-zinc-950">
                    Model &amp; Layer Control
                  </h2>

                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-600">Ensemble Blend</span>
                      <span className="font-semibold text-zinc-950">
                        HGB + ExtraTrees (v4)
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-600">Elevation Shortcut</span>
                      <span className="rounded-full bg-[#2ad882] px-2.5 py-0.5 text-[10px] font-bold text-zinc-950">
                        REMOVED (0% LEAK)
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-600">Decision Threshold</span>
                      <span className="font-mono font-semibold text-zinc-950">
                        {health?.optimal_threshold ?? 0.474}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-3 gap-1.5">
                  {(["flood_prob", "freq_7yr", "hand"] as OverlayLayer[]).map((lyr) => {
                    const disabled = lyr === "freq_7yr" && activeCity !== "lokoja";
                    return (
                      <button
                        key={lyr}
                        disabled={disabled}
                        onClick={() => setActiveLayer(lyr)}
                        className={`rounded-xl border py-2 text-[11px] font-semibold transition ${
                          activeLayer === lyr
                            ? "border-zinc-950 bg-zinc-950 text-white"
                            : "border-zinc-400/60 bg-white text-zinc-800 hover:bg-zinc-200 disabled:opacity-35"
                        }`}
                      >
                        {lyr === "flood_prob"
                          ? "ML Risk"
                          : lyr === "freq_7yr"
                          ? "7-Yr SAR"
                          : "HAND"}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="honeycomb-dark flex flex-1 flex-col justify-between rounded-[22px] border border-white/10 p-6">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs text-zinc-400">
                    Chronic Floodplain Susceptibility (2018–2024 SAR)
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-4xl font-light text-white sm:text-5xl">
                      71.5
                    </span>
                    <span className="text-2xl font-light text-zinc-400">% mean prob</span>
                  </div>
                </div>

                <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 text-xs text-zinc-400">
                  <MapPin className="h-4 w-4" />
                </div>
              </div>

              <div className="mt-6 grid grid-cols-3 items-end gap-4 pt-4">
                <div>
                  <div className="mb-2 text-right">
                    <div className="text-lg font-medium text-zinc-300">4.6%</div>
                    <div className="text-[10px] text-zinc-500">Never Flooded (0%)</div>
                  </div>
                  <div className="h-10 rounded-t-lg border-t-2 border-zinc-500 bg-gradient-to-b from-zinc-500/25 to-transparent" />
                </div>

                <div>
                  <div className="mb-2 text-right">
                    <div className="text-lg font-medium text-zinc-200">47.7%</div>
                    <div className="text-[10px] text-zinc-400">Occasional (1–49%)</div>
                  </div>
                  <div className="h-20 rounded-t-lg border-t-2 border-zinc-300 bg-gradient-to-b from-zinc-400/25 to-transparent" />
                </div>

                <div>
                  <div className="mb-2 text-right">
                    <div className="text-xl font-semibold text-[#2ad882]">71.5%</div>
                    <div className="text-[10px] text-[#2ad882]/80">Chronic (&ge;50% yrs)</div>
                  </div>
                  <div className="h-28 rounded-t-lg border-t-2 border-[#2ad882] bg-gradient-to-b from-[#2ad882]/35 to-transparent" />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#1c1e22] px-3 py-1 text-xs text-zinc-300">
                  <Globe2 className="h-3.5 w-3.5 text-[#2ad882]" />
                  <span>{activeCity === "lokoja" ? "Lokoja 7-Yr Sentinel-1" : "Makurdi Transfer"}</span>
                </div>
                <span className="text-[11px] text-zinc-400">
                  Calibration tracks 7-year observed SAR inundation frequency
                </span>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}
