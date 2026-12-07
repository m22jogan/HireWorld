import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HireWorld — find who's hiring near you",
  description: "A map of companies and their open positions.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
