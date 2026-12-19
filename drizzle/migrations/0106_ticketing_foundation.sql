ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS facilities text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS parking_info text,
  ADD COLUMN IF NOT EXISTS accessibility_info text,
  ADD COLUMN IF NOT EXISTS regulations text,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- Roles and what each may do. Only the main admin changes either table.
CREATE TABLE public.ticketing_role_permissions (
  role text NOT NULL CHECK (role IN ('ticketing_admin','stadium_manager','club_admin','event_organizer','finance_manager','customer_support','gate_supervisor','ticket_scanner','analyst')),
  permission text NOT NULL CHECK (permission IN ('view_orders','create_tickets','edit_stadiums','modify_prices','issue_complimentary','process_refunds','export_customers','scan_tickets','view_finance','view_audit')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role, permission)
);
CREATE TABLE public.ticketing_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('ticketing_admin','stadium_manager','club_admin','event_organizer','finance_manager','customer_support','gate_supervisor','ticket_scanner','analyst')),
  team_id uuid REFERENCES public.teams(id) ON DELETE CASCADE,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ticketing_staff_unique ON public.ticketing_staff (user_id, role, coalesce(team_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX ticketing_staff_team_idx ON public.ticketing_staff (team_id);
GRANT SELECT, INSERT, DELETE ON public.ticketing_role_permissions TO authenticated;
GRANT ALL ON public.ticketing_role_permissions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ticketing_staff TO authenticated;
GRANT ALL ON public.ticketing_staff TO service_role;
ALTER TABLE public.ticketing_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticketing_staff ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.has_ticketing_permission(_uid uuid, _permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT _uid IS NOT NULL AND (public.is_main_admin(_uid) OR EXISTS (
    SELECT 1 FROM public.ticketing_staff s
    JOIN public.ticketing_role_permissions p ON p.role = s.role
    WHERE s.user_id = _uid AND p.permission = _permission));
$fn$;
REVOKE ALL ON FUNCTION public.has_ticketing_permission(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_ticketing_permission(uuid, text) TO authenticated, service_role;

CREATE FUNCTION public.my_ticketing_permissions()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT CASE WHEN public.is_main_admin((SELECT auth.uid()))
    THEN ARRAY['view_orders','create_tickets','edit_stadiums','modify_prices','issue_complimentary','process_refunds','export_customers','scan_tickets','view_finance','view_audit','manage_staff']
    ELSE coalesce((SELECT array_agg(DISTINCT p.permission) FROM public.ticketing_staff s
      JOIN public.ticketing_role_permissions p ON p.role = s.role WHERE s.user_id = (SELECT auth.uid())), '{}') END;
$fn$;
REVOKE ALL ON FUNCTION public.my_ticketing_permissions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_ticketing_permissions() TO authenticated, service_role;

CREATE POLICY "Main admin reads role permissions" ON public.ticketing_role_permissions FOR SELECT TO authenticated USING ((SELECT public.is_main_admin((SELECT auth.uid()))));
CREATE POLICY "Main admin adds role permissions" ON public.ticketing_role_permissions FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_main_admin((SELECT auth.uid()))));
CREATE POLICY "Main admin removes role permissions" ON public.ticketing_role_permissions FOR DELETE TO authenticated USING ((SELECT public.is_main_admin((SELECT auth.uid()))));
CREATE POLICY "Staff see own role, main admin all" ON public.ticketing_staff FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_main_admin((SELECT auth.uid()))));
CREATE POLICY "Main admin adds staff" ON public.ticketing_staff FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_main_admin((SELECT auth.uid()))));
CREATE POLICY "Main admin edits staff" ON public.ticketing_staff FOR UPDATE TO authenticated USING ((SELECT public.is_main_admin((SELECT auth.uid())))) WITH CHECK ((SELECT public.is_main_admin((SELECT auth.uid()))));
CREATE POLICY "Main admin removes staff" ON public.ticketing_staff FOR DELETE TO authenticated USING ((SELECT public.is_main_admin((SELECT auth.uid()))));

INSERT INTO public.ticketing_role_permissions (role, permission) VALUES
  ('ticketing_admin','view_orders'),('ticketing_admin','create_tickets'),('ticketing_admin','edit_stadiums'),('ticketing_admin','modify_prices'),('ticketing_admin','issue_complimentary'),('ticketing_admin','process_refunds'),('ticketing_admin','export_customers'),('ticketing_admin','scan_tickets'),('ticketing_admin','view_finance'),('ticketing_admin','view_audit'),
  ('stadium_manager','edit_stadiums'),('stadium_manager','view_orders'),
  ('club_admin','view_orders'),('club_admin','create_tickets'),('club_admin','modify_prices'),('club_admin','view_finance'),
  ('event_organizer','view_orders'),('event_organizer','create_tickets'),('event_organizer','modify_prices'),
  ('finance_manager','view_orders'),('finance_manager','view_finance'),('finance_manager','process_refunds'),
  ('customer_support','view_orders'),
  ('gate_supervisor','scan_tickets'),('gate_supervisor','view_orders'),
  ('ticket_scanner','scan_tickets'),
  ('analyst','view_orders'),('analyst','view_finance');

