/** Consistent, light iOS-style pull-to-refresh settings across every page. */
export function pullRefreshSettings(_pathname: string) {
  return {
    threshold: 72,
    resistance: 120,
    topTolerance: 4,
  };
}