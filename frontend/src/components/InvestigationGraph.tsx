import { ScorePayload, ScoreResponse } from "../services/riskApi";

interface Props {
  form: ScorePayload;
  result: ScoreResponse | null;
}

export function InvestigationGraph({ form, result }: Props) {
  const sharedAlert = form.accounts_sharing_address > 1;
  const highRisk = (result?.risk_score ?? 0.72) >= 0.7;
  const edgeStroke = highRisk ? "#DE7D0A" : "#919668";

  return (
    <div className="rounded-xl border border-[#3A5651] bg-[#0C1D1A] p-4 animate-panel-enter">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#E6EFEF]">
            Connected Return Network
          </h3>
          <p className="text-xs text-[#BEBCC2]">
            Linked account, shared address, payment rail, and return window
          </p>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 font-mono text-xs ${
            sharedAlert
              ? "border-[#DE7D0A]/50 bg-[#A56712]/20 text-[#DE7D0A]"
              : "border-[#919668]/50 bg-[#919668]/15 text-[#C4D8DA]"
          }`}
        >
          {sharedAlert ? `${form.accounts_sharing_address} Linked Accts` : "Isolated Addr"}
        </span>
      </div>

      <svg viewBox="0 0 560 190" className="w-full rounded-lg border border-[#3A5651]/60 bg-[#040F0D] p-2">
        <line x1="185" y1="60" x2="215" y2="95" stroke={edgeStroke} strokeWidth="2" className="animate-graph-flow" />
        <line x1="185" y1="140" x2="215" y2="95" stroke={sharedAlert ? "#DE7D0A" : "#3A5651"} strokeWidth="2" className="animate-graph-flow" />
        <line x1="345" y1="95" x2="395" y2="60" stroke="#C4D8DA" strokeWidth="1.5" strokeDasharray="4 4" />
        <line x1="345" y1="95" x2="395" y2="140" stroke={edgeStroke} strokeWidth="2" />

        <g transform="translate(35,34)">
          <rect width="150" height="52" rx="8" fill="#142B27" stroke="#3A5651" />
          <text x="14" y="22" fill="#C4D8DA" fontSize="11" fontWeight="600">ACCOUNT</text>
          <text x="14" y="40" fill="#E6EFEF" fontSize="12" className="font-mono">
            {form.account_age_days}d · {form.total_orders} ord
          </text>
        </g>

        <g transform="translate(35,114)">
          <rect width="150" height="52" rx="8" fill="#142B27" stroke={sharedAlert ? "#DE7D0A" : "#3A5651"} />
          <text x="14" y="22" fill="#BEBCC2" fontSize="11" fontWeight="600">ADDRESS RING</text>
          <text x="14" y="40" fill="#E6EFEF" fontSize="12" className="font-mono">
            {form.accounts_sharing_address} accounts
          </text>
        </g>

        <g transform="translate(215,66)">
          <rect width="130" height="58" rx="8" fill="#142B27" stroke={edgeStroke} strokeWidth="1.5" />
          <text x="14" y="24" fill="#DE7D0A" fontSize="11" fontWeight="600">RETURN CASE</text>
          <text x="14" y="44" fill="#E6EFEF" fontSize="13" className="font-mono">
            ₹{form.order_value.toLocaleString()}
          </text>
        </g>

        <g transform="translate(395,34)">
          <rect width="140" height="52" rx="8" fill="#142B27" stroke="#3A5651" />
          <text x="14" y="22" fill="#C4D8DA" fontSize="11" fontWeight="600">PAYMENT RAIL</text>
          <text x="14" y="40" fill="#E6EFEF" fontSize="12" className="font-mono">
            {form.is_cod ? "COD · High" : "Prepaid · Low"}
          </text>
        </g>

        <g transform="translate(395,114)">
          <rect width="140" height="52" rx="8" fill="#142B27" stroke="#3A5651" />
          <text x="14" y="22" fill="#919668" fontSize="11" fontWeight="600">RETURN WINDOW</text>
          <text x="14" y="40" fill="#E6EFEF" fontSize="12" className="font-mono">
            {form.days_to_return}d · {(form.return_rate_30d * 100).toFixed(0)}% 30d
          </text>
        </g>
      </svg>
    </div>
  );
}
