import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Activity, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Empty, Face, PanelHead, SearchField, Spinner, actionBtn, card } from "./kit";

type Row = { user_id: string; display_name: string | null; username: string | null; avatar_url: string | null; email: string | null; last_active_at: string; total: number; active_now: number; active_today: number };

const ONLINE_MS = 5 * 60_000;
/** "Active now", "12 min ago", "3h 20m ago" or "2 days ago" — always with the exact minute and date next to it. */
function ago(iso: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 5) return "Active now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ${minutes % 60}m ago`;
  const days = Math.floor(minutes / 1440);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return `Not active since ${new Date(iso).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}`;
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const dayLabel = (iso: string, now: number) => {
  const date = new Date(iso);
  const today = new Date(now);
  const yesterday = new Date(now - 86_400_000);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
};

/** Who used MaScores last, with the exact minute and date. Only signed-in people are counted. */
export function LastActivePanel() {
  const [search, setSearch] = useState("");
  const people = useQuery({
    queryKey: ["admin", "last-active", search.trim()],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_last_active", { _search: search.trim() || undefined, _limit: 1000 });
      if (error) throw error;
      return { rows: (data ?? []) as Row[], now: Date.now() };
    },
  });
  const now = people.data?.now ?? Date.now();
  const first = people.data?.rows[0];
  // Everyone is listed for all time, newest first, so long-gone accounts show how long they have been away.
  const rows = people.data?.rows ?? [];
  const stats = [
    { label: "Active now", value: first?.active_now ?? 0, live: true },
    { label: "Last 24 hours", value: first?.active_today ?? 0, live: false },
    { label: "Everyone", value: first?.total ?? 0, live: false },
  ];
  let lastDay = "";

  return (
    <div className="mx-auto max-w-3xl">
      <PanelHead icon={Activity} title="Last active" subtitle="Every signed-in person and when they last used MaScores, newest first."
        action={<button className={actionBtn} onClick={() => void people.refetch()}><RefreshCw className={`h-4 w-4 ${people.isFetching ? "animate-spin" : ""}`} /> Refresh</button>} />
      <div className="mb-4 grid grid-cols-3 gap-2">
        {stats.map((stat) => (
          <div key={stat.label} className={`${card} text-center`}>
            <div className="flex items-center justify-center gap-1.5 text-2xl font-black tabular-nums">
              {stat.live && <span className="h-2 w-2 animate-pulse rounded-full bg-success" />}{stat.value}
            </div>
            <div className="mt-0.5 text-[0.68rem] font-semibold text-muted-foreground">{stat.label}</div>
          </div>
        ))}
      </div>
      <SearchField value={search} onChange={setSearch} placeholder="Search a name, username or email" />
      {people.isLoading && <Spinner />}
      {people.isError && <Empty icon={Activity} title="Could not load activity" hint="Pull Refresh to try again." />}
      <div className="space-y-2">
        {rows.map((row) => {
          const online = now - new Date(row.last_active_at).getTime() < ONLINE_MS;
          const label = dayLabel(row.last_active_at, now);
          const heading = label !== lastDay;
          lastDay = label;
          const name = row.display_name ?? row.username ?? row.email ?? "User";
          return (
            <div key={row.user_id}>
              {heading && <div className="mb-1.5 mt-4 px-1 text-[0.7rem] font-black uppercase tracking-widest text-muted-foreground first:mt-0">{label}</div>}
              <div className={`${card} grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 !p-3`}>
                <span className="relative">
                  <Face src={row.avatar_url} name={name} className="h-11 w-11" />
                  {online && <span className="absolute -bottom-0.5 -end-0.5 h-3.5 w-3.5 rounded-full border-2 border-card bg-success" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold">{name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {row.username ? <Link to="/u/$username" params={{ username: row.username }} className="font-semibold text-primary">@{row.username}</Link> : null}
                    {row.username && row.email ? " · " : ""}{row.email}
                  </span>
                </span>
                <span className="shrink-0 text-end">
                  <span className={`block text-sm font-black tabular-nums ${online ? "text-success" : ""}`}>{clock(row.last_active_at)}</span>
                  <span className="block text-[0.68rem] font-semibold text-muted-foreground">{ago(row.last_active_at, now)}</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
      {people.data && rows.length === 0 && <Empty icon={Activity} title={search.trim() ? "Nobody matches" : "No activity yet"} hint={search.trim() ? "Try another name." : "People appear here when they open the app while signed in."} />}
    </div>
  );
}