-- Stadium layout: gates, stands, and sections with their own hand-picked list order.
CREATE TABLE public.stadium_gates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  name text NOT NULL,
  name_ar text,
  notes text,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.stadium_stands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  name text NOT NULL,
  name_ar text,
  color text,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.stadium_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  stand_id uuid REFERENCES public.stadium_stands(id) ON DELETE SET NULL,
  gate_id uuid REFERENCES public.stadium_gates(id) ON DELETE SET NULL,
  code text NOT NULL,
  name text,
  name_ar text,
  kind text NOT NULL DEFAULT 'standard' CHECK (kind IN ('standard','vip','hospitality','family','accessible','press','restricted')),
  seating_mode text NOT NULL DEFAULT 'general' CHECK (seating_mode IN ('general','reserved')),
  supporters text NOT NULL DEFAULT 'neutral' CHECK (supporters IN ('home','away','neutral')),
  capacity integer NOT NULL DEFAULT 0 CHECK (capacity >= 0),
  row_count integer CHECK (row_count IS NULL OR row_count >= 0),
  seats_per_row integer CHECK (seats_per_row IS NULL OR seats_per_row >= 0),
  default_price numeric(10,3) NOT NULL DEFAULT 0 CHECK (default_price >= 0),
  color text,
  is_visible boolean NOT NULL DEFAULT true,
  sales_status text NOT NULL DEFAULT 'open' CHECK (sales_status IN ('open','paused','closed')),
  accessibility_info text,
  description text,
  restrictions text,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stadium_gates_venue_idx ON public.stadium_gates (venue_id, display_order);
CREATE INDEX stadium_stands_venue_idx ON public.stadium_stands (venue_id, display_order);
CREATE INDEX stadium_sections_venue_idx ON public.stadium_sections (venue_id, display_order);
CREATE INDEX stadium_sections_stand_idx ON public.stadium_sections (stand_id);
CREATE INDEX stadium_sections_gate_idx ON public.stadium_sections (gate_id);
CREATE UNIQUE INDEX stadium_sections_code_unique ON public.stadium_sections (venue_id, lower(code));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stadium_gates, public.stadium_stands, public.stadium_sections TO authenticated;
GRANT ALL ON public.stadium_gates, public.stadium_stands, public.stadium_sections TO service_role;
ALTER TABLE public.stadium_gates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stadium_stands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stadium_sections ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER stadium_gates_updated BEFORE UPDATE ON public.stadium_gates FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER stadium_stands_updated BEFORE UPDATE ON public.stadium_stands FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER stadium_sections_updated BEFORE UPDATE ON public.stadium_sections FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DO $do$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['stadium_gates','stadium_stands','stadium_sections'] LOOP
    EXECUTE format('CREATE POLICY "Admins and stadium staff read" ON public.%I FOR SELECT TO authenticated USING ((SELECT public.is_admin((SELECT auth.uid()))) OR (SELECT public.has_ticketing_permission((SELECT auth.uid()), ''edit_stadiums'')))', t);
    EXECUTE format('CREATE POLICY "Stadium staff add" ON public.%I FOR INSERT TO authenticated WITH CHECK ((SELECT public.has_ticketing_permission((SELECT auth.uid()), ''edit_stadiums'')))', t);
    EXECUTE format('CREATE POLICY "Stadium staff edit" ON public.%I FOR UPDATE TO authenticated USING ((SELECT public.has_ticketing_permission((SELECT auth.uid()), ''edit_stadiums''))) WITH CHECK ((SELECT public.has_ticketing_permission((SELECT auth.uid()), ''edit_stadiums'')))', t);
    EXECUTE format('CREATE POLICY "Stadium staff remove" ON public.%I FOR DELETE TO authenticated USING ((SELECT public.has_ticketing_permission((SELECT auth.uid()), ''edit_stadiums'')))', t);
  END LOOP;
END $do$;

-- Audit log: written only by triggers, readable with the "view_audit" permission, never editable.
CREATE TABLE public.ticketing_audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid,
  action text NOT NULL,
  table_name text NOT NULL,
  record_id text,
  label text,
  venue_id uuid,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticketing_audit_created_idx ON public.ticketing_audit_log (created_at DESC, id DESC);
