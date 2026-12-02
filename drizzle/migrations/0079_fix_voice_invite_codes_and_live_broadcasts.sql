-- 1. Fix voice_room_by_code to accept standard 6-character invite codes (and strip spaces/hyphens)
CREATE OR REPLACE FUNCTION public.voice_room_by_code(_code text)
RETURNS TABLE(
  id uuid,
  host_id uuid,
  title text,
  description text,
  photo_url text,
  visibility text,
  status text,
  started_at timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.id, r.host_id, r.title, r.description, r.photo_url, r.visibility, r.status, r.started_at
  FROM public.voice_rooms r
  WHERE regexp_replace(upper(trim(coalesce(r.invite_code, ''))), '[^A-Z0-9]', '', 'g')
        = regexp_replace(upper(trim(coalesce(_code, ''))), '[^A-Z0-9]', '', 'g')
    AND length(regexp_replace(upper(trim(coalesce(_code, ''))), '[^A-Z0-9]', '', 'g')) >= 6;
$$;

GRANT EXECUTE ON FUNCTION public.voice_room_by_code(text) TO anon, authenticated, service_role;

-- 2. Non-recursive helper so private voice room participants can view their room & fellow participants
CREATE INDEX IF NOT EXISTS voice_room_participants_user_room_idx
  ON public.voice_room_participants (user_id, room_id)
  WHERE left_at IS NULL;

CREATE OR REPLACE FUNCTION public.user_voice_room_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT room_id
  FROM public.voice_room_participants
  WHERE user_id = auth.uid()
    AND left_at IS NULL;
$$;

REVOKE EXECUTE ON FUNCTION public.user_voice_room_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_voice_room_ids() TO authenticated, service_role;

DROP POLICY IF EXISTS "Public voice rooms are viewable" ON public.voice_rooms;
DROP POLICY IF EXISTS "Public voice rooms are viewable by guests" ON public.voice_rooms;
DROP POLICY IF EXISTS "Voice rooms are viewable by members" ON public.voice_rooms;

CREATE POLICY "Public voice rooms are viewable by guests"
  ON public.voice_rooms
  FOR SELECT
  TO anon
  USING (visibility = 'public');

CREATE POLICY "Voice rooms are viewable by members"
  ON public.voice_rooms
  FOR SELECT
  TO authenticated
  USING (
    visibility = 'public'
    OR host_id = (select auth.uid())
    OR (select public.is_admin((select auth.uid())))
    OR id IN (SELECT public.user_voice_room_ids())
  );

DROP POLICY IF EXISTS "Participants of visible rooms are viewable" ON public.voice_room_participants;
DROP POLICY IF EXISTS "Public room participants are viewable by guests" ON public.voice_room_participants;
DROP POLICY IF EXISTS "Room participants are viewable by members" ON public.voice_room_participants;

CREATE POLICY "Public room participants are viewable by guests"
  ON public.voice_room_participants
  FOR SELECT
  TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.voice_rooms r
      WHERE r.id = voice_room_participants.room_id
        AND r.visibility = 'public'
    )
  );

CREATE POLICY "Room participants are viewable by members"
  ON public.voice_room_participants
  FOR SELECT
  TO authenticated
  USING (
    user_id = (select auth.uid())
    OR room_id IN (SELECT public.user_voice_room_ids())
    OR EXISTS (
      SELECT 1 FROM public.voice_rooms r
      WHERE r.id = voice_room_participants.room_id
        AND (r.visibility = 'public' OR r.host_id = (select auth.uid()))
    )
  );

-- 3. Live in-app broadcasts table (no OBS required)
CREATE TABLE IF NOT EXISTS public.live_broadcasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL UNIQUE,
  host_id uuid NOT NULL,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'ended')),
  allow_sponsor boolean NOT NULL DEFAULT false,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS live_broadcasts_status_idx ON public.live_broadcasts (status, updated_at DESC);
CREATE INDEX IF NOT EXISTS live_broadcasts_host_id_idx ON public.live_broadcasts (host_id);

GRANT SELECT ON public.live_broadcasts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.live_broadcasts TO authenticated;
GRANT ALL ON public.live_broadcasts TO service_role;

ALTER TABLE public.live_broadcasts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view live broadcasts" ON public.live_broadcasts;
DROP POLICY IF EXISTS "Members and admins view broadcasts" ON public.live_broadcasts;
DROP POLICY IF EXISTS "Admins create broadcasts" ON public.live_broadcasts;
DROP POLICY IF EXISTS "Admins update broadcasts" ON public.live_broadcasts;
DROP POLICY IF EXISTS "Admins delete broadcasts" ON public.live_broadcasts;

CREATE POLICY "Anyone can view live broadcasts"
  ON public.live_broadcasts
  FOR SELECT
  TO anon
  USING (status = 'live');

CREATE POLICY "Members and admins view broadcasts"
  ON public.live_broadcasts
  FOR SELECT
  TO authenticated
  USING (
    status = 'live'
    OR (select public.is_admin((select auth.uid())))
  );

CREATE POLICY "Admins create broadcasts"
  ON public.live_broadcasts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (select public.is_admin((select auth.uid())))
    AND host_id = (select auth.uid())
  );

CREATE POLICY "Admins update broadcasts"
  ON public.live_broadcasts
  FOR UPDATE
  TO authenticated
  USING ((select public.is_admin((select auth.uid()))))
  WITH CHECK ((select public.is_admin((select auth.uid()))));

CREATE POLICY "Admins delete broadcasts"
  ON public.live_broadcasts
  FOR DELETE
  TO authenticated
  USING ((select public.is_admin((select auth.uid()))));
