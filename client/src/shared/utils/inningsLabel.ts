/**
 * The demo match loops forever, so the stored innings number keeps rising (1, 2, 3, …).
 * Fans see it as a numbered match with a first and second innings instead.
 */
export function matchRound(innings: number): number {
  return Math.ceil(innings / 2);
}

export function inningsOrdinal(innings: number): string {
  return innings % 2 === 1 ? '1st innings' : '2nd innings';
}

/** "Match 10 · 2nd innings" */
export function inningsLabel(innings: number): string {
  return `Match ${matchRound(innings)} · ${inningsOrdinal(innings)}`;
}
