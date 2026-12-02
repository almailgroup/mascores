DROP POLICY IF EXISTS "Approved ticket offers are viewable" ON public.ticket_offers;

CREATE POLICY "Public view approved ticket offers"
  ON public.ticket_offers
  FOR SELECT
  TO anon
  USING (is_active AND approval_status = 'approved');

CREATE POLICY "Authenticated view ticket offers"
  ON public.ticket_offers
  FOR SELECT
  TO authenticated
  USING ((is_active AND approval_status = 'approved') OR (created_by = auth.uid()) OR is_admin(auth.uid()));

GRANT SELECT ON public.ticket_offers TO anon, authenticated;