CREATE INDEX ticketing_audit_venue_idx ON public.ticketing_audit_log (venue_id);
GRANT SELECT ON public.ticketing_audit_log TO authenticated;
GRANT SELECT, INSERT ON public.ticketing_audit_log TO service_role;
ALTER TABLE public.ticketing_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Audit readers" ON public.ticketing_audit_log FOR SELECT TO authenticated USING ((SELECT public.has_ticketing_permission((SELECT auth.uid()), 'view_audit')));

CREATE FUNCTION public.ticketing_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  o jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) - 'updated_at' END;
  n jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) - 'updated_at' END;
  r jsonb := coalesce(n, o);
  before jsonb := o; after jsonb := n;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF o = n THEN RETURN NULL; END IF;
    SELECT jsonb_object_agg(key, value) INTO before FROM jsonb_each(o) WHERE n -> key IS DISTINCT FROM value;
    SELECT jsonb_object_agg(key, value) INTO after FROM jsonb_each(n) WHERE o -> key IS DISTINCT FROM value;
  END IF;
  INSERT INTO public.ticketing_audit_log(actor_id, action, table_name, record_id, label, venue_id, old_data, new_data)
  VALUES ((SELECT auth.uid()), lower(TG_OP), TG_TABLE_NAME,
    coalesce(r->>'id', (r->>'role') || ':' || (r->>'permission')),
    coalesce(r->>'name', r->>'code', r->>'role'),
    CASE WHEN TG_TABLE_NAME = 'venues' THEN (r->>'id')::uuid ELSE (r->>'venue_id')::uuid END,
    before, after);
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.ticketing_audit() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER ticketing_audit_venues AFTER INSERT OR UPDATE OR DELETE ON public.venues FOR EACH ROW EXECUTE FUNCTION public.ticketing_audit();
CREATE TRIGGER ticketing_audit_gates AFTER INSERT OR UPDATE OR DELETE ON public.stadium_gates FOR EACH ROW EXECUTE FUNCTION public.ticketing_audit();
CREATE TRIGGER ticketing_audit_stands AFTER INSERT OR UPDATE OR DELETE ON public.stadium_stands FOR EACH ROW EXECUTE FUNCTION public.ticketing_audit();
CREATE TRIGGER ticketing_audit_sections AFTER INSERT OR UPDATE OR DELETE ON public.stadium_sections FOR EACH ROW EXECUTE FUNCTION public.ticketing_audit();
CREATE TRIGGER ticketing_audit_offers AFTER INSERT OR UPDATE OR DELETE ON public.ticket_offers FOR EACH ROW EXECUTE FUNCTION public.ticketing_audit();
CREATE TRIGGER ticketing_audit_staff AFTER INSERT OR UPDATE OR DELETE ON public.ticketing_staff FOR EACH ROW EXECUTE FUNCTION public.ticketing_audit();
CREATE TRIGGER ticketing_audit_role_permissions AFTER INSERT OR DELETE ON public.ticketing_role_permissions FOR EACH ROW EXECUTE FUNCTION public.ticketing_audit();

