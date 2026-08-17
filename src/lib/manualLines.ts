import type { ManualLine, ManualStatType } from "../types";

const STORAGE_KEY = "vegas-draft:manual-lines:v1";

export function loadManualLines(): ManualLine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveManualLines(lines: ManualLine[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
}

export function upsertManualLine(
  input: Omit<ManualLine, "id" | "updatedAt"> & { id?: string },
): ManualLine[] {
  const lines = loadManualLines();
  const id = input.id ?? crypto.randomUUID();
  const next: ManualLine = { ...input, id, updatedAt: new Date().toISOString() };
  const existingIdx = lines.findIndex((l) => l.id === id);
  if (existingIdx >= 0) {
    lines[existingIdx] = next;
  } else {
    lines.push(next);
  }
  saveManualLines(lines);
  return lines;
}

export function deleteManualLine(id: string): ManualLine[] {
  const lines = loadManualLines().filter((l) => l.id !== id);
  saveManualLines(lines);
  return lines;
}

export const MANUAL_STAT_LABELS: Record<ManualStatType, string> = {
  passing_yards: "Passing Yards (season O/U)",
  passing_tds: "Passing TDs (season O/U)",
  rushing_yards: "Rushing Yards (season O/U)",
  rushing_tds: "Rushing TDs (season O/U)",
  receiving_yards: "Receiving Yards (season O/U)",
  receiving_tds: "Receiving TDs (season O/U)",
  receptions: "Receptions (season O/U)",
};

/** Reasonable position -> relevant stat types, used to filter the entry form. */
export const STAT_TYPES_BY_POSITION: Record<string, ManualStatType[]> = {
  QB: ["passing_yards", "passing_tds", "rushing_yards", "rushing_tds"],
  RB: ["rushing_yards", "rushing_tds", "receiving_yards", "receiving_tds", "receptions"],
  WR: ["receiving_yards", "receiving_tds", "receptions", "rushing_yards"],
  TE: ["receiving_yards", "receiving_tds", "receptions"],
};
