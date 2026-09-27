import fs from 'fs';

let content = fs.readFileSync('src/app/profile/[username]/page.tsx', 'utf-8');

const anchor = `  // Fetch current user liked and reposted post IDs for Feed`;
const addition = `
  // Fetch trail posts for reblog chains
  const allTrailIds = new Set<string>();
  posts.forEach(p => {
    if (p.trail_ids && p.trail_ids.length > 0) {
      p.trail_ids.forEach(id => allTrailIds.add(id));
    }
  });

  let trailPostsMap = new Map();
  if (allTrailIds.size > 0) {
    const { data: trails } = await supabase
      .from("posts")
      .select("*, profiles:author_id (username, avatar_url)")
      .in("id", Array.from(allTrailIds));
      
    if (trails) trails.forEach(t => trailPostsMap.set(t.id, t));
  }
  
  posts = posts.map(p => ({
    ...p,
    trail_posts: p.trail_ids?.map(id => trailPostsMap.get(id)).filter(Boolean) || []
  }));

`;

content = content.replace(anchor, addition + anchor);
fs.writeFileSync('src/app/profile/[username]/page.tsx', content);
