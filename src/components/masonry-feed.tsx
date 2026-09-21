"use client";

import Masonry from "react-masonry-css";
import Image from "next/image";

// --------------- Mock data ---------------
// 用 picsum.photos 作为占位图，后续替换为 Cloudflare R2 的真实图片 URL
const MOCK_POSTS = [
  { id: 1, src: "https://picsum.photos/seed/otk1/600/800", alt: "post 1", author: "alice_sp", likes: 42 },
  { id: 2, src: "https://picsum.photos/seed/otk2/600/400", alt: "post 2", author: "bob_otk", likes: 17 },
  { id: 3, src: "https://picsum.photos/seed/otk3/600/900", alt: "post 3", author: "carol_dd", likes: 88 },
  { id: 4, src: "https://picsum.photos/seed/otk4/600/600", alt: "post 4", author: "dave_sp", likes: 31 },
  { id: 5, src: "https://picsum.photos/seed/otk5/600/750", alt: "post 5", author: "eve_cane", likes: 55 },
  { id: 6, src: "https://picsum.photos/seed/otk6/600/500", alt: "post 6", author: "frank_m", likes: 22 },
  { id: 7, src: "https://picsum.photos/seed/otk7/600/850", alt: "post 7", author: "grace_d", likes: 76 },
  { id: 8, src: "https://picsum.photos/seed/otk8/600/450", alt: "post 8", author: "henry_sp", likes: 14 },
  { id: 9, src: "https://picsum.photos/seed/otk9/600/700", alt: "post 9", author: "iris_dd", likes: 39 },
  { id: 10, src: "https://picsum.photos/seed/otk10/600/550", alt: "post 10", author: "jack_otk", likes: 63 },
  { id: 11, src: "https://picsum.photos/seed/otk11/600/800", alt: "post 11", author: "kate_sp", likes: 91 },
  { id: 12, src: "https://picsum.photos/seed/otk12/600/650", alt: "post 12", author: "leo_cane", likes: 28 },
];

// Masonry breakpoints: columns at different viewport widths
const BREAKPOINTS = {
  default: 4,
  1280: 4,
  1024: 3,
  768: 2,
  640: 2,
  480: 1,
};

export function MasonryFeed() {
  return (
    <Masonry
      breakpointCols={BREAKPOINTS}
      className="flex w-auto -ml-3"
      columnClassName="pl-3 bg-clip-padding"
    >
      {MOCK_POSTS.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
    </Masonry>
  );
}

function PostCard({ post }: { post: typeof MOCK_POSTS[0] }) {
  return (
    <div className="mb-3 group relative rounded-lg overflow-hidden bg-card border border-border/40 cursor-pointer hover:border-rose-500/50 transition-all duration-200">
      {/* Image */}
      <div className="relative w-full">
        <Image
          src={post.src}
          alt={post.alt}
          width={600}
          height={800}
          className="w-full h-auto object-cover group-hover:scale-[1.02] transition-transform duration-300"
          unoptimized // use Next.js image optimization when R2 is connected
        />
      </div>

      {/* Hover overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-end p-3">
        <div className="flex items-center justify-between w-full text-white text-sm">
          <span className="font-medium">@{post.author}</span>
          <span className="flex items-center gap-1">
            <HeartIcon />
            {post.likes}
          </span>
        </div>
      </div>
    </div>
  );
}

function HeartIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="currentColor"
      className="w-4 h-4 text-rose-400"
    >
      <path d="M11.645 20.91l-.007-.003-.022-.012a15.247 15.247 0 01-.383-.218 25.18 25.18 0 01-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0112 5.052 5.5 5.5 0 0116.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 01-4.244 3.17 15.247 15.247 0 01-.383.219l-.022.012-.007.004-.003.001a.752.752 0 01-.704 0l-.003-.001z" />
    </svg>
  );
}
