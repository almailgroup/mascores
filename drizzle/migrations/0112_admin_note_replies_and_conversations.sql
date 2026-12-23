ALTER TABLE public.admin_messages ADD COLUMN message_kind text NOT NULL DEFAULT 'note', ADD COLUMN reply_text text, ADD COLUMN replied_at timestamptz;
ALTER TABLE public.admin_messages ADD CONSTRAINT admin_messages_kind_valid CHECK (message_kind IN ('note','chat'));
CREATE INDEX admin_messages_conversation_idx ON public.admin_messages(sender_id,created_at DESC,id DESC);
ALTER POLICY "recipient reads admin messages" ON public.admin_messages USING (((recipient_id=(SELECT auth.uid()) OR sender_id=(SELECT auth.uid())) AND ((SELECT public.is_main_admin((SELECT auth.uid()))) OR (SELECT public.is_admin((SELECT auth.uid()))) OR (SELECT public.has_grant((SELECT auth.uid()),'notes',NULL)))));
ALTER POLICY "recipient marks admin messages read" ON public.admin_messages USING (recipient_id=(SELECT auth.uid()) AND ((SELECT public.is_main_admin((SELECT auth.uid()))) OR (SELECT public.is_admin((SELECT auth.uid()))) OR (SELECT public.has_grant((SELECT auth.uid()),'notes',NULL)))) WITH CHECK (recipient_id=(SELECT auth.uid()) AND ((SELECT public.is_main_admin((SELECT auth.uid()))) OR (SELECT public.is_admin((SELECT auth.uid()))) OR (SELECT public.has_grant((SELECT auth.uid()),'notes',NULL))));
CREATE FUNCTION public.reply_admin_note(_message uuid,_body text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=(SELECT auth.uid());
BEGIN
 IF uid IS NULL OR NOT public.is_main_admin(uid) THEN RAISE EXCEPTION 'Not allowed'; END IF;
 IF _body IS NULL OR btrim(_body)='' OR length(_body)>10000 THEN RAISE EXCEPTION 'Write a reply of up to 10000 characters'; END IF;
 UPDATE public.admin_messages SET reply_text=btrim(_body),replied_at=now(),read_at=coalesce(read_at,now()) WHERE id=_message AND recipient_id=uid AND message_kind='note';
 IF NOT FOUND THEN RAISE EXCEPTION 'Note message not found'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.reply_admin_note(uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.reply_admin_note(uuid,text) TO authenticated,service_role;
CREATE FUNCTION public.send_admin_chat(_body text,_recipient uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=(SELECT auth.uid()); target uuid; n text; u text; a text; sent boolean:=false;
BEGIN
 IF uid IS NULL OR NOT (public.is_main_admin(uid) OR public.is_admin(uid) OR public.has_grant(uid,'notes',NULL)) THEN RAISE EXCEPTION 'Not allowed'; END IF;
 IF _body IS NULL OR btrim(_body)='' OR length(_body)>10000 THEN RAISE EXCEPTION 'Write a message of up to 10000 characters'; END IF;
 SELECT coalesce(nullif(display_name,''),nullif(username,''),'Admin'),username,avatar_url INTO n,u,a FROM public.profiles WHERE id=uid;
 IF public.is_main_admin(uid) THEN
  IF _recipient IS NULL OR _recipient=uid OR NOT (public.is_admin(_recipient) OR public.has_grant(_recipient,'notes',NULL)) THEN RAISE EXCEPTION 'Choose an admin'; END IF;
  INSERT INTO public.admin_messages(sender_id,recipient_id,sender_name,sender_username,sender_avatar,body,message_kind) VALUES(uid,_recipient,coalesce(n,'Admin'),u,a,btrim(_body),'chat');
 ELSE
  IF _recipient IS NOT NULL AND NOT public.is_main_admin(_recipient) THEN RAISE EXCEPTION 'Messages go only to the main admin'; END IF;
  FOR target IN SELECT id FROM public.main_admin_ids() AS id WHERE id<>uid AND (_recipient IS NULL OR id=_recipient) LOOP
   INSERT INTO public.admin_messages(sender_id,recipient_id,sender_name,sender_username,sender_avatar,body,message_kind) VALUES(uid,target,coalesce(n,'Admin'),u,a,btrim(_body),'chat'); sent:=true;
  END LOOP;
  IF NOT sent THEN RAISE EXCEPTION 'No main admin to send to'; END IF;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.send_admin_chat(text,uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.send_admin_chat(text,uuid) TO authenticated,service_role;