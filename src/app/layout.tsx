import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PIN Vault — 4-digit checklist",
  description:
    "Search, filter and track which 4-digit PINs you have checked. Import & export Excel.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
