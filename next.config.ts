import type { NextConfig } from "next";

const r2PublicUrl = process.env.R2_PUBLIC_URL;
const r2RemotePattern = (() => {
  if (!r2PublicUrl) return null;

  try {
    const url = new URL(r2PublicUrl);
    if (url.protocol !== "https:") return null;
    url.pathname = `${url.pathname.replace(/\/$/, "")}/**`;
    url.search = "";
    return url;
  } catch {
    return null;
  }
})();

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
      ...(r2RemotePattern ? [r2RemotePattern] : []),
    ],
  },
};

export default nextConfig;
