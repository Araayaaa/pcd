import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Image Enhancement WebApp — Perbaikan Citra Digital",
  description:
    "Client-side digital image enhancement workspace using Canvas/ImageData for Goal 1 (Visual Quality for Humans).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
