/** Android system back should leave the app from Home instead of replaying old WebView history. */
export function shouldMinimizeForAndroidBack(pathname: string, canGoBack: boolean) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  return normalized === "/" || !canGoBack;
}
