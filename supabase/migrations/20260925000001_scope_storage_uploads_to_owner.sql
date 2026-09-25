-- Match the owner-first object keys used by the image storage adapter.
DROP POLICY IF EXISTS "Allow authenticated uploads to posts bucket" ON storage.objects;
CREATE POLICY "Allow authenticated uploads to posts bucket"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'posts'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );
