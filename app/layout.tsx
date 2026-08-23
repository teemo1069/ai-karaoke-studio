import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://teemo1069.github.io/ai-karaoke-studio/"),
  title: "AI Karaoke｜即時伴唱與音軌分離",
  description: "即時去人聲、AI 伴唱、音軌分離。",
  openGraph: {
    title: "AI Karaoke｜即時伴唱與音軌分離",
    description: "即時去人聲、AI 伴唱、音軌分離。",
    type: "website",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "AI Karaoke Studio" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "AI Karaoke｜即時伴唱與音軌分離",
    description: "即時去人聲、AI 伴唱、音軌分離。",
    images: ["/og.png"],
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-Hant-TW">
      <body className="antialiased">{children}</body>
    </html>
  );
}
