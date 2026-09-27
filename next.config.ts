import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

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
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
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
      // Existing R2 images remain readable after changing storage providers.
      {
        protocol: "https",
        hostname: "*.r2.dev",
      },
      ...(r2RemotePattern ? [r2RemotePattern] : []),
    ],
  },
};

export default withNextIntl(nextConfig);
