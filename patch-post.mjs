import fs from 'fs';

let content = fs.readFileSync('src/app/post/[id]/page.tsx', 'utf-8');

const anchor = `  const post = rawPost as unknown as PostWithAuthor;`;
const addition = `  let post = rawPost as unknown as PostWithAuthor;

  if (post.trail_ids && post.trail_ids.length > 0) {
    const { data: trails } = await supabase
      .from("posts")
      .select("*, profiles:author_id (username, avatar_url)")
      .in("id", post.trail_ids);
      
    if (trails) {
      const trailMap = new Map(trails.map(t => [t.id, t]));
      post.trail_posts = post.trail_ids.map(id => trailMap.get(id)).filter(Boolean);
    }
  }
`;

content = content.replace(anchor, addition);
fs.writeFileSync('src/app/post/[id]/page.tsx', content);
