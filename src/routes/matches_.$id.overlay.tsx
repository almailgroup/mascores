import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Lock } from "lucide-react";
import { supabase, type MatchEvent, type Player, type Team } from "@/lib/db";
import { useRealtime } from "@/lib/realtime";
import { useAuth } from "@/hooks/use-auth";
import { displayShortName } from "@/lib/short-name";
import {
  isPopupEventType,
  parseBroadcastOverlayParams,
  type BroadcastConfig,
  type BroadcastControlMessage,
  type BroadcastEventPopup,
} from "@/lib/broadcast-overlay";
import { createBroadcastOverlayAccess, verifyBroadcastOverlayAccess } from "@/lib/broadcast-overlay.functions";
import { BroadcastOverlayCanvas, type OverlayMatchData } from "@/components/broadcast-overlay-canvas";
import type { OverlayLineupRow, OverlayStatRow } from "@/components/broadcast-overlay-cards";

export const Route = createFileRoute("/matches_/$id/overlay")({
  head: () => ({
    meta: [
      { title: "Broadcast Overlay — MaScores" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "description", content: "Admin-only live match scoreboard overlay for MaScores broadcasts." },
      { property: "og:title", content: "Broadcast Overlay — MaScores" },
      { property: "og:description", content: "Admin-only live match scoreboard overlay for MaScores broadcasts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MatchOverlayPage,
});

type EventWithMeta = MatchEvent & {
  player: Pick<Player, "id" | "name" | "name_ar" | "short_name" | "short_name_ar" | "photo_url"> | null;
  team: Pick<Team, "id" | "name" | "name_ar" | "logo_url"> | null;
  assister: Pick<Player, "id" | "name" | "name_ar" | "short_name" | "short_name_ar"> | null;
  sub_out: Pick<Player, "id" | "name" | "name_ar" | "short_name" | "short_name_ar"> | null;
};

function MatchOverlayPage() {
  const { id } = Route.useParams();
  const { user, loading: authLoading } = useAuth();
  const verifyAccess = useServerFn(verifyBroadcastOverlayAccess);
  const createAccess = useServerFn(createBroadcastOverlayAccess);

  const initial = useMemo(
    () => parseBroadcastOverlayParams(typeof window !== "undefined" ? window.location.search : ""),
    [],
  );
  const [config, setConfig] = useState<BroadcastConfig>(initial.config);
  const [popup, setPopup] = useState<BroadcastEventPopup | null>(null);
  const popupTimerRef = useRef<number | null>(null);

  const [access, setAccess] = useState<{
    status: "checking" | "allowed" | "denied";
    channelKey: string | null;
    allowSponsor: boolean;
  }>({ status: "checking", channelKey: null, allowSponsor: false });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (initial.token) {
        try {
          const res = await verifyAccess({ data: { matchId: id, token: initial.token } });
          if (!cancelled && res.valid) {
            setAccess({ status: "allowed", channelKey: res.channelKey, allowSponsor: res.allowSponsor });
            return;
          }
        } catch {
          // Fall through to admin session check if token failed.
        }
      }
      if (authLoading) return;
      if (!user) {
        if (!cancelled) setAccess({ status: "denied", channelKey: null, allowSponsor: false });
        return;
      }
      try {
        const res = await createAccess({ data: { matchId: id } });
        if (!cancelled) setAccess({ status: "allowed", channelKey: res.channelKey, allowSponsor: res.allowSponsor });
      } catch {
        if (!cancelled) setAccess({ status: "denied", channelKey: null, allowSponsor: false });
      }
    })();
    return () => { cancelled = true; };
  }, [id, initial.token, user, authLoading, verifyAccess, createAccess]);

  const allowed = access.status === "allowed";

  useEffect(() => {
    if (!allowed || config.backdrop !== "transparent") {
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
  }, [allowed, config.backdrop]);

  const triggerPopup = (next: BroadcastEventPopup) => {
    setPopup(next);
    if (popupTimerRef.current) window.clearTimeout(popupTimerRef.current);
    popupTimerRef.current = window.setTimeout(() => setPopup(null), 8500);
  };

  useEffect(() => () => { if (popupTimerRef.current) window.clearTimeout(popupTimerRef.current); }, []);

  useEffect(() => {
    if (!allowed || !access.channelKey) return;
    const channel = supabase.channel(`broadcast-ctrl:${id}:${access.channelKey}`);
    channel.on("broadcast", { event: "control" }, ({ payload }) => {
      const msg = payload as BroadcastControlMessage | undefined;
      if (!msg) return;
      if (msg.kind === "config") setConfig((prev) => ({ ...prev, ...msg.config }));
      else if (msg.kind === "popup") triggerPopup(msg.popup);
      else if (msg.kind === "clear_popup") setPopup(null);
    });
    channel.subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [allowed, access.channelKey, id]);

  useRealtime(["matches", "match_events", "match_lineups", "match_stats"]);

  const matchQ = useQuery({
    enabled: allowed,
    queryKey: ["overlay-match", id],
    queryFn: async () => {
      const { data } = await supabase
        .from("matches")
        .select("*, home:home_team_id(id,name,name_ar,short_name,logo_url), away:away_team_id(id,name,name_ar,short_name,logo_url), competition:competition_id(id,name,name_ar,logo_url)")
        .eq("id", id)
        .maybeSingle();
      return data as unknown as OverlayMatchData | null;
    },
  });

  const eventsQ = useQuery({
    enabled: allowed,
    queryKey: ["overlay-events", id],
    queryFn: async () => {
      const { data } = await supabase
        .from("match_events")
        .select("*, player:player_id(id,name,name_ar,short_name,short_name_ar,photo_url), team:team_id(id,name,name_ar,logo_url), assister:assist_player_id(id,name,name_ar,short_name,short_name_ar), sub_out:sub_out_player_id(id,name,name_ar,short_name,short_name_ar)")
        .eq("match_id", id)
        .order("minute")
        .order("extra")
        .order("id");
      return (data ?? []) as unknown as EventWithMeta[];
    },
  });

  const lineupsQ = useQuery({
    enabled: allowed,
    queryKey: ["overlay-lineups", id],
    queryFn: async () => {
      const { data } = await supabase
        .from("match_lineups")
        .select("*, player:player_id(id,name,name_ar,short_name,short_name_ar,shirt_number,position,photo_url,is_temporary)")
        .eq("match_id", id);
      return (data ?? []) as unknown as OverlayLineupRow[];
    },
  });

  const statsQ = useQuery({
    enabled: allowed,
    queryKey: ["overlay-stats", id],
    queryFn: async () => {
      const { data } = await supabase.from("match_stats").select("id,label,home_value,away_value").eq("match_id", id).order("sort_order");
      return (data ?? []) as OverlayStatRow[];
    },
  });

  const coachesQ = useQuery({
    enabled: allowed && !!matchQ.data && (!!matchQ.data.home_coach_id || !!matchQ.data.away_coach_id),
    queryKey: ["overlay-coaches", matchQ.data?.home_coach_id, matchQ.data?.away_coach_id],
    queryFn: async () => {
      const ids = [matchQ.data?.home_coach_id, matchQ.data?.away_coach_id].filter((v): v is string => Boolean(v));
      const { data } = await supabase.from("coaches").select("id,name").in("id", ids);
      const map = new Map((data ?? []).map((c) => [c.id, c.name]));
      return {
        home: matchQ.data?.home_coach_id ? map.get(matchQ.data.home_coach_id) ?? null : null,
        away: matchQ.data?.away_coach_id ? map.get(matchQ.data.away_coach_id) ?? null : null,
      };
    },
  });

  // Show animated popup automatically when a new real event arrives after overlay mount.
  const seenEventsRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!eventsQ.data) return;
    if (seenEventsRef.current === null) {
      seenEventsRef.current = new Set(eventsQ.data.map((e) => e.id));
      return;
    }
    const newest = eventsQ.data.filter((e) => !seenEventsRef.current!.has(e.id));
    for (const e of newest) seenEventsRef.current.add(e.id);
    const target = [...newest].reverse().find((e) => isPopupEventType(e.type));
    if (!target) return;
    const ar = config.lang === "ar";
    const playerName = target.player
      ? ar && (target.player.short_name_ar || target.player.name_ar)
        ? (target.player.short_name_ar || target.player.name_ar)!
        : displayShortName(target.player.short_name, target.player.name)
      : target.description || (ar ? "تحديث المباراة" : "Match event");
    const other = target.assister ?? target.sub_out;
    const secondaryName = other
      ? `${target.sub_out ? (ar ? "خروج: " : "Out: ") : (ar ? "صناعة: " : "Assist: ")}${ar && (other.short_name_ar || other.name_ar) ? (other.short_name_ar || other.name_ar)! : displayShortName(other.short_name, other.name)}`
      : null;
    triggerPopup({
      id: target.id,
      type: target.type,
      minute: target.minute,
      extra: target.extra,
      teamName: (ar && target.team?.name_ar ? target.team.name_ar : target.team?.name) ?? "",
      teamLogo: target.team?.logo_url ?? null,
      playerName,
      playerPhoto: target.player?.photo_url ?? null,
      secondaryName,
    });
  }, [eventsQ.data, config.lang]);

  if (access.status === "checking") {
    return (
      <div className="flex h-screen w-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="max-w-sm rounded-2xl border border-border bg-card p-6 text-center">
          <Lock className="mx-auto h-7 w-7 text-primary" />
          <h1 className="mt-3 text-lg font-bold">Admin access only</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            This broadcast overlay is restricted to admins during testing. Open it from the Admin match manager or use a generated OBS link.
          </p>
          <Link to="/" className="mt-4 inline-flex h-10 items-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground">
            Back to MaScores
          </Link>
        </div>
      </div>
    );
  }

  if (!matchQ.data) return null;

  return (
    <div className="h-screen w-screen overflow-hidden">
      <BroadcastOverlayCanvas
        match={matchQ.data}
        events={eventsQ.data ?? []}
        lineups={lineupsQ.data ?? []}
        stats={statsQ.data ?? []}
        homeCoach={coachesQ.data?.home ?? null}
        awayCoach={coachesQ.data?.away ?? null}
        config={config}
        allowSponsor={access.allowSponsor}
        popup={popup}
      />
    </div>
  );
}