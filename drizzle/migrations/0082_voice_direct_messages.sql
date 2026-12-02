CREATE TABLE public.voice_direct_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz,
 CHECK (sender_id <> recipient_id)
);
GRANT SELECT, INSERT ON public.voice_direct_messages TO authenticated;
GRANT UPDATE (read_at) ON public.voice_direct_messages TO authenticated;
GRANT ALL ON public.voice_direct_messages TO service_role;
ALTER TABLE public.voice_direct_messages ENABLE ROW LEVEL SECURITY;
CREATE INDEX voice_dm_sender_date ON public.voice_direct_messages(sender_id, created_at DESC);
CREATE INDEX voice_dm_recipient_date ON public.voice_direct_messages(recipient_id, created_at DESC);
CREATE POLICY voice_dm_read ON public.voice_direct_messages FOR SELECT TO authenticated USING ((sender_id=(select auth.uid()) OR recipient_id=(select auth.uid())) AND NOT public.is_blocked_between(sender_id,recipient_id));
CREATE POLICY voice_dm_send ON public.voice_direct_messages FOR INSERT TO authenticated WITH CHECK (sender_id=(select auth.uid()) AND read_at IS NULL AND NOT (select public.is_suspended((select auth.uid()))) AND NOT public.is_blocked_between(sender_id,recipient_id));
CREATE POLICY voice_dm_mark_read ON public.voice_direct_messages FOR UPDATE TO authenticated USING (recipient_id=(select auth.uid()) AND NOT public.is_blocked_between(sender_id,recipient_id)) WITH CHECK (recipient_id=(select auth.uid()));
CREATE FUNCTION public.guard_voice_direct_message() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  NEW.body:=btrim(NEW.body); NEW.created_at:=now(); NEW.read_at:=NULL;
  IF public.is_blocked_between(NEW.sender_id,NEW.recipient_id) OR public.is_suspended(NEW.sender_id) THEN RAISE EXCEPTION 'Messaging unavailable'; END IF;
 ELSE
  IF NEW.id<>OLD.id OR NEW.sender_id<>OLD.sender_id OR NEW.recipient_id<>OLD.recipient_id OR NEW.body<>OLD.body OR NEW.created_at<>OLD.created_at THEN RAISE EXCEPTION 'Messages cannot be edited'; END IF;
  NEW.read_at:=now();
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER voice_direct_message_guard BEFORE INSERT OR UPDATE ON public.voice_direct_messages FOR EACH ROW EXECUTE FUNCTION public.guard_voice_direct_message();
ALTER PUBLICATION supabase_realtime ADD TABLE public.voice_direct_messages;