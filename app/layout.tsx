import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "営業ロープレ AI",
  description: "AIが顧客役を演じる営業・接客ロールプレイ練習",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