-- Saves a hand-picked order in one go. Runs as the caller, so the table rules above still decide who may.
CREATE FUNCTION public.reorder_stadium_items(_kind text, _ids uuid[]) RETURNS void LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
BEGIN
  IF _kind = 'stands' THEN
    UPDATE public.stadium_stands t SET display_order = x.ord FROM unnest(_ids) WITH ORDINALITY AS x(id, ord) WHERE t.id = x.id AND t.display_order IS DISTINCT FROM x.ord;
  ELSIF _kind = 'sections' THEN
    UPDATE public.stadium_sections t SET display_order = x.ord FROM unnest(_ids) WITH ORDINALITY AS x(id, ord) WHERE t.id = x.id AND t.display_order IS DISTINCT FROM x.ord;
  ELSIF _kind = 'gates' THEN
    UPDATE public.stadium_gates t SET display_order = x.ord FROM unnest(_ids) WITH ORDINALITY AS x(id, ord) WHERE t.id = x.id AND t.display_order IS DISTINCT FROM x.ord;
  ELSE RAISE EXCEPTION 'Unknown list';
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.reorder_stadium_items(text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_stadium_items(text, uuid[]) TO authenticated, service_role;

-- Copies a stadium with its gates, stands and sections; the copy starts archived.
CREATE FUNCTION public.duplicate_stadium(_venue uuid) RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
DECLARE new_id uuid;
BEGIN
  IF NOT public.has_ticketing_permission((SELECT auth.uid()), 'edit_stadiums') THEN RAISE EXCEPTION 'Not allowed'; END IF;
  INSERT INTO public.venues(name, city, country, country_code, capacity, description, image_url, map_url, address, facilities, parking_info, accessibility_info, regulations, is_active)
  SELECT name || ' (copy)', city, country, country_code, capacity, description, image_url, map_url, address, facilities, parking_info, accessibility_info, regulations, false
  FROM public.venues WHERE id = _venue RETURNING id INTO new_id;
  IF new_id IS NULL THEN RAISE EXCEPTION 'Stadium not found'; END IF;
  CREATE TEMP TABLE _gate_map ON COMMIT DROP AS SELECT id AS old_id, gen_random_uuid() AS new_id FROM public.stadium_gates WHERE venue_id = _venue;
  CREATE TEMP TABLE _stand_map ON COMMIT DROP AS SELECT id AS old_id, gen_random_uuid() AS new_id FROM public.stadium_stands WHERE venue_id = _venue;
  INSERT INTO public.stadium_gates(id, venue_id, name, name_ar, notes, display_order)
  SELECT m.new_id, new_id, g.name, g.name_ar, g.notes, g.display_order FROM public.stadium_gates g JOIN _gate_map m ON m.old_id = g.id;
  INSERT INTO public.stadium_stands(id, venue_id, name, name_ar, color, display_order)
  SELECT m.new_id, new_id, s.name, s.name_ar, s.color, s.display_order FROM public.stadium_stands s JOIN _stand_map m ON m.old_id = s.id;
  INSERT INTO public.stadium_sections(venue_id, stand_id, gate_id, code, name, name_ar, kind, seating_mode, supporters, capacity, row_count, seats_per_row, default_price, color, is_visible, sales_status, accessibility_info, description, restrictions, display_order)
  SELECT new_id, sm.new_id, gm.new_id, s.code, s.name, s.name_ar, s.kind, s.seating_mode, s.supporters, s.capacity, s.row_count, s.seats_per_row, s.default_price, s.color, s.is_visible, s.sales_status, s.accessibility_info, s.description, s.restrictions, s.display_order
  FROM public.stadium_sections s LEFT JOIN _stand_map sm ON sm.old_id = s.stand_id LEFT JOIN _gate_map gm ON gm.old_id = s.gate_id WHERE s.venue_id = _venue;
  DROP TABLE _gate_map; DROP TABLE _stand_map;
  RETURN new_id;
END $fn$;
REVOKE ALL ON FUNCTION public.duplicate_stadium(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duplicate_stadium(uuid) TO authenticated, service_role;

-- Real numbers for the ticketing dashboard, counted in the database over every ticket.
CREATE FUNCTION public.ticketing_overview() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE _uid uuid := (SELECT auth.uid()); result jsonb;
BEGIN
  IF _uid IS NULL OR NOT (public.is_admin(_uid) OR public.has_ticketing_permission(_uid, 'view_orders')) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  SELECT jsonb_build_object(
    'issued', count(*) FILTER (WHERE t.user_id IS NOT NULL AND t.status IN ('valid','used')),
    'value', coalesce(sum(t.price_paid) FILTER (WHERE t.user_id IS NOT NULL AND t.status IN ('valid','used')), 0),
    'available', count(*) FILTER (WHERE t.status = 'pool' AND t.user_id IS NULL),
    'free', count(*) FILTER (WHERE t.user_id IS NOT NULL AND t.status IN ('valid','used') AND t.price_paid = 0),
    'checked_in', count(*) FILTER (WHERE t.status = 'used'),
    'cancelled', count(*) FILTER (WHERE t.status = 'void'),
    'resale', count(*) FILTER (WHERE t.for_sale AND t.status = 'valid')
  ) INTO result FROM public.tickets t;
  RETURN result || jsonb_build_object(
    'stadiums', (SELECT count(*) FROM public.venues WHERE is_active),
    'sections', (SELECT count(*) FROM public.stadium_sections),
    'events', coalesce((SELECT jsonb_agg(e ORDER BY e.kickoff DESC NULLS LAST) FROM (
      SELECT o.id, o.name, o.is_active, o.is_free, o.price, o.capacity,
        coalesce(o.event_home, h.name) AS home, coalesce(o.event_away, a.name) AS away,
        coalesce(o.event_kickoff_at, m.kickoff_at) AS kickoff,
        count(t.id) FILTER (WHERE t.user_id IS NOT NULL AND t.status IN ('valid','used')) AS issued,
        count(t.id) FILTER (WHERE t.status = 'pool' AND t.user_id IS NULL) AS available,
        count(t.id) FILTER (WHERE t.status = 'used') AS checked_in,
        coalesce(sum(t.price_paid) FILTER (WHERE t.user_id IS NOT NULL AND t.status IN ('valid','used')), 0) AS value
      FROM public.ticket_offers o
      LEFT JOIN public.matches m ON m.id = o.match_id
      LEFT JOIN public.teams h ON h.id = m.home_team_id
      LEFT JOIN public.teams a ON a.id = m.away_team_id
      LEFT JOIN public.tickets t ON t.offer_id = o.id
      GROUP BY o.id, h.name, a.name, m.kickoff_at) e), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.ticketing_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ticketing_overview() TO authenticated, service_role;