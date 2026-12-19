CREATE OR REPLACE FUNCTION public.duplicate_stadium(_venue uuid) RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public' AS $fn$
DECLARE _copy uuid;
BEGIN
  IF NOT public.has_ticketing_permission((SELECT auth.uid()), 'edit_stadiums') THEN RAISE EXCEPTION 'Not allowed'; END IF;
  INSERT INTO public.venues(name, city, country, country_code, capacity, description, image_url, map_url, address, facilities, parking_info, accessibility_info, regulations, is_active)
  SELECT name || ' (copy)', city, country, country_code, capacity, description, image_url, map_url, address, facilities, parking_info, accessibility_info, regulations, false
  FROM public.venues WHERE id = _venue RETURNING id INTO _copy;
  IF _copy IS NULL THEN RAISE EXCEPTION 'Stadium not found'; END IF;
  CREATE TEMP TABLE _gate_map ON COMMIT DROP AS SELECT id AS old_id, gen_random_uuid() AS fresh_id FROM public.stadium_gates WHERE venue_id = _venue;
  CREATE TEMP TABLE _stand_map ON COMMIT DROP AS SELECT id AS old_id, gen_random_uuid() AS fresh_id FROM public.stadium_stands WHERE venue_id = _venue;
  INSERT INTO public.stadium_gates(id, venue_id, name, name_ar, notes, display_order)
  SELECT m.fresh_id, _copy, g.name, g.name_ar, g.notes, g.display_order FROM public.stadium_gates g JOIN _gate_map m ON m.old_id = g.id;
  INSERT INTO public.stadium_stands(id, venue_id, name, name_ar, color, display_order)
  SELECT m.fresh_id, _copy, s.name, s.name_ar, s.color, s.display_order FROM public.stadium_stands s JOIN _stand_map m ON m.old_id = s.id;
  INSERT INTO public.stadium_sections(venue_id, stand_id, gate_id, code, name, name_ar, kind, seating_mode, supporters, capacity, row_count, seats_per_row, default_price, color, is_visible, sales_status, accessibility_info, description, restrictions, display_order)
  SELECT _copy, sm.fresh_id, gm.fresh_id, s.code, s.name, s.name_ar, s.kind, s.seating_mode, s.supporters, s.capacity, s.row_count, s.seats_per_row, s.default_price, s.color, s.is_visible, s.sales_status, s.accessibility_info, s.description, s.restrictions, s.display_order
  FROM public.stadium_sections s LEFT JOIN _stand_map sm ON sm.old_id = s.stand_id LEFT JOIN _gate_map gm ON gm.old_id = s.gate_id WHERE s.venue_id = _venue;
  DROP TABLE _gate_map; DROP TABLE _stand_map;
  RETURN _copy;
END $fn$;