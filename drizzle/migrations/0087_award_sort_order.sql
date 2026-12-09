alter table public.competition_awards add column if not exists sort_order integer;
update public.competition_awards set sort_order = coalesce(round_number, 1000);