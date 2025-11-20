import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EYE CARE |Customer Rating Platform",
  description: "Multi-location customer rating system",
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
