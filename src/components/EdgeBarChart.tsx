import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface EdgeBarDatum {
  id: string;
  name: string;
  position: string;
  dollarEdge: number;
}

const POSITIVE = "#3987e5"; // diverging pole: Vegas values them ABOVE analyst consensus
const NEGATIVE = "#e66767"; // diverging pole: Vegas values them BELOW analyst consensus
const GRID = "#2c2c2a";
const MUTED = "#898781";

function EdgeTooltip({ active, payload }: { active?: boolean; payload?: { payload: EdgeBarDatum }[] }) {
  if (!active || !payload || payload.length === 0) return null;
  const d = payload[0].payload;
  const sign = d.dollarEdge >= 0 ? "+" : "";
  return (
    <div className="rounded-lg border border-vegas-border bg-vegas-panel px-3 py-2 text-xs shadow-lg">
      <div className="font-semibold text-white">
        {d.name} <span className="text-[#898781]">({d.position})</span>
      </div>
      <div className="mt-1" style={{ color: d.dollarEdge >= 0 ? POSITIVE : NEGATIVE }}>
        {sign}
        {d.dollarEdge} vs analyst value
      </div>
    </div>
  );
}

export function EdgeBarChart({ data }: { data: EdgeBarDatum[] }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(280, data.length * 28)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 4 }}>
        <XAxis
          type="number"
          stroke={MUTED}
          tick={{ fill: MUTED, fontSize: 11 }}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          tickFormatter={(v) => `$${v}`}
        />
        <YAxis
          type="category"
          dataKey="name"
          width={140}
          stroke={MUTED}
          tick={{ fill: "#e6edf7", fontSize: 12 }}
          tickLine={false}
          axisLine={{ stroke: GRID }}
        />
        <Tooltip content={<EdgeTooltip />} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
        <Bar dataKey="dollarEdge" radius={[4, 4, 4, 4]} maxBarSize={16}>
          {data.map((d) => (
            <Cell key={d.id} fill={d.dollarEdge >= 0 ? POSITIVE : NEGATIVE} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
