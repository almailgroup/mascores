import { supabase } from "@/integrations/supabase/client";

/** Pages where admins work on hidden tournaments; everywhere else is the public app. */
export function isAdminAreaPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/") || pathname.startsWith("/adminrabta") || pathname.startsWith("/secretadminsafha");
}

let adminView: boolean | null = null;

/**
 * Outside the admin area every read is marked as a public view, so the database hides
 * hidden tournaments from admins too. Non-admins never see them, with or without the mark.
 * Returns true when the view changed.
 */
export function applyAdminView(pathname: string): boolean {
  const next = isAdminAreaPath(pathname);
  if (next === adminView) return false;
  const changed = adminView !== null;
  adminView = next;
  const headers = (supabase as unknown as { rest: { headers: Headers } }).rest.headers;
  if (next) headers.delete("x-mas-view");
  else headers.set("x-mas-view", "public");
  return changed;
}
