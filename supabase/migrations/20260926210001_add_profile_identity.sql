-- ============================================================
-- Feature 6: 圈内身份与偏好标识 (BDSM Roles & Identity)
-- ============================================================

ALTER TABLE public.profiles 
ADD COLUMN role TEXT,
ADD COLUMN pronouns TEXT,
ADD COLUMN kinks TEXT[] DEFAULT '{}',
ADD COLUMN location_region TEXT;

COMMENT ON COLUMN public.profiles.role IS 'BDSM/Spanking 角色，例如：Dom, Sub, Spanker, Spankee, Switch 等';
COMMENT ON COLUMN public.profiles.pronouns IS '人称代词，例如：he/him, she/her, they/them';
COMMENT ON COLUMN public.profiles.kinks IS 'XP/爱好标签数组，例如：[''OTK'', ''Paddle'', ''Domestic Discipline'']';
COMMENT ON COLUMN public.profiles.location_region IS '大致地区（用于同城匹配），例如：Tokyo, New York, 广东';
