import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { InvestigationGraph } from "./components/InvestigationGraph";
import type { ScorePayload, ScoreResponse } from "./services/riskApi";

type Lang = "en" | "bn";
type SlideTab = "queue" | "audit";

type PresetCase = {
  order_id: string;
};

export type CsvCaseRow = PresetCase & {
  order_value: number;
  avg_order_value: number;
  account_age_days: number;
  return_rate_30d: number;
  total_orders: number;
  days_to_return: number;
  accounts_sharing_address: number;
  is_weekend_order: number;
  is_cod: number;
  is_high_risk_category: number;
};

type AuditRecord = {
  id?: number | string;
  timestamp?: string;
  order_id?: string;
  model?: string;
  order_value?: number;
  risk_score?: number;
  decision?: string;
  note?: string;
};

type SimulateResponse = {
  status: string;
  review_cost: number;
  fraud_loss: number;
  low_threshold: number;
  high_threshold: number;
  estimated_savings: number;
  expected_reviews: number;
  expected_blocks: number;
};

const API_BASE = "http://127.0.0.1:8000";
const AUDIT_ENDPOINTS = ["/audit", "/audit-log", "/api/audit", "/decisions"];

const DEFAULT_PRESETS: CsvCaseRow[] = [
  {
    order_id: "ORD-100001",
    order_value: 4200,
    avg_order_value: 1800,
    account_age_days: 45,
    return_rate_30d: 0.15,
    total_orders: 4,
    days_to_return: 3,
    accounts_sharing_address: 1,
    is_weekend_order: 0,
    is_cod: 0,
    is_high_risk_category: 0,
  },
  {
    order_id: "ORD-100002",
    order_value: 6500,
    avg_order_value: 1500,
    account_age_days: 2,
    return_rate_30d: 0.5,
    total_orders: 4,
    days_to_return: 3,
    accounts_sharing_address: 2,
    is_weekend_order: 1,
    is_cod: 1,
    is_high_risk_category: 1,
  },
  {
    order_id: "ORD-100000",
    order_value: 2100,
    avg_order_value: 1900,
    account_age_days: 210,
    return_rate_30d: 0.05,
    total_orders: 12,
    days_to_return: 5,
    accounts_sharing_address: 0,
    is_weekend_order: 0,
    is_cod: 1,
    is_high_risk_category: 0,
  },
];

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function toFlagNumber(val: string | undefined, fallback = 0): number {
  if (!val) return fallback;
  const lower = val.toLowerCase();
  if (lower === "true" || lower === "yes" || lower === "1") return 1;
  if (lower === "false" || lower === "no" || lower === "0") return 0;
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parseCsvCases(csvText: string): CsvCaseRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idx = (name: string) => headers.indexOf(name);

  return lines.slice(1).map((line, i) => {
    const cols = splitCsvLine(line);
    const get = (name: string) => {
      const pos = idx(name);
      return pos >= 0 ? cols[pos] : undefined;
    };

    const orderValue = Number(get("order_value") ?? 0) || 0;
    const avgOrderValue = Math.max(Number(get("avg_order_value") ?? 1) || 1, 1);
    const rawOrders = Number(get("total_orders"));

    return {
      order_id: get("order_id") || `ORD-CSV-${i + 1}`,
      order_value: orderValue,
      avg_order_value: avgOrderValue,
      account_age_days: Number(get("account_age_days") ?? 0) || 0,
      return_rate_30d: Number(get("return_rate_30d") ?? 0) || 0,
      total_orders:
        Number.isFinite(rawOrders) && rawOrders > 0
          ? Math.round(rawOrders)
          : Math.max(1, Math.round(orderValue / avgOrderValue)),
      days_to_return: Number(get("days_to_return") ?? 3) || 3,
      accounts_sharing_address: Number(get("accounts_sharing_address") ?? 0) || 0,
      is_weekend_order: toFlagNumber(get("is_weekend_order"), 0),
      is_cod: toFlagNumber(get("is_cod"), 0),
      is_high_risk_category: toFlagNumber(get("is_high_risk_category"), 0),
    };
  });
}

