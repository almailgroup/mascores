import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useTx, useNum } from "@/lib/auto-translate";
import { triggerSelectionHaptic } from "@/lib/haptics";
import { applyOptimisticVote, type PredictionChoice, type PredictionVoteState } from "@/lib/prediction-vote";

type Choice = PredictionChoice;

/** "Who will win?" poll — every signed-in visitor gets one changeable vote. */
export function MatchPrediction({ matchId, homeLogo, awayLogo, fallback, locked = false }: {
  matchId: string;
  /** True once the match has started: the result of the vote stays visible but cannot change. */
  locked?: boolean;
  homeLogo: string | null | undefined;
  awayLogo: string | null | undefined;
  fallback?: { home_percent: number; draw_percent: number; away_percent: number } | null;
}) {
  const tx = useTx();
  const num = useNum();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const versionRef = useRef(0);
  const queryKey = ["match-prediction-votes", matchId, user?.id ?? null] as const;

  const votes = useQuery({
    queryKey,
    staleTime: 30_000,
    queryFn: async () => {
      const [{ data: tally }, own] = await Promise.all([
        supabase.rpc("match_prediction_tally", { _match_id: matchId }),
        user ? supabase.from("match_prediction_votes").select("choice").eq("match_id", matchId).eq("user_id", user.id).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      return { tally: (tally ?? []) as { choice: string; votes: number }[], mine: (own.data?.choice ?? undefined) as Choice | undefined } satisfies PredictionVoteState;
    },
  });

  const tally = votes.data?.tally ?? [];
  const count = (choice: Choice) => Number(tally.find((row) => row.choice === choice)?.votes ?? 0);
  const total = count("home") + count("draw") + count("away");
  const mine = user ? votes.data?.mine : undefined;

  const pct = (choice: Choice) => {
    if (total > 0) return Math.round((count(choice) / total) * 100);
    if (!fallback) return 0;
    return choice === "home" ? fallback.home_percent : choice === "draw" ? fallback.draw_percent : fallback.away_percent;
  };

  const vote = (choice: Choice) => {
    if (!user || locked) return;
    setError(null);
    void triggerSelectionHaptic();

    const prev = qc.getQueryData<PredictionVoteState>(queryKey);
    const { nextState, action } = applyOptimisticVote(prev, choice);
    // Instant 0ms optimistic cache update so the UI never lags or stalls.
    qc.setQueryData<PredictionVoteState>(queryKey, nextState);
    const seq = ++versionRef.current;

    queueRef.current = queueRef.current.then(async () => {
      const { error: writeErr } = action === "delete"
        ? await supabase.from("match_prediction_votes").delete().eq("match_id", matchId).eq("user_id", user.id)
        : await supabase.from("match_prediction_votes").upsert({ match_id: matchId, user_id: user.id, choice } as never, { onConflict: "match_id,user_id" });

      if (writeErr) {
        if (versionRef.current === seq) {
          qc.setQueryData(queryKey, prev);
          setError(tx("Could not save your vote. Please try again."));
        }
        return;
      }
      // Only reconcile from server after the latest queued tap settles.
      if (versionRef.current === seq) {
        void qc.invalidateQueries({ queryKey: ["match-prediction-votes", matchId] });
      }
    });
  };

  const options: [Choice, string, string | null | undefined][] = [
    ["home", tx("Home"), homeLogo],
    ["draw", tx("Draw"), null],
    ["away", tx("Away"), awayLogo],
  ];

  return (
    <div className="rounded-2xl border border-border bg-card p-4" data-no-gesture>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="text-sm font-bold">{tx(locked ? "Fan predictions" : "Who will win?")}</div>
        <div className="rounded-full bg-muted px-2.5 py-0.5 text-[0.68rem] font-semibold tabular-nums text-muted-foreground">{num(total)} {tx("votes")}</div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {options.map(([choice, label, logo]) => {
          const value = pct(choice);
          const active = mine === choice;
          return (
            <button
              key={choice}
              type="button"
              disabled={!user || locked}
              onClick={() => vote(choice)}
              aria-pressed={active}
              className={`relative overflow-hidden rounded-2xl border p-2.5 text-center transition-all duration-200 ease-out active:scale-[0.96] disabled:cursor-default ${
                active
                  ? "border-primary bg-primary/10 shadow-xs ring-1 ring-primary/30"
                  : "border-border bg-background hover:border-primary/45 hover:bg-muted/30"
              }`}
            >
              {active && (
                <span className="absolute end-1.5 top-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check className="h-2.5 w-2.5" strokeWidth={3} />
                </span>
              )}
              <div className="flex h-8 items-center justify-center">
                {logo ? <img src={logo} alt={label} className="h-8 w-8 object-contain transition-transform duration-200" /> : <span className="text-xs font-extrabold">{label}</span>}
              </div>
              <div className={`mt-1.5 text-lg font-black tabular-nums transition-colors duration-200 ${active ? "text-primary" : "text-foreground"}`}>
                {num(value)}%
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ease-out ${active ? "bg-primary" : "bg-primary/65"}`}
                  style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>
      {error && <p className="mt-2.5 text-xs font-semibold text-destructive">{error}</p>}
      {locked && <p className="mt-3 text-[0.65rem] text-muted-foreground">{tx("Voting closed when the match started.")}</p>}
      {!user && !locked && (
        <p className="mt-3 text-[0.65rem] text-muted-foreground">
          <Link to="/auth" className="font-semibold text-primary">{tx("Sign in")}</Link> {tx("to add your prediction.")}
        </p>
      )}
      {user && !locked && <p className="mt-3 text-[0.65rem] text-muted-foreground">{mine ? tx("Tap your pick again to remove it.") : tx("Tap a result to predict.")}</p>}
    </div>
  );
}
