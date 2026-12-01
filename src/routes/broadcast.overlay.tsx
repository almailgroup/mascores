import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { BroadcastStage } from "@/components/broadcast/BroadcastStage";
import {
  createDefaultStudioState,
  parseStudioOverlayParams,
  sanitizeStudioState,
  STUDIO_STORAGE_KEY,
  type BroadcastStudioState,
  type StudioBroadcastMessage,
} from "@/lib/broadcast-studio";
import { createStudioAccess, verifyStudioAccess } from "@/lib/broadcast-studio.functions";

export const Route = createFileRoute("/broadcast/overlay")({
  head: () => ({
    meta: [
      { title: "Broadcast Output — MaScores" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "description", content: "Transparent OBS Browser Source output for MaScores Broadcast Studio." },
      { property: "og:title", content: "Broadcast Output — MaScores" },
      { property: "og:description", content: "Transparent OBS Browser Source output for MaScores Broadcast Studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BroadcastOverlayOutputPage,
});

function BroadcastOverlayOutputPage() {
  const { user, loading: authLoading } = useAuth();
  const verifyFn = useServerFn(verifyStudioAccess);
  const createFn = useServerFn(createStudioAccess);

  const initialParams = useMemo(
    () => parseStudioOverlayParams(typeof window !== "undefined" ? window.location.search : ""),
    [],
  );

  const [access, setAccess] = useState<{
    status: "checking" | "allowed" | "denied";
    channelKey: string | null;
    allowSponsor: boolean;
  }>({ status: "checking", channelKey: null, allowSponsor: false });

  const [state, setState] = useState<BroadcastStudioState>(() => ({
    ...createDefaultStudioState(initialParams.sessionId),
    format: initialParams.format,
    lang: initialParams.lang,
    backdrop: initialParams.backdrop,
  }));

  /* Hydrate from same-browser studio storage if available */
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STUDIO_STORAGE_KEY);
      if (saved) {
        const parsed = sanitizeStudioState(JSON.parse(saved));
        setState({
          ...parsed,
          format: initialParams.format,
          lang: initialParams.lang,
          backdrop: initialParams.backdrop,
        });
      }
    } catch {
      // Ignore storage errors in sandboxed OBS contexts.
    }
  }, [initialParams.format, initialParams.lang, initialParams.backdrop]);

  /* Authorize signed OBS token or admin session */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (initialParams.token) {
        try {
          const res = await verifyFn({ data: { sessionId: initialParams.sessionId, token: initialParams.token } });
          if (!cancelled && res.valid) {
            setAccess({ status: "allowed", channelKey: res.channelKey, allowSponsor: res.allowSponsor });
            return;
          }
        } catch {
          // Fall through to admin session check.
        }
      }
      if (authLoading) return;
      if (!user) {
        if (!cancelled) setAccess({ status: "denied", channelKey: null, allowSponsor: false });
        return;
      }
      try {
        const res = await createFn({ data: { sessionId: initialParams.sessionId } });
        if (!cancelled) setAccess({ status: "allowed", channelKey: res.channelKey, allowSponsor: res.allowSponsor });
      } catch {
        if (!cancelled) setAccess({ status: "denied", channelKey: null, allowSponsor: false });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialParams.sessionId, initialParams.token, user, authLoading, verifyFn, createFn]);

  const allowed = access.status === "allowed";

  /* Toggle transparent alpha channel on html/body for OBS Browser Source */
  useEffect(() => {
    if (!allowed || initialParams.backdrop !== "transparent") {
      document.documentElement.classList.remove("broadcast-overlay-transparent");
      document.body.classList.remove("broadcast-overlay-transparent");
      return;
    }
    document.documentElement.classList.add("broadcast-overlay-transparent");
    document.body.classList.add("broadcast-overlay-transparent");
    return () => {
      document.documentElement.classList.remove("broadcast-overlay-transparent");
      document.body.classList.remove("broadcast-overlay-transparent");
    };
  }, [allowed, initialParams.backdrop]);

  /* Listen for live studio updates via Realtime */
  useEffect(() => {
    if (!allowed || !access.channelKey) return;
    const channel = supabase.channel(`studio-broadcast:${initialParams.sessionId}:${access.channelKey}`);
    channel.on("broadcast", { event: "studio" }, ({ payload }) => {
      const msg = payload as StudioBroadcastMessage | undefined;
      if (msg?.kind === "state" && msg.state) {
        const clean = sanitizeStudioState(msg.state);
        setState({
          ...clean,
          backdrop: initialParams.backdrop === "transparent" ? "transparent" : clean.backdrop,
        });
      }
    });
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        void channel.send({
          type: "broadcast",
          event: "studio",
          payload: { kind: "sync_request" } satisfies StudioBroadcastMessage,
        });
      }
    });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [allowed, access.channelKey, initialParams.sessionId, initialParams.backdrop]);

  if (access.status === "checking") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="max-w-md rounded-2xl border border-border bg-card p-6 text-center">
          <Lock className="mx-auto h-8 w-8 text-muted-foreground" />
          <h1 className="mt-3 text-lg font-bold">Broadcast Output Restricted</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Open this output from the Admin Broadcast Studio or use your generated private OBS link.
          </p>
          <Link to="/admin/broadcast" className="mt-4 inline-flex rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">
            Open Broadcast Studio
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen items-center justify-center overflow-hidden">
      <BroadcastStage
        state={state}
        allowSponsor={access.allowSponsor}
        forceBackdrop={initialParams.backdrop}
        className="h-full w-full"
      />
    </div>
  );
}