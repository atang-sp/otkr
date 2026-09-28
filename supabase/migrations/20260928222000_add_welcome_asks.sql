-- ============================================================
-- 注册成功后自动发送“提问箱”破冰问题
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_profile_created_send_asks()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  -- Insert 2 icebreaker asks
  INSERT INTO public.asks (recipient_id, asker_id, content, is_anonymous)
  VALUES 
    (NEW.id, NEW.id, '欢迎来到 OTKr！你在圈子里最看重什么特质？', true),
    (NEW.id, NEW.id, '测一测主页的属性瓶子，分享一下结果？', true);
  
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_profile_created_send_asks ON public.profiles;

CREATE TRIGGER on_profile_created_send_asks
  AFTER INSERT ON public.profiles
  FOR EACH ROW EXECUTE PROCEDURE public.handle_profile_created_send_asks();
