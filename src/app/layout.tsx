import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Sidebar } from "@/components/sidebar";
import { RightSidebar } from "@/components/right-sidebar";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "OTKr — A home for the spanko community",
  description: "A private, invite-only community for spanking enthusiasts.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex justify-center w-full mx-auto max-w-[1265px] bg-background text-foreground">
        <Sidebar />
        <main data-site-main className="w-full sm:w-[600px] shrink-0 border-x border-border/50 min-h-screen pb-20 sm:pb-0">
          {children}
        </main>
        <RightSidebar />
      </body>
    </html>
  );
}
