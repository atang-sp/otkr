-- 1. Create notification type enum
CREATE TYPE public.notification_type AS ENUM (
    'LIKE',
    'COMMENT',
    'REPOST',
    'FOLLOW',
    'INVITE_JOINED'
);

-- 2. Create notifications table
CREATE TABLE public.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    type public.notification_type NOT NULL,
    post_id UUID REFERENCES public.posts(id) ON DELETE CASCADE,
    comment_id UUID REFERENCES public.comments(id) ON DELETE CASCADE,
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Indexes for performance
CREATE INDEX notifications_recipient_id_created_at_idx ON public.notifications (recipient_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON public.notifications (recipient_id) WHERE is_read = false;

-- 4. RLS Policies
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Notifications are viewable by recipient"
    ON public.notifications FOR SELECT
    TO authenticated USING (auth.uid() = recipient_id);

CREATE POLICY "Users can update own notifications"
    ON public.notifications FOR UPDATE
    TO authenticated USING (auth.uid() = recipient_id)
    WITH CHECK (auth.uid() = recipient_id);

-- Restrict update to is_read only
REVOKE UPDATE ON public.notifications FROM authenticated;
GRANT UPDATE (is_read) ON public.notifications TO authenticated;

-- 5. Triggers for generating notifications

-- LIKE trigger
CREATE OR REPLACE FUNCTION public.handle_notification_like()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    target_user_id UUID;
BEGIN
    SELECT author_id INTO target_user_id FROM public.posts WHERE id = NEW.post_id;
    
    IF NEW.user_id != target_user_id THEN
        INSERT INTO public.notifications (recipient_id, actor_id, type, post_id)
        VALUES (target_user_id, NEW.user_id, 'LIKE', NEW.post_id);
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_like_notification
    AFTER INSERT ON public.likes
    FOR EACH ROW EXECUTE PROCEDURE public.handle_notification_like();

-- REPOST trigger
CREATE OR REPLACE FUNCTION public.handle_notification_repost()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    target_user_id UUID;
BEGIN
    SELECT author_id INTO target_user_id FROM public.posts WHERE id = NEW.post_id;
    
    IF NEW.user_id != target_user_id THEN
        INSERT INTO public.notifications (recipient_id, actor_id, type, post_id)
        VALUES (target_user_id, NEW.user_id, 'REPOST', NEW.post_id);
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_repost_notification
    AFTER INSERT ON public.reposts
    FOR EACH ROW EXECUTE PROCEDURE public.handle_notification_repost();

-- COMMENT trigger
CREATE OR REPLACE FUNCTION public.handle_notification_comment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    target_user_id UUID;
BEGIN
    SELECT author_id INTO target_user_id FROM public.posts WHERE id = NEW.post_id;
    
    IF NEW.author_id != target_user_id THEN
        INSERT INTO public.notifications (recipient_id, actor_id, type, post_id, comment_id)
        VALUES (target_user_id, NEW.author_id, 'COMMENT', NEW.post_id, NEW.id);
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_comment_notification
    AFTER INSERT ON public.comments
    FOR EACH ROW EXECUTE PROCEDURE public.handle_notification_comment();

-- FOLLOW trigger
CREATE OR REPLACE FUNCTION public.handle_notification_follow()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    IF NEW.follower_id != NEW.following_id THEN
        INSERT INTO public.notifications (recipient_id, actor_id, type)
        VALUES (NEW.following_id, NEW.follower_id, 'FOLLOW');
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_follow_notification
    AFTER INSERT ON public.follows
    FOR EACH ROW EXECUTE PROCEDURE public.handle_notification_follow();

-- INVITE_JOINED trigger
CREATE OR REPLACE FUNCTION public.handle_notification_invite_joined()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    IF NEW.invited_by IS NOT NULL THEN
        INSERT INTO public.notifications (recipient_id, actor_id, type)
        VALUES (NEW.invited_by, NEW.id, 'INVITE_JOINED');
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_profile_created_notification
    AFTER INSERT ON public.profiles
    FOR EACH ROW EXECUTE PROCEDURE public.handle_notification_invite_joined();

-- Cleanup triggers (Optional but good UX)
CREATE OR REPLACE FUNCTION public.handle_notification_unlike()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    DELETE FROM public.notifications 
    WHERE actor_id = OLD.user_id AND post_id = OLD.post_id AND type = 'LIKE';
    RETURN OLD;
END;
$$;

CREATE TRIGGER on_unlike_notification
    AFTER DELETE ON public.likes
    FOR EACH ROW EXECUTE PROCEDURE public.handle_notification_unlike();

CREATE OR REPLACE FUNCTION public.handle_notification_unrepost()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    DELETE FROM public.notifications 
    WHERE actor_id = OLD.user_id AND post_id = OLD.post_id AND type = 'REPOST';
    RETURN OLD;
END;
$$;

CREATE TRIGGER on_unrepost_notification
    AFTER DELETE ON public.reposts
    FOR EACH ROW EXECUTE PROCEDURE public.handle_notification_unrepost();

CREATE OR REPLACE FUNCTION public.handle_notification_unfollow()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
    DELETE FROM public.notifications 
    WHERE actor_id = OLD.follower_id AND recipient_id = OLD.following_id AND type = 'FOLLOW';
    RETURN OLD;
END;
$$;

CREATE TRIGGER on_unfollow_notification
    AFTER DELETE ON public.follows
    FOR EACH ROW EXECUTE PROCEDURE public.handle_notification_unfollow();
