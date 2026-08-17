import type { Player } from "../types";

/** Marks only real (MyFantasyLeague AAV) values -- "modeled" is the
 * unmarked default, so today's all-modeled state doesn't get cluttered and
 * real data becomes visible as it appears. */
export function AuctionValueSourceBadge({ source }: { source: Player["auctionValueSource"] }) {
  if (source !== "real-mfl") return null;
  return (
    <span
      className="ml-1.5 inline-flex items-center rounded px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#3ddc3d] ring-1 ring-[#0ca30c]/30"
      title="Real MyFantasyLeague crowd auction value (AAV), not a modeled estimate"
    >
      real
    </span>
  );
}
