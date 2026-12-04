import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FMP Timesheet Management",
  description: "Enterprise Timesheet, Project Tracking & Reporting Platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
