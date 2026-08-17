import { NavLink, Route, Routes } from "react-router-dom";
import { useDraftData } from "./hooks/useDraftData";
import { useWeeklyProps } from "./hooks/useWeeklyProps";
import { DraftBoard } from "./pages/DraftBoard";
import { PlayerDetail } from "./pages/PlayerDetail";
import { ManualLines } from "./pages/ManualLines";
import { WeeklyProps } from "./pages/WeeklyProps";
import { Settings } from "./pages/Settings";

const NAV_ITEMS = [
  { to: "/", label: "Draft Board", end: true },
  { to: "/weekly-props", label: "Weekly Props", end: false },
  { to: "/manual-lines", label: "Manual Lines", end: false },
  { to: "/settings", label: "Settings", end: false },
];

export default function App() {
  const data = useDraftData();
  const weeklyData = useWeeklyProps();

  return (
    <div className="min-h-full">
      <header className="border-b border-vegas-border bg-vegas-panel">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white">
              Vegas<span className="text-vegas-gold">Draft</span>
            </h1>
            <p className="text-xs text-[#898781]">Analyst consensus vs. Vegas odds -- 12-team, $200 auction</p>
          </div>
          <nav className="flex gap-1">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive ? "bg-vegas-gold text-vegas-dark" : "text-[#c3c2b7] hover:bg-white/10"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <Routes>
          <Route path="/" element={<DraftBoard data={data} />} />
          <Route path="/player/:id" element={<PlayerDetail data={data} />} />
          <Route path="/weekly-props" element={<WeeklyProps data={weeklyData} />} />
          <Route path="/manual-lines" element={<ManualLines data={data} />} />
          <Route path="/settings" element={<Settings data={data} />} />
        </Routes>
      </main>
    </div>
  );
}
