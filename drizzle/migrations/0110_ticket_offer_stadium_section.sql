ALTER TABLE public.ticket_offers ADD COLUMN stadium_section_id uuid REFERENCES public.stadium_sections(id) ON DELETE SET NULL;
CREATE INDEX ticket_offers_stadium_section_idx ON public.ticket_offers(stadium_section_id);
CREATE FUNCTION public.ticket_offer_locations(_offer_ids uuid[]) RETURNS TABLE(offer_id uuid,stand_name text,section_name text,section_code text,gate_name text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT o.id,st.name,s.name,s.code,g.name FROM public.ticket_offers o JOIN public.stadium_sections s ON s.id=o.stadium_section_id JOIN public.venues v ON v.id=s.venue_id LEFT JOIN public.stadium_stands st ON st.id=s.stand_id LEFT JOIN public.stadium_gates g ON g.id=s.gate_id WHERE o.id=ANY(_offer_ids) AND o.is_active AND o.approval_status='approved' AND s.is_visible AND v.is_active;
$$;
REVOKE ALL ON FUNCTION public.ticket_offer_locations(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ticket_offer_locations(uuid[]) TO anon,authenticated,service_role;