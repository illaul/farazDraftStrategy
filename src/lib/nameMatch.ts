/** Shared fuzzy name-matching used to link third-party names (sportsbook
 * outcome names, analyst display names) to our roster's player/expert names. */

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.'-]/g, "")
    .replace(/\s+jr$|\s+sr$|\s+ii+$/i, "")
    .trim();
}

/** Best-effort match between two names (exact, or one containing the other). */
export function matchesPlayerName(nameA: string, nameB: string): boolean {
  const a = normalizeName(nameA);
  const b = normalizeName(nameB);
  return a === b || a.includes(b) || b.includes(a);
}
