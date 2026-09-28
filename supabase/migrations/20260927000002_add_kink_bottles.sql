-- Migration: Add Interactive Kink Bottles (UGC Bottle Builder)
-- Date: 2026-09-27

-- 1. Create `bottle_templates` table
CREATE TABLE public.bottle_templates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    creator_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL, -- Null creator means it's an official platform template
    title TEXT NOT NULL,
    description TEXT,
    sections JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. Create `user_bottles` table
CREATE TABLE public.user_bottles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    template_id UUID REFERENCES public.bottle_templates(id) ON DELETE CASCADE NOT NULL,
    answers JSONB NOT NULL DEFAULT '{}'::jsonb,
    color_hex TEXT DEFAULT '#FF69B4', -- Users can customize their bottle liquid color
    is_pinned BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(user_id, template_id) -- A user typically only has one set of answers per template
);

-- 3. Enable RLS
ALTER TABLE public.bottle_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_bottles ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies for `bottle_templates`
-- Everyone can read all templates
CREATE POLICY "Templates are viewable by everyone" ON public.bottle_templates
    FOR SELECT USING (true);

-- Authenticated users can create templates
CREATE POLICY "Users can create templates" ON public.bottle_templates
    FOR INSERT WITH CHECK (auth.uid() = creator_id);
    
-- Users can delete their own templates
CREATE POLICY "Users can delete their own templates" ON public.bottle_templates
    FOR DELETE USING (auth.uid() = creator_id);


-- 5. RLS Policies for `user_bottles`
-- Read policy: Anyone can see everyone's filled bottles
CREATE POLICY "User bottles are viewable by everyone" ON public.user_bottles
    FOR SELECT USING (true);

-- Insert policy: User can insert their own
CREATE POLICY "Users can create their own bottle answers" ON public.user_bottles
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Update policy: User can update their own
CREATE POLICY "Users can update their own bottle answers" ON public.user_bottles
    FOR UPDATE USING (auth.uid() = user_id);
    
-- Delete policy: User can delete their own
CREATE POLICY "Users can delete their own bottle answers" ON public.user_bottles
    FOR DELETE USING (auth.uid() = user_id);


-- 6. Insert an official "SP 小圈" default template
INSERT INTO public.bottle_templates (title, description, sections)
VALUES (
    'bottle_title',
    'bottle_desc',
    ''[{"section_name":"degree","labels":["degree_light","degree_mild","degree_moderate","degree_heavy","degree_severe"]},{"section_name":"type","labels":["type_practice","type_discipline","type_roleplay","type_bondage","type_joyful","type_warm","type_serious"]},{"section_name":"body_parts","labels":["part_buttocks","part_cleft","part_thigh_back","part_thigh_front","part_calf","part_palm","part_sole","part_back","part_chest","part_face"]},{"section_name":"tools","labels":["tool_hand","tool_ruler","tool_leather","tool_cane","tool_paddle","tool_rubber","tool_acrylic","tool_hairbrush","tool_flogger","tool_bullwhip","tool_crop","tool_cable","tool_jump_rope"]},{"section_name":"postures","labels":["posture_otk","posture_flat","posture_kneeling","posture_desk","posture_stand_wall","posture_stand_leg","posture_diaper"]},{"section_name":"atmosphere","labels":["atmos_ritual","atmos_shame","atmos_oppressive","atmos_secure","atmos_controlling","atmos_insecure","atmos_submissive"]},{"section_name":"additional","labels":["add_stand","add_kneel","add_reflection","add_copy","add_ginger","add_expose","add_toys","add_spank_pussy","add_spank_asshole"]},{"section_name":"others","labels":["other_aftercare","other_beg","other_multiplayer","other_punish_period","other_formal","other_cosplay","other_reheat","other_diary"]}]'::jsonb
);
