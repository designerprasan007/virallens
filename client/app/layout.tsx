import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ViralLense — your workspace",
  description: "A simple workspace for your files and conversations."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
