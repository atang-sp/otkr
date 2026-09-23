-- These two codes were published in the repository and are still unused in
-- production. Keep every member-issued invitation and every consumed code.
DO $$
BEGIN
  IF (
    SELECT count(*) FROM public.invites
    WHERE code IN ('OTKR2026', 'MASTER01')
      AND created_by IS NULL
      AND used_by IS NULL
  ) <> 2 THEN
    RAISE EXCEPTION 'Public seed invitation state changed; review before retiring it.';
  END IF;
END;
$$;

DELETE FROM public.invites
WHERE code IN ('OTKR2026', 'MASTER01')
  AND created_by IS NULL
  AND used_by IS NULL;
