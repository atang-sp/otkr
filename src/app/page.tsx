import { MasonryFeed } from "@/components/masonry-feed";

export default function HomePage() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      {/* Page header */}
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-foreground">Explore</h1>
        <p className="text-sm text-muted-foreground">
          A private community · Invite only
        </p>
      </div>

      {/* Masonry photo feed */}
      <MasonryFeed />
    </div>
  );
}
