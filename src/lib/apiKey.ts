const ODDS_STORAGE_KEY = "vegas-draft:odds-api-key:v1";
const FANTASYPROS_STORAGE_KEY = "vegas-draft:fantasypros-api-key:v1";

/** The Odds API key: prefers a .env.local build-time value, falls back to a
 * browser-only key entered in Settings (never committed to the repo either way). */
export function getOddsApiKey(): string {
  const envKey = import.meta.env.VITE_ODDS_API_KEY as string | undefined;
  if (envKey) return envKey;
  return localStorage.getItem(ODDS_STORAGE_KEY) ?? "";
}

export function setOddsApiKey(key: string): void {
  if (key) localStorage.setItem(ODDS_STORAGE_KEY, key);
  else localStorage.removeItem(ODDS_STORAGE_KEY);
}

export function hasEnvApiKey(): boolean {
  return Boolean(import.meta.env.VITE_ODDS_API_KEY);
}

/** FantasyPros API key: same precedence as the Odds key -- .env.local first,
 * then a browser-only key entered in Settings. */
export function getFantasyProsApiKey(): string {
  const envKey = import.meta.env.VITE_FANTASYPROS_API_KEY as string | undefined;
  if (envKey) return envKey;
  return localStorage.getItem(FANTASYPROS_STORAGE_KEY) ?? "";
}

export function setFantasyProsApiKey(key: string): void {
  if (key) localStorage.setItem(FANTASYPROS_STORAGE_KEY, key);
  else localStorage.removeItem(FANTASYPROS_STORAGE_KEY);
}

export function hasEnvFantasyProsApiKey(): boolean {
  return Boolean(import.meta.env.VITE_FANTASYPROS_API_KEY);
}
