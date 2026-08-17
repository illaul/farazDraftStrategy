const STORAGE_KEY = "vegas-draft:odds-api-key:v1";

/** The Odds API key: prefers a .env.local build-time value, falls back to a
 * browser-only key entered in Settings (never committed to the repo either way). */
export function getOddsApiKey(): string {
  const envKey = import.meta.env.VITE_ODDS_API_KEY as string | undefined;
  if (envKey) return envKey;
  return localStorage.getItem(STORAGE_KEY) ?? "";
}

export function setOddsApiKey(key: string): void {
  if (key) localStorage.setItem(STORAGE_KEY, key);
  else localStorage.removeItem(STORAGE_KEY);
}

export function hasEnvApiKey(): boolean {
  return Boolean(import.meta.env.VITE_ODDS_API_KEY);
}
