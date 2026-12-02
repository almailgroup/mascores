import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

type AuthSnapshot = { session: Session | null; user: User | null; loading: boolean };

let snapshot: AuthSnapshot = { session: null, user: null, loading: true };
const listeners = new Set<(next: AuthSnapshot) => void>();
let started = false;

function emit(next: AuthSnapshot) {
  snapshot = next;
  for (const listener of listeners) listener(next);
}

function ensureAuthStarted() {
  if (started || typeof window === "undefined") return;
  started = true;
  supabase.auth.onAuthStateChange((_event, s) => {
    emit({ session: s, user: s?.user ?? null, loading: false });
  });
  void supabase.auth.getSession().then(({ data }) => {
    emit({ session: data.session, user: data.session?.user ?? null, loading: false });
  }).catch(() => {
    emit({ session: null, user: null, loading: false });
  });
}

export function useAuth() {
  const [state, setState] = useState<AuthSnapshot>(() => snapshot);

  useEffect(() => {
    listeners.add(setState);
    ensureAuthStarted();
    setState(snapshot);
    return () => { listeners.delete(setState); };
  }, []);

  return state;
}