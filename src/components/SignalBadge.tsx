import type { DraftEdge } from "../types";

const STYLES: Record<DraftEdge["signal"], { label: string; className: string }> = {
  "strong-buy": { label: "Strong Buy", className: "bg-[#0ca30c]/20 text-[#3ddc3d] ring-1 ring-[#0ca30c]/40" },
  buy: { label: "Buy", className: "bg-[#0ca30c]/10 text-[#7fe07f] ring-1 ring-[#0ca30c]/25" },
  neutral: { label: "Neutral", className: "bg-white/5 text-[#898781] ring-1 ring-white/10" },
  fade: { label: "Fade", className: "bg-[#d03b3b]/10 text-[#f29a9a] ring-1 ring-[#d03b3b]/25" },
  "strong-fade": { label: "Strong Fade", className: "bg-[#d03b3b]/20 text-[#ff8080] ring-1 ring-[#d03b3b]/40" },
};

export function SignalBadge({ signal, hasData }: { signal: DraftEdge["signal"]; hasData: boolean }) {
  const style = STYLES[signal];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${style.className}`}
      title={hasData ? undefined : "No Vegas data matched for this player yet"}
    >
      {style.label}
      {!hasData && <span className="opacity-60">·no data</span>}
    </span>
  );
}
