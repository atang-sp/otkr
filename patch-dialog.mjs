import fs from 'fs';
let content = fs.readFileSync('src/components/reblog-dialog.tsx', 'utf-8');
content = content.replace('import { Textarea } from "@/components/ui/textarea";', '');
content = content.replace('import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";', '');

// Replace Textarea
content = content.replace(
  /<Textarea[\s\S]*?\/>/,
  `<textarea placeholder="Add a comment... (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} className="w-full min-h-[100px] flex rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50" />`
);

// Replace Select
content = content.replace(
  /<Select value={visibility} onValueChange={\(val: any\) => setVisibility\(val\)}>[\s\S]*?<\/Select>/,
  `<select value={visibility} onChange={(e) => setVisibility(e.target.value as any)} className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50">
    <option value="public" className="bg-background">Public</option>
    <option value="followers_only" className="bg-background">Followers Only</option>
    <option value="mutuals_only" className="bg-background">Mutuals Only</option>
    <option value="private" className="bg-background">Private (Only You)</option>
  </select>`
);
fs.writeFileSync('src/components/reblog-dialog.tsx', content);
