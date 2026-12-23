import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { supabase } from "@/lib/db";
import { Field, inputCls } from "./ui";

export type NewsLinks = { team_id: string | null; competition_id: string | null; player_id: string | null };

type LinkTable = "teams" | "competitions" | "players";
type Option = { id: string; name: string; sub?: string | null };

/** Strips PostgREST filter punctuation so user-typed names never break `.or()` queries. */
export function sanitizeLinkSearch(raw: string): string {
  return raw.trim().replace(/[,()%_\\]/g, " ").replace(/\s+/g, " ").trim();
}

function EntitySearchField({ label, placeholder, table, value, onChange }: {
  label: string;
  placeholder: string;
  table: LinkTable;
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pickedName, setPickedName] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!value) setPickedName(null);
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const selected = useQuery({
    queryKey: ["admin", "link-selected", table, value],
    enabled: !!value && !pickedName,
    queryFn: async () => {
      const { data } = await supabase.from(table).select("id,name").eq("id", value!).maybeSingle();
      return (data as { id: string; name: string } | null) ?? null;
    },
  });

  const term = sanitizeLinkSearch(query);
  const suggestions = useQuery({
    queryKey: ["admin", "link-search", table, term],
    enabled: open,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<Option[]> => {
      if (table === "players") {
        let q = supabase.from("players").select("id,name,name_ar,team:teams(name)").order("name").limit(30);
        if (term) q = q.or(`name.ilike.%${term}%,name_ar.ilike.%${term}%`);
        const { data } = await q;
        return (data ?? []).map((row) => {
          const team = (row as { team?: { name?: string | null } | null }).team;
          return { id: row.id, name: row.name, sub: team?.name ?? row.name_ar ?? null };
        });
      }
      let q = supabase.from(table).select("id,name,name_ar").order("name").limit(30);
      if (term) q = q.or(`name.ilike.%${term}%,name_ar.ilike.%${term}%`);
      const { data } = await q;
      return (data ?? []).map((row) => ({ id: row.id, name: row.name, sub: row.name_ar }));
    },
  });

  const displayValue = open ? query : (pickedName ?? selected.data?.name ?? "");
  const items = suggestions.data ?? [];

  return (
    <Field label={label}>
      <div ref={boxRef} className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label={label}
          className={`${inputCls} !ps-9 !pe-9 text-base`}
          placeholder={placeholder}
          value={displayValue}
          onFocus={() => {
            setQuery(pickedName ?? selected.data?.name ?? "");
            setOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
            if (!e.target.value.trim() && value) {
              setPickedName(null);
              onChange(null);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
        />
        {(value || (open && query)) && (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            className="absolute end-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQuery("");
              setPickedName(null);
              onChange(null);
              setOpen(false);
            }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        {open && (
          <div role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-lg">
            {items.length > 0 ? items.map((item) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={item.id === value}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setPickedName(item.name);
                  setQuery(item.name);
                  onChange(item.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-sm transition hover:bg-muted ${item.id === value ? "bg-primary/10 font-semibold text-primary" : ""}`}
              >
                <span className="truncate">{item.name}</span>
                {item.sub && <span className="shrink-0 truncate text-xs text-muted-foreground max-w-[45%]">{item.sub}</span>}
              </button>
            )) : (
              <div className="px-2.5 py-2 text-xs text-muted-foreground">{suggestions.isFetching ? "Searching…" : "No matches"}</div>
            )}
          </div>
        )}
      </div>
    </Field>
  );
}

/** Links an article to an existing club, competition or player so it shows on that entity's News tab. */
export function NewsLinkPicker({ teamId, competitionId, playerId, onChange }: {
  teamId: string | null;
  competitionId: string | null;
  playerId: string | null;
  onChange: (links: NewsLinks) => void;
}) {
  const current: NewsLinks = { team_id: teamId, competition_id: competitionId, player_id: playerId };

  return (
    <div className="grid gap-3 rounded-2xl border border-dashed border-border p-3 sm:grid-cols-3">
      <EntitySearchField label="Link to club" placeholder="Search clubs…" table="teams" value={teamId} onChange={(id) => onChange({ ...current, team_id: id })} />
      <EntitySearchField label="Link to competition" placeholder="Search competitions…" table="competitions" value={competitionId} onChange={(id) => onChange({ ...current, competition_id: id })} />
      <EntitySearchField label="Link to player" placeholder="Search players…" table="players" value={playerId} onChange={(id) => onChange({ ...current, player_id: id })} />
    </div>
  );
}
