import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      // Dev mock images (picsum)
      {
        protocol: "https",
        hostname: "picsum.photos",
      },
      // Supabase Storage
      {
        protocol: "https",
        hostname: "*.supabase.co",
      },
      // Production: Cloudflare R2 public bucket
      // Replace <YOUR_ACCOUNT_ID> with your actual Cloudflare account ID
      {
        protocol: "https",
        hostname: "*.r2.dev",
      },
    ],
  },
};

export default nextConfig;
