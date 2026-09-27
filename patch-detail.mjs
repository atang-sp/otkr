import fs from 'fs';

let content = fs.readFileSync('src/app/post/[id]/page.tsx', 'utf-8');

if (!content.includes('import { TrailRenderer }')) {
  content = content.replace(
    `import { cn } from "@/lib/utils";`,
    `import { cn } from "@/lib/utils";\nimport { TrailRenderer } from "@/components/trail-renderer";`
  );
}

const anchor = `{post.caption && (`;
const replacement = `
          {/* Trails */}
          {post.trail_posts && post.trail_posts.length > 0 && (
            <div className="mb-2">
              <TrailRenderer trail={post.trail_posts} />
            </div>
          )}
          
          {post.caption && (`;
content = content.replace(anchor, replacement);

fs.writeFileSync('src/app/post/[id]/page.tsx', content);
