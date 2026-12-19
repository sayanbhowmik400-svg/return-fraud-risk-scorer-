const API_BASE = import.meta.env.VITE_RISK_API_URL ?? "http://localhost:8000";

export interface ScorePayload {
  account_age_days: number;
  total_orders: number;
  avg_order_value: number;
  order_value: number;
  return_rate_30d: number;
  days_to_return: number;
  is_cod: number;
  is_high_risk_category: number;
  accounts_sharing_address: number;
  is_weekend_order: number;
}

export interface ScoreResponse {
  model_version: string;
  risk_score: number;
  decision: "AUTO_APPROVE" | "MANUAL_REVIEW" | "STRICT_PICKUP_QC";
  basket_ratio: number;
  reasons: { feature: string; impact: number; direction: string }[];
}

export interface SimulateResponse {
  auto_approve_count: number;
  manual_review_count: number;
  strict_qc_count: number;
  net_savings: number;
}

export interface AuditLogRow {
  timestamp: string;
  model_version: string;
  order_value: number;
  risk_score: number;
  decision: string;
  reasons: string;
}

export interface DriftResponse {
  status: string;
  recent_order_value_mean?: number;
  baseline_order_value_mean: number;
  ratio?: number;
}

export async function scoreReturn(payload: ScorePayload): Promise<ScoreResponse> {
  const res = await fetch(`${API_BASE}/score`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Score failed: ${res.status}`);
  return res.json();
}

export async function simulateRoi(params: {
  review_cost: number;
  fraud_loss: number;
  low_thr: number;
  high_thr: number;
}): Promise<SimulateResponse> {
  const res = await fetch(`${API_BASE}/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error(`Simulate failed: ${res.status}`);
  return res.json();
}

export async function fetchAuditLogs(limit = 20): Promise<AuditLogRow[]> {
  const res = await fetch(`${API_BASE}/audit-logs?limit=${limit}`);
  if (!res.ok) throw new Error(`Audit log fetch failed: ${res.status}`);
  return res.json();
}

export async function fetchDrift(): Promise<DriftResponse> {
  const res = await fetch(`${API_BASE}/drift`);
  if (!res.ok) throw new Error(`Drift fetch failed: ${res.status}`);
  return res.json();
}
