import fs from 'fs';

let content = fs.readFileSync('src/lib/supabase/types.ts', 'utf-8');

// Export an extended type in types.ts
if (!content.includes('trail_posts?: any[]')) {
  content = content.replace(
    /export type PostWithAuthor = Database\["public"\]\["Tables"\]\["posts"\]\["Row"\] & \{/,
    `export type PostWithAuthor = Database["public"]["Tables"]["posts"]["Row"] & {\n  trail_posts?: any[];`
  );
}
fs.writeFileSync('src/lib/supabase/types.ts', content);
