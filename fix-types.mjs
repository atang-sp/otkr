import fs from 'fs';

let content = fs.readFileSync('src/lib/supabase/types.ts', 'utf-8');

// Insert into Row
content = content.replace(
  /visibility: Database\["public"\]\["Enums"\]\["post_visibility"\]/,
  `visibility: Database["public"]["Enums"]["post_visibility"]\n          parent_post_id: string | null\n          root_post_id: string | null\n          trail_ids: string[] | null`
);

// Insert into Insert & Update using global replacement
content = content.replace(
  /visibility\?: Database\["public"\]\["Enums"\]\["post_visibility"\]/g,
  `visibility?: Database["public"]["Enums"]["post_visibility"]\n          parent_post_id?: string | null\n          root_post_id?: string | null\n          trail_ids?: string[] | null`
);

fs.writeFileSync('src/lib/supabase/types.ts', content);
