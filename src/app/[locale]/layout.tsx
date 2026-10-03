import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "../globals.css";
import { Sidebar } from "@/components/sidebar";
import { RightSidebar } from "@/components/right-sidebar";
import { UserPreferencesProvider } from '@/components/user-preferences';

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
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "OTKr",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#000000",
};

import {NextIntlClientProvider} from 'next-intl';
import {getMessages} from 'next-intl/server';
import {notFound} from 'next/navigation';
import {routing} from '@/i18n/routing';

export default async function RootLayout(props: { children: React.ReactNode; params: Promise<{ locale: string }> | { locale: string } }) {
  // Support both Next 14 (sync) and Next 15+ (async) params
  const params = await props.params;
  const { locale } = params;

  if (!routing.locales.includes(locale as any)) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex justify-center w-full mx-auto max-w-[1265px] bg-background text-foreground">
        <NextIntlClientProvider locale={locale} messages={messages}>
        <UserPreferencesProvider>
          <Sidebar />
          <main data-site-main className="w-full sm:w-[600px] shrink-0 border-x border-border/50 min-h-screen pb-20 pt-14 sm:pt-0 sm:pb-0">
            {props.children}
          </main>
          <RightSidebar />
        </UserPreferencesProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
