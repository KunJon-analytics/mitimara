import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed, Geist } from "next/font/google";
import { NuqsAdapter } from "nuqs/adapters/next/app";

import { ThemeProvider } from "@/components/providers/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import ReactQueryProvider from "@/components/providers/react-query";
import { SessionProvider } from "@/components/providers/session-provider";
import { PiProvider } from "@/components/providers/pi-provider";
import {
  defaultMetadata,
  ogMetadata,
  twitterMetadata,
} from "@/app/shared-metadata";
import ChatSupportLauncher from "@/components/chat/chat-support-launcher";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const barlowCondensed = Barlow_Condensed({
  variable: "--font-depot-display",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const barlow = Barlow({
  variable: "--font-depot-body",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  ...defaultMetadata,
  twitter: {
    ...twitterMetadata,
  },
  openGraph: {
    ...ogMetadata,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0E3A2E" },
    { media: "(prefers-color-scheme: dark)", color: "#09221B" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${barlowCondensed.variable} ${barlow.variable} antialiased`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <ReactQueryProvider>
            <SessionProvider>
              <NuqsAdapter>
                <div vaul-drawer-wrapper="" className="bg-background">
                  {children}
                  <ChatSupportLauncher />
                </div>
              </NuqsAdapter>
            </SessionProvider>
          </ReactQueryProvider>
          <Toaster richColors closeButton />
        </ThemeProvider>
        <PiProvider />
      </body>
    </html>
  );
}
