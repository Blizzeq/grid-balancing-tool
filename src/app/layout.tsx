import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://grid-balancing-tool.vercel.app"),
  title: {
    default: "GridBalance, a power trading game",
    template: "%s | GridBalance",
  },
  description:
    "Keep the power grid in balance. Quick arcade rounds, a daily challenge and a full trading desk on a simulated Polish electricity market.",
  openGraph: {
    type: "website",
    siteName: "GridBalance",
    images: [{ url: "/screenshots/social.png", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
