CREATE OR REPLACE FUNCTION public.direct_message_push()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','extensions' AS $fn$
DECLARE prefs jsonb; sender_name text; preview_en text; preview_ar text; push_id uuid;
BEGIN
  IF NEW.sender_id = NEW.recipient_id THEN RETURN NEW; END IF;
  SELECT notification_preferences INTO prefs FROM public.profiles WHERE id = NEW.recipient_id;
  IF NOT FOUND OR coalesce(prefs->>'messages','true') = 'false' THEN RETURN NEW; END IF;
  SELECT coalesce(nullif(display_name,''), nullif(username,''), 'MaScores') INTO sender_name FROM public.profiles WHERE id = NEW.sender_id;
  IF NEW.attachment_kind = 'image' THEN preview_en := '📷 Photo'; preview_ar := '📷 صورة';
  ELSIF NEW.attachment_kind = 'audio' THEN preview_en := '🎤 Voice message'; preview_ar := '🎤 رسالة صوتية';
  ELSE preview_en := left(coalesce(nullif(NEW.body,''),'New message'), 180); preview_ar := left(coalesce(nullif(NEW.body,''),'رسالة جديدة'), 180);
  END IF;
  INSERT INTO public.push_broadcasts(kind,title_en,body_en,title_ar,body_ar,path,audience_type,audience_user_id,created_by)
  VALUES ('message', left(coalesce(sender_name,'MaScores'),120), preview_en, left(coalesce(sender_name,'MaScores'),120), preview_ar,
          '/voice/messages?to=' || NEW.sender_id, 'user', NEW.recipient_id, NEW.sender_id)
  RETURNING id INTO push_id;
  PERFORM net.http_post(url := 'https://ontmfbptthwipfzlywwh.supabase.co/functions/v1/send-match-alert',
    body := jsonb_build_object('broadcastId', push_id), headers := '{"Content-Type":"application/json"}'::jsonb);
  RETURN NEW;
EXCEPTION WHEN others THEN
  -- An alert problem must never stop the message itself.
  RETURN NEW;
END $fn$;

DROP TRIGGER IF EXISTS voice_direct_message_push ON public.voice_direct_messages;
CREATE TRIGGER voice_direct_message_push AFTER INSERT ON public.voice_direct_messages
FOR EACH ROW EXECUTE FUNCTION public.direct_message_push();

CREATE OR REPLACE FUNCTION public.admin_message_push()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','extensions' AS $fn$
DECLARE preview_en text; preview_ar text; push_id uuid;
BEGIN
  -- Only a main admin is ever alerted about admin messages.
  IF NOT public.is_main_admin(NEW.recipient_id) THEN RETURN NEW; END IF;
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
END $fn$;

DROP TRIGGER IF EXISTS admin_message_push ON public.admin_messages;
CREATE TRIGGER admin_message_push AFTER INSERT ON public.admin_messages
FOR EACH ROW EXECUTE FUNCTION public.admin_message_push();

REVOKE ALL ON FUNCTION public.direct_message_push() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_message_push() FROM PUBLIC, anon, authenticated;