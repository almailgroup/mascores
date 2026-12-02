/** Match pages use a lighter pull; other pages keep their existing gesture. */
export function pullRefreshSettings(pathname: string) {
  const matchPage = /^\/matches\/[^/]+\/?$/.test(pathname);
  return {
    threshold: matchPage ? 90 : 180,
    resistance: matchPage ? 140 : 230,
    topTolerance: matchPage ? 2 : 0,
  };
}