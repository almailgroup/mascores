INSERT INTO public.admin_messages(sender_id,recipient_id,sender_name,sender_username,sender_avatar,body,message_kind,created_at,read_at)
SELECT m.recipient_id,m.sender_id,coalesce(nullif(p.display_name,''),nullif(p.username,''),'Admin'),p.username,p.avatar_url,
 CASE WHEN btrim(m.body)<>'' THEN '↩ '||left(btrim(m.body),120)||CASE WHEN length(btrim(m.body))>120 THEN '…' ELSE '' END||E'\n\n' ELSE '' END||m.reply_text,
 'chat',coalesce(m.replied_at,now()),coalesce(m.replied_at,now())
FROM public.admin_messages m LEFT JOIN public.profiles p ON p.id=m.recipient_id
WHERE m.message_kind='note' AND m.reply_text IS NOT NULL;
COMMENT ON COLUMN public.admin_messages.reply_text IS 'DEPRECATED: note replies are sent as chat rows';
COMMENT ON COLUMN public.admin_messages.replied_at IS 'DEPRECATED: note replies are sent as chat rows';
CREATE OR REPLACE FUNCTION public.reply_admin_note(_message uuid,_body text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=(SELECT auth.uid()); target uuid; note_body text; n text; u text; a text;
BEGIN
 IF uid IS NULL OR NOT public.is_main_admin(uid) THEN RAISE EXCEPTION 'Not allowed'; END IF;
 IF _body IS NULL OR btrim(_body)='' OR length(_body)>10000 THEN RAISE EXCEPTION 'Write a reply of up to 10000 characters'; END IF;
 UPDATE public.admin_messages SET read_at=coalesce(read_at,now()) WHERE id=_message AND recipient_id=uid AND message_kind='note' RETURNING sender_id,btrim(body) INTO target,note_body;
 IF NOT FOUND THEN RAISE EXCEPTION 'Note message not found'; END IF;
 SELECT coalesce(nullif(display_name,''),nullif(username,''),'Admin'),username,avatar_url INTO n,u,a FROM public.profiles WHERE id=uid;
 INSERT INTO public.admin_messages(sender_id,recipient_id,sender_name,sender_username,sender_avatar,body,message_kind)
 VALUES(uid,target,coalesce(n,'Admin'),u,a,
  CASE WHEN note_body<>'' THEN '↩ '||left(note_body,120)||CASE WHEN length(note_body)>120 THEN '…' ELSE '' END||E'\n\n' ELSE '' END||btrim(_body),'chat');
END $$;
CREATE OR REPLACE FUNCTION public.admin_message_push() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','extensions' AS $function$
DECLARE preview_en text; preview_ar text; push_id uuid;
BEGIN
  -- Every admin message alerts its recipient, main admin or helper.
  IF NEW.recipient_id=NEW.sender_id THEN RETURN NEW; END IF;
  preview_en := left(coalesce(nullif(btrim(NEW.body),''), '📷 Photo'), 180);
  preview_ar := left(coalesce(nullif(btrim(NEW.body),''), '📷 صورة'), 180);
  INSERT INTO public.push_broadcasts(kind,title_en,body_en,title_ar,body_ar,path,audience_type,audience_user_id,created_by)
  VALUES ('admin_message', left('Admin message · ' || NEW.sender_name,120), preview_en, left('رسالة إدارة · ' || NEW.sender_name,120), preview_ar,
          '/admin?tab=admin%20messages', 'user', NEW.recipient_id, NEW.sender_id)
  RETURNING id INTO push_id;
  PERFORM net.http_post(url := 'https://ontmfbptthwipfzlywwh.supabase.co/functions/v1/send-match-alert',
    body := jsonb_build_object('broadcastId', push_id), headers := '{"Content-Type":"application/json"}'::jsonb);
  RETURN NEW;
EXCEPTION WHEN others THEN
  RETURN NEW;
END $function$;