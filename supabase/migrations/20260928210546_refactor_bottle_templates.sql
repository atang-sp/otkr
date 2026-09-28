-- Migration: Refactor Bottle Templates for Schema-driven UGC
-- Date: 2026-09-28

-- 1. Alter bottle_templates table
-- Rename sections to schema for better semantics (JSON/JSONB array of fields)
ALTER TABLE public.bottle_templates
  RENAME COLUMN sections TO "schema";

-- Add usage_count to track how many times a template has been used
ALTER TABLE public.bottle_templates
  ADD COLUMN usage_count INTEGER DEFAULT 0 NOT NULL;

-- Add is_public to allow users to keep templates private
ALTER TABLE public.bottle_templates
  ADD COLUMN is_public BOOLEAN DEFAULT true NOT NULL;

-- Add updated_at for tracking modifications
ALTER TABLE public.bottle_templates
  ADD COLUMN updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL;

-- 2. Add an updated_at trigger for bottle_templates
-- Create a generic trigger function if it doesn't already exist
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
   NEW.updated_at = timezone('utc'::text, now());
   RETURN NEW;
END;
$$ language 'plpgsql';

-- Attach the trigger to bottle_templates
DROP TRIGGER IF EXISTS on_bottle_templates_updated ON public.bottle_templates;
CREATE TRIGGER on_bottle_templates_updated
  BEFORE UPDATE ON public.bottle_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Trigger to auto-increment usage_count on new user_bottles
CREATE OR REPLACE FUNCTION public.increment_template_usage_count()
RETURNS TRIGGER AS $$
BEGIN
   UPDATE public.bottle_templates
   SET usage_count = usage_count + 1
   WHERE id = NEW.template_id;
   RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS on_user_bottle_created ON public.user_bottles;
CREATE TRIGGER on_user_bottle_created
  AFTER INSERT ON public.user_bottles
  FOR EACH ROW
  EXECUTE FUNCTION public.increment_template_usage_count();

