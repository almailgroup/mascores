REVOKE ALL ON public.ticketing_audit_log FROM anon, authenticated, service_role;
GRANT SELECT ON public.ticketing_audit_log TO authenticated, service_role;
REVOKE ALL ON public.stadium_gates, public.stadium_stands, public.stadium_sections, public.ticketing_staff, public.ticketing_role_permissions FROM anon;
REVOKE UPDATE, TRUNCATE, REFERENCES, TRIGGER ON public.ticketing_role_permissions FROM authenticated;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.stadium_gates, public.stadium_stands, public.stadium_sections, public.ticketing_staff FROM authenticated;