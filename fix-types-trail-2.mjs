import fs from 'fs';

let content = fs.readFileSync('src/lib/supabase/types.ts', 'utf-8');

// Replace export type PostWithAuthor
content = content.replace(
  /export type PostWithAuthor = Post & {([\s\S]*?)};/,
  `export type PostWithAuthor = Post & {$1  trail_posts?: any[];\n};`
);

fs.writeFileSync('src/lib/supabase/types.ts', content);