function decisionBadgeClass(decision?: string): string {
  const normalized = (decision ?? "").toUpperCase();
  if (normalized.includes("BLOCK") || normalized.includes("HIGH")) {
    return "bg-rose-500/15 text-rose-300 border-rose-500/30";
  }
  if (normalized.includes("ESCALATE") || normalized.includes("REVIEW")) {
    return "bg-amber-500/15 text-amber-300 border-amber-500/30";
  }
  return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
}

export default function App() {
  const [lang] = useState<Lang>("en");
  const [slide, setSlide] = useState<SlideTab>("queue");
  const [datasetRows, setDatasetRows] = useState<CsvCaseRow[]>(DEFAULT_PRESETS);
  const [selectedPreset, setSelectedPreset] = useState<PresetCase>(DEFAULT_PRESETS[0]);
  const [customOrderId, setCustomOrderId] = useState<string>(DEFAULT_PRESETS[0].order_id);
  const [csvFileName, setCsvFileName] = useState<string>("Built-in presets");

  const [orderValue, setOrderValue] = useState<number>(DEFAULT_PRESETS[0].order_value);
  const [avgOrderValue, setAvgOrderValue] = useState<number>(DEFAULT_PRESETS[0].avg_order_value);
  const [accountAgeDays, setAccountAgeDays] = useState<number>(DEFAULT_PRESETS[0].account_age_days);
  const [returnRate30d, setReturnRate30d] = useState<number>(DEFAULT_PRESETS[0].return_rate_30d);
  const [daysToReturn, setDaysToReturn] = useState<number>(DEFAULT_PRESETS[0].days_to_return);
  const [accountsSharingAddress, setAccountsSharingAddress] = useState<number>(
    DEFAULT_PRESETS[0].accounts_sharing_address
  );
  const [isWeekendOrder, setIsWeekendOrder] = useState<number>(DEFAULT_PRESETS[0].is_weekend_order);
  const [isCod, setIsCod] = useState<number>(DEFAULT_PRESETS[0].is_cod);
  const [isHighRiskCategory, setIsHighRiskCategory] = useState<number>(
    DEFAULT_PRESETS[0].is_high_risk_category
  );

  const [reviewCost, setReviewCost] = useState<number>(100);
  const [fraudLoss, setFraudLoss] = useState<number>(1500);
  const [lowThr, setLowThr] = useState<number>(0.35);
  const [highThr, setHighThr] = useState<number>(0.7);

  const [evidenceNote, setEvidenceNote] = useState<string>(
    "Check sole wear & box seal before COD refund release"
  );
  const [scoreResult, setScoreResult] = useState<ScoreResponse | null>(null);
  const [simResult, setSimResult] = useState<SimulateResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditRecord[]>([]);
  const [auditEndpointUsed, setAuditEndpointUsed] = useState<string>("none");
  const [loading, setLoading] = useState<boolean>(false);
  const [simStatus, setSimStatus] = useState<string>("Synced");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const simulateTimerRef = useRef<number | null>(null);

  const activeOrderId = customOrderId.trim() || selectedPreset.order_id;
  const safeOrderValue = Number(orderValue) || 0;
  const safeAvgOrderValue = Math.max(Number(avgOrderValue) || 1, 1);

  const currentForm: ScorePayload = {
    order_value: safeOrderValue,
    avg_order_value: safeAvgOrderValue,
    account_age_days: Number(accountAgeDays) || 0,
    return_rate_30d: Number(returnRate30d) || 0,
    total_orders: Math.max(1, Math.round(safeOrderValue / safeAvgOrderValue)),
    days_to_return: Number(daysToReturn) || 3,
    accounts_sharing_address: Number(accountsSharingAddress) || 0,
    is_weekend_order: isWeekendOrder,
    is_cod: isCod,
    is_high_risk_category: isHighRiskCategory,
  };

  const avgRiskScore = useMemo(() => {
    const scored = auditLogs.filter((r) => typeof r.risk_score === "number");
    if (scored.length === 0) return null;
    const sum = scored.reduce((acc, r) => acc + (r.risk_score ?? 0), 0);
    return (sum / scored.length).toFixed(2);
  }, [auditLogs]);

  function applyRowToForm(row: CsvCaseRow) {
    setSelectedPreset({ order_id: row.order_id });
    setCustomOrderId(row.order_id);
    setOrderValue(row.order_value);
    setAvgOrderValue(row.avg_order_value);
    setAccountAgeDays(row.account_age_days);
    setReturnRate30d(row.return_rate_30d);
    setDaysToReturn(row.days_to_return);
    setAccountsSharingAddress(row.accounts_sharing_address);
    setIsWeekendOrder(row.is_weekend_order);
    setIsCod(row.is_cod);
    setIsHighRiskCategory(row.is_high_risk_category);
    setErrorBanner(null);
  }

  async function loadAudit() {
    try {
      for (const path of AUDIT_ENDPOINTS) {
        const res = await fetch(`${API_BASE}${path}`);
        if (res.status === 404) continue;
        if (!res.ok) throw new Error(`Audit fetch failed (${res.status})`);
        const data = await res.json();
        const rows = Array.isArray(data) ? data : data.items ?? data.logs ?? [];
        setAuditLogs(rows);
        setAuditEndpointUsed(path);
        return;
      }
      setAuditLogs([]);
      setAuditEndpointUsed("not-configured (404)");
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to load audit log");
    }
  }

  async function scorePayload(orderId: string, payload: ScorePayload): Promise<ScoreResponse> {
    const res = await fetch(`${API_BASE}/score`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order_id: orderId,
        note: evidenceNote,
        low_threshold: lowThr,
        high_threshold: highThr,
        ...payload,
      }),
    });
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(`Score failed (${res.status}): ${detail || res.statusText}`);
    }
    return (await res.json()) as ScoreResponse;
  }

  async function handleScoreSingle() {
    setLoading(true);
    setErrorBanner(null);
    try {
      const result = await scorePayload(activeOrderId, { ...currentForm });
      setScoreResult(result);
      await loadAudit();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Scoring error");
    } finally {
      setLoading(false);
    }
  }

  function handleSimulateDebounced(next: {
    reviewCost?: number;
    fraudLoss?: number;
    lowThr?: number;
    highThr?: number;
  }) {
    const body = {
      review_cost: next.reviewCost ?? reviewCost,
      fraud_loss: next.fraudLoss ?? fraudLoss,
      low_threshold: next.lowThr ?? lowThr,
      high_threshold: next.highThr ?? highThr,
    };

    setSimStatus("Updating...");
    if (simulateTimerRef.current) {
      window.clearTimeout(simulateTimerRef.current);
    }
    simulateTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await fetch(`${API_BASE}/simulate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw new Error(`Simulate failed (${res.status})`);
        const data = (await res.json()) as SimulateResponse;
        setSimResult(data);
        setSimStatus("Synced");
      } catch (err) {
        setSimStatus("Error");
        setErrorBanner(err instanceof Error ? err.message : "Simulation error");
      }
    }, 250);
  }

  async function handleCsvUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    const text = await file.text();
    const parsed = parseCsvCases(text);
    if (parsed.length === 0) {
      setErrorBanner("CSV had no valid data rows or headers.");
      return;
    }
    setDatasetRows(parsed);
    applyRowToForm(parsed[0]);
  }

  useEffect(() => {
    void loadAudit();
    return () => {
      if (simulateTimerRef.current) window.clearTimeout(simulateTimerRef.current);
    };
  }, []);

  return (
    <div
      className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-slate-100"
      data-lang={lang}
    >
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5 pr-2">
              <span className="vr-live-dot h-2.5 w-2.5 rounded-full bg-emerald-400" />
              <span className="text-sm font-semibold tracking-tight text-white">Verity Risk</span>
            </div>

            <nav className="flex items-center rounded-xl border border-slate-800 bg-slate-900/90 p-1">
              <button
                type="button"
                onClick={() => setSlide("queue")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all duration-200 ${
                  slide === "queue"
                    ? "bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/30"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                01 · Detection & Queue
              </button>
              <button
                type="button"
                onClick={() => setSlide("audit")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-all duration-200 ${
                  slide === "audit"
                    ? "bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/30"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                02 · Systems & Audit
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-slate-400 sm:inline">
              API: <strong className="text-slate-200">127.0.0.1:8000</strong>
            </span>
            <button
              type="button"
              disabled={loading}
              onClick={handleScoreSingle}
              className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-slate-950 transition-all duration-200 hover:-translate-y-0.5 hover:bg-slate-100 active:translate-y-0 disabled:opacity-50"
            >
              {loading ? "Scoring..." : "Run Score"}
            </button>
          </div>
        </div>
        {loading && <div className="vr-progress-bar h-0.5 w-full bg-slate-800" />}
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-5 py-6">
        {errorBanner && (
          <div className="vr-enter flex items-center justify-between rounded-xl border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="ml-4 rounded-md border border-rose-400/30 px-2.5 py-1 text-xs font-medium hover:bg-rose-900/60"
            >
              Dismiss
            </button>
          </div>
        )}

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-700">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Active Case</p>
            <p className="mt-1 text-lg font-semibold text-white">{activeOrderId}</p>
          </div>
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-700">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Dataset Rows</p>
            <p className="mt-1 text-lg font-semibold text-white">{datasetRows.length}</p>
          </div>
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-700">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Avg Risk Score</p>
            <p className="mt-1 text-lg font-semibold text-amber-300">{avgRiskScore ?? "—"}</p>
          </div>
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-700">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Audit Entries</p>
            <p className="mt-1 text-lg font-semibold text-emerald-300">{auditLogs.length}</p>
          </div>
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-100 transition hover:border-emerald-400/60 hover:bg-slate-800">
              Upload CSV
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvUpload}
                className="hidden"
              />
            </label>
            <span className="text-xs text-slate-400">{csvFileName}</span>

            <select
              aria-label="Select dataset row"
              value={activeOrderId}
              onChange={(e) => {
                const found = datasetRows.find((r) => r.order_id === e.target.value);
                if (found) applyRowToForm(found);
              }}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none transition focus:border-emerald-400"
            >
              {datasetRows.map((row) => (
                <option key={row.order_id} value={row.order_id}>
                  {row.order_id} — ₹{row.order_value}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleScoreSingle}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-sm shadow-emerald-500/20 transition-all duration-200 hover:-translate-y-0.5 hover:bg-emerald-400 active:translate-y-0 disabled:opacity-50"
          >
            {loading ? "Scoring..." : "Score With XGBoost"}
          </button>
        </section>

        {slide === "queue" && (
          <div key="slide-queue" className="vr-enter space-y-5">
            <section className="grid gap-5 lg:grid-cols-3">
              <div className="space-y-3 rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Case Signals</h2>
                  {scoreResult && (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${decisionBadgeClass(
                        scoreResult.decision
                      )}`}
                    >
                      {scoreResult.decision} · {scoreResult.risk_score}
                    </span>
                  )}
                </div>

                <input
                  value={customOrderId}
                  onChange={(e) => setCustomOrderId(e.target.value)}
                  placeholder="Custom Order ID"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none transition focus:border-emerald-400"
                />

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <label className="text-slate-300">
                    Order (₹)
                    <input
                      type="number"
                      value={orderValue}
                      onChange={(e) => setOrderValue(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white outline-none focus:border-emerald-400"
                    />
                  </label>
                  <label className="text-slate-300">
                    Avg Ord (₹)
                    <input
                      type="number"
                      value={avgOrderValue}
                      onChange={(e) => setAvgOrderValue(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white outline-none focus:border-emerald-400"
                    />
                  </label>
                  <label className="text-slate-300">
                    Acct Age (d)
                    <input
                      type="number"
                      value={accountAgeDays}
                      onChange={(e) => setAccountAgeDays(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white outline-none focus:border-emerald-400"
                    />
                  </label>
                  <label className="text-slate-300">
                    30d Ret Rate
                    <input
                      type="number"
                      step="0.01"
                      value={returnRate30d}
                      onChange={(e) => setReturnRate30d(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white outline-none focus:border-emerald-400"
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4 lg:col-span-2">
                <InvestigationGraph form={currentForm} result={scoreResult} />
              </div>
            </section>

            <section className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Investigation Queue</h3>
                <span className="text-xs text-slate-400">Click any row to load signals</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-4">Order ID</th>
                      <th className="py-2 pr-4">Order Value</th>
                      <th className="py-2 pr-4">Acct Age</th>
                      <th className="py-2 pr-4">30d Return</th>
                      <th className="py-2">Payment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {datasetRows.map((row) => {
                      const isActive = row.order_id === activeOrderId;
                      return (
                        <tr
                          key={row.order_id}
                          onClick={() => applyRowToForm(row)}
                          className={`cursor-pointer border-b border-slate-800/60 transition-colors ${
                            isActive
                              ? "bg-emerald-500/10 text-emerald-200"
                              : "hover:bg-slate-800/50"
                          }`}
                        >
                          <td className="py-2.5 pr-4 font-medium">{row.order_id}</td>
                          <td className="py-2.5 pr-4">₹{row.order_value.toLocaleString()}</td>
                          <td className="py-2.5 pr-4">{row.account_age_days}d</td>
                          <td className="py-2.5 pr-4">
                            {Math.round(row.return_rate_30d * 100)}%
                          </td>
                          <td className="py-2.5">{row.is_cod ? "COD" : "Prepaid"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {slide === "audit" && (
          <div key="slide-audit" className="vr-enter space-y-5">
            <section className="grid gap-4 rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="col-span-full flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span className="font-semibold text-white">ROI & Threshold Simulation</span>
                <div className="flex items-center gap-3">
                  {simResult && (
                    <span className="text-emerald-300">
                      Est. Savings: <strong>₹{simResult.estimated_savings.toLocaleString()}</strong>
                    </span>
                  )}
                  <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-emerald-300">
                    {simStatus}
                  </span>
                </div>
              </div>

              <label className="text-xs text-slate-300">
                Review Cost: <strong className="text-white">₹{reviewCost}</strong>
                <input
                  type="range"
                  min={10}
                  max={500}
                  value={reviewCost}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setReviewCost(v);
                    handleSimulateDebounced({ reviewCost: v });
                  }}
                  className="mt-2 w-full accent-emerald-400"
                />
              </label>

              <label className="text-xs text-slate-300">
                Fraud Loss: <strong className="text-white">₹{fraudLoss}</strong>
                <input
                  type="range"
                  min={200}
                  max={10000}
                  step={100}
                  value={fraudLoss}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setFraudLoss(v);
                    handleSimulateDebounced({ fraudLoss: v });
                  }}
                  className="mt-2 w-full accent-emerald-400"
                />
              </label>

              <label className="text-xs text-slate-300">
                Low Thr: <strong className="text-white">{lowThr}</strong>
                <input
                  type="range"
                  min={0.05}
                  max={0.6}
                  step={0.05}
                  value={lowThr}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setLowThr(v);
                    handleSimulateDebounced({ lowThr: v });
                  }}
                  className="mt-2 w-full accent-emerald-400"
                />
              </label>

              <label className="text-xs text-slate-300">
                High Thr: <strong className="text-white">{highThr}</strong>
                <input
                  type="range"
                  min={0.4}
                  max={0.95}
                  step={0.05}
                  value={highThr}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setHighThr(v);
                    handleSimulateDebounced({ highThr: v });
                  }}
                  className="mt-2 w-full accent-emerald-400"
                />
              </label>
            </section>

            <section className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span className="font-semibold text-white">
                  Audit Log (SQLite) — {auditLogs.length} records
                </span>
                <span>Source: {auditEndpointUsed}</span>
              </div>

              <textarea
                value={evidenceNote}
                onChange={(e) => setEvidenceNote(e.target.value)}
                rows={2}
                className="mb-4 w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-slate-100 outline-none focus:border-emerald-400"
              />

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-4">Time</th>
                      <th className="py-2 pr-4">Order ID</th>
                      <th className="py-2 pr-4">Model</th>
                      <th className="py-2 pr-4">Value</th>
                      <th className="py-2 pr-4">Score</th>
                      <th className="py-2">Decision</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.map((row, idx) => (
                      <tr
                        key={row.id ?? `${row.order_id}-${idx}`}
                        className="border-b border-slate-800/60 transition-colors hover:bg-slate-800/40"
                      >
                        <td className="py-2.5 pr-4 text-slate-400">{row.timestamp ?? "-"}</td>
                        <td className="py-2.5 pr-4 font-medium text-white">
                          {row.order_id ?? "-"}
                        </td>
                        <td className="py-2.5 pr-4 text-slate-300">{row.model ?? "XGBoost"}</td>
                        <td className="py-2.5 pr-4">₹{row.order_value ?? 0}</td>
                        <td className="py-2.5 pr-4 font-semibold text-amber-300">
                          {row.risk_score ?? "-"}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${decisionBadgeClass(
                              row.decision
                            )}`}
                          >
                            {row.decision ?? "-"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
