import type { Metadata } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/AuthProvider";
import { Navbar } from "@/components/Navbar";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "MangaShelf — Manga Volume Tracker",
  description:
    "Track the manga volumes you own, spot missing volumes in the middle, and share your shelf with friends.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <AuthProvider>
          <Suspense fallback={<div className="h-16 border-b border-slate-200/80 bg-white/85 dark:border-zinc-800 dark:bg-zinc-950/85" />}>
            <Navbar />
          </Suspense>
          <main className="flex-1">
            <Suspense fallback={null}>{children}</Suspense>
          </main>
        </AuthProvider>
      </body>
    </html>
  );
}
