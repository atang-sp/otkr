-- Add a private bucket for new images; do not change existing buckets or URLs.
INSERT INTO storage.buckets(id,name,public) VALUES('post-media','post-media',false) ON CONFLICT(id) DO NOTHING;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id='post-media' AND public) THEN
    RAISE EXCEPTION 'post-media must be private; review the existing bucket before deployment';
  END IF;
END $$;
CREATE POLICY "Upload own parity post media" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id='post-media' AND (storage.foldername(name))[1]=auth.uid()::text AND public.users_can_interact(auth.uid()));
CREATE POLICY "Read visible parity post media" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='post-media'
    AND (name LIKE '%-sd.webp' OR EXISTS (
      SELECT 1 FROM public.profiles viewer WHERE viewer.id=auth.uid() AND viewer.is_premium
    )) AND EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.parent_post_id IS NULL AND p.root_post_id IS NULL
      AND (storage.foldername(name))[1]=p.author_id::text
      AND ('otkr-media://post-media/'||name IN (p.image_url,p.compressed_image_url))
  ));
-- Cleanup needs SELECT even when publishing failed and no post exists. Only the
-- uploader can read its own orphan; this grants no access to another owner.
CREATE POLICY "Read own parity post uploads" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='post-media' AND (storage.foldername(name))[1]=auth.uid()::text AND public.users_can_interact(auth.uid()));
CREATE POLICY "Delete own parity post media" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id='post-media' AND (storage.foldername(name))[1]=auth.uid()::text AND public.users_can_interact(auth.uid()));
