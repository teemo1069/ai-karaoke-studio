import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://ai-karaoke-studio.teem0.chatgpt.site"),
  title: "AI 歌唱劇場｜即時 KTV 與音軌分離",
  description: "即時串流 AI KTV，並保留高品質人聲與伴奏檔案分離工作室。",
  openGraph: {
    title: "AI 歌唱劇場｜即時 KTV 與音軌分離",
    description: "即時 AI KTV 與高品質人聲、伴奏檔案分離",
    type: "website",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "AI Karaoke Studio" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "AI 歌唱劇場｜即時 KTV 與音軌分離",
    description: "即時 AI KTV 與高品質人聲、伴奏檔案分離",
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
