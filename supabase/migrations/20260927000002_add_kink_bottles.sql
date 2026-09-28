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
    'SP纯小圈基础属性档案',
    '专门针对纯SP、管教、纪律爱好者的属性测试瓶。由官方提供。',
    '[
      {
        "section_name": "工具偏好 (Tools)",
        "labels": ["巴掌", "戒尺", "藤条", "皮带", "拍子 (Paddle)", "拖鞋/鞋底", "数据线/软管"]
      },
      {
        "section_name": "规矩与惩罚 (Rules)",
        "labels": ["罚站/面壁", "罚跪", "抄写/检讨", "保持姿势", "报数", "禁足/没收手机"]
      },
      {
        "section_name": "身份与设定 (Roles)",
        "labels": ["严管/严主", "慈管/慈主", "散养", "师生", "家长设定", "纯实践", "纯网慕"]
      },
      {
        "section_name": "情绪与互动 (Emotions)",
        "labels": ["犯错纯罚", "无理由/情趣", "打后安抚", "说教/讲道理", "允许撒娇求饶", "憋着不许哭", "Brat(皮/讨打)"]
      }
    ]'::jsonb
);
