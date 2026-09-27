import fs from 'fs';

let content = fs.readFileSync('src/components/masonry-feed.tsx', 'utf-8');

if (!content.includes('import { TrailRenderer }')) {
  content = content.replace(
    `import { ReblogDialog } from "./reblog-dialog";`,
    `import { ReblogDialog } from "./reblog-dialog";\nimport { TrailRenderer } from "./trail-renderer";`
  );
}

const anchor = `{/* Caption (only for image posts, text posts show it above) */}`;
const replacement = `
        {/* Trails */}
        {post.trail_posts && post.trail_posts.length > 0 && (
          <TrailRenderer trail={post.trail_posts} />
        )}
        
        {/* Caption (only for image posts, text posts show it above) */}`;
content = content.replace(anchor, replacement);

fs.writeFileSync('src/components/masonry-feed.tsx', content);
