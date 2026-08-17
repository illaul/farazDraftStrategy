import { DEFAULT_LEAGUE_SETTINGS, type LeagueSettings } from "../types";

const STORAGE_KEY = "vegas-draft:league-settings:v1";

export function loadLeagueSettings(): LeagueSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LEAGUE_SETTINGS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_LEAGUE_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_LEAGUE_SETTINGS;
  }
}

export function saveLeagueSettings(settings: LeagueSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}
