import { Search } from "lucide-react";

export function RightSidebar() {
  return (
    <div data-site-right-sidebar className="w-[350px] shrink-0 hidden lg:block pl-8 py-3">
      <div className="w-[300px] fixed h-screen flex flex-col gap-4">
        {/* Search Bar */}
        <div className="relative sticky top-0 py-1 bg-background z-10">
          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-muted-foreground">
            <Search className="w-[18px] h-[18px]" />
          </div>
          <input 
            type="text" 
            placeholder="Search" 
            className="w-full bg-muted/50 text-foreground rounded-full py-[11px] pl-12 pr-4 focus:outline-none focus:ring-1 focus:ring-rose-500 focus:bg-background border border-transparent focus:border-rose-500 transition text-[15px]"
          />
        </div>

        {/* Trending Box */}
        <div className="bg-card rounded-2xl p-4 mt-2 border border-border/50 shadow-sm">
          <h2 className="text-[20px] font-extrabold mb-4 text-foreground">What&apos;s happening</h2>
          <div className="space-y-5">
            <div className="cursor-pointer group">
              <p className="text-[13px] text-muted-foreground leading-tight group-hover:text-rose-400 transition-colors">Trending in Art</p>
              <p className="font-bold text-[15px] text-foreground mt-0.5 leading-tight">#DigitalArt</p>
              <p className="text-[13px] text-muted-foreground mt-0.5 leading-tight">4,021 posts</p>
            </div>
            <div className="cursor-pointer group">
              <p className="text-[13px] text-muted-foreground leading-tight group-hover:text-rose-400 transition-colors">Trending in Photography</p>
              <p className="font-bold text-[15px] text-foreground mt-0.5 leading-tight">#Studio</p>
              <p className="text-[13px] text-muted-foreground mt-0.5 leading-tight">2,500 posts</p>
            </div>
            <div className="cursor-pointer group">
              <p className="text-[13px] text-muted-foreground leading-tight group-hover:text-rose-400 transition-colors">Trending</p>
              <p className="font-bold text-[15px] text-foreground mt-0.5 leading-tight">#NSFW</p>
              <p className="text-[13px] text-muted-foreground mt-0.5 leading-tight">8,930 posts</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